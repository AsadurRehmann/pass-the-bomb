import { existsSync } from 'node:fs';
import { App, CfnOutput, CliCredentialsStackSynthesizer, Duration, RemovalPolicy, Stack, Tags } from 'aws-cdk-lib';
import { CfnStage, HttpApi, HttpMethod, HttpStage, WebSocketApi, WebSocketStage } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration, WebSocketLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { AllowedMethods, CachePolicy, Distribution, OriginProtocolPolicy, OriginRequestPolicy, PriceClass, ResponseHeadersPolicy, ViewerProtocolPolicy } from 'aws-cdk-lib/aws-cloudfront';
import { Alarm, ComparisonOperator, Stats, TreatMissingData } from 'aws-cdk-lib/aws-cloudwatch';
import { SnsAction } from 'aws-cdk-lib/aws-cloudwatch-actions';
import { HttpOrigin, S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { AttributeType, Billing, TableV2 } from 'aws-cdk-lib/aws-dynamodb';
import { PolicyStatement, Role, ServicePrincipal } from 'aws-cdk-lib/aws-iam';
import { Architecture, RecursiveLoop, Runtime } from 'aws-cdk-lib/aws-lambda';
import { SqsEventSource } from 'aws-cdk-lib/aws-lambda-event-sources';
import { NodejsFunction, type NodejsFunctionProps } from 'aws-cdk-lib/aws-lambda-nodejs';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import { BlockPublicAccess, Bucket } from 'aws-cdk-lib/aws-s3';
import { Topic } from 'aws-cdk-lib/aws-sns';
import { EmailSubscription } from 'aws-cdk-lib/aws-sns-subscriptions';
import { Queue } from 'aws-cdk-lib/aws-sqs';
import { ASSET_BUCKET_PREFIX, REGION, STACK_NAME } from './names.ts';

// Private settings, never in git: ALARM_EMAIL, where the alarm is sent.
if (existsSync('.env')) process.loadEnvFile('.env');

const app = new App({ analyticsReporting: false });
// Deploys with your own login instead of the admin role that `cdk bootstrap`
// would leave behind in the account.
const stack = new Stack(app, STACK_NAME, {
  env: { region: REGION },
  synthesizer: new CliCredentialsStackSynthesizer({ fileAssetsBucketName: `${ASSET_BUCKET_PREFIX}-\${AWS::AccountId}` }),
});
Tags.of(stack).add('project', 'pass-the-bomb');

const table = new TableV2(stack, 'Rooms', {
  partitionKey: { name: 'pk', type: AttributeType.STRING },
  timeToLiveAttribute: 'expiresAt',
  // Pay per request, with a ceiling so a flood cannot run up a bill.
  billing: Billing.onDemand({ maxReadRequestUnits: 2000, maxWriteRequestUnits: 1000 }),
  removalPolicy: RemovalPolicy.DESTROY,
});

const timers = new Queue(stack, 'Timers', {
  visibilityTimeout: Duration.seconds(30),
  // Long past any round, so a message that keeps failing is soon gone. The game
  // does not need it by then: see catchUp in game.ts.
  retentionPeriod: Duration.minutes(5),
  enforceSSL: true,
  removalPolicy: RemovalPolicy.DESTROY,
});

const api = new WebSocketApi(stack, 'Sockets');
// The stage is called "ws" so its address is /ws, the same path as on a laptop.
const stage = new WebSocketStage(stack, 'Stage', {
  webSocketApi: api,
  stageName: 'ws',
  autoDeploy: true,
  // Messages per second for all rooms together. This one also counts what the
  // server sends, and one pass is 41 messages, so it has to be roomy.
  throttle: { rateLimit: 2000, burstLimit: 2000 },
});
// What phones send is held to much less.
const cfnStage = stage.node.defaultChild as CfnStage;
cfnStage.routeSettings = { $default: { ThrottlingRateLimit: 100, ThrottlingBurstLimit: 200 } };

// Every function gets its own empty role. The default one may write to every
// log in the account.
function lambda(id: string, entry: string, handler: string, environment: Record<string, string>, extra: Partial<NodejsFunctionProps> = {}) {
  const logGroup = new LogGroup(stack, `${id}Logs`, { retention: RetentionDays.ONE_WEEK, removalPolicy: RemovalPolicy.DESTROY });
  const role = new Role(stack, `${id}Role`, { assumedBy: new ServicePrincipal('lambda.amazonaws.com') });
  logGroup.grantWrite(role);
  const fn = new NodejsFunction(stack, id, {
    entry, handler, role, logGroup, environment,
    runtime: Runtime.NODEJS_24_X,
    architecture: Architecture.ARM_64,
    memorySize: 1769, // a whole processor, which costs about the same because it finishes sooner
    timeout: Duration.seconds(10),
    bundling: { minify: true, externalModules: [] },
    ...extra,
  });
  return { fn, role };
}

function gameFunction(id: string, handler: string, extra: Partial<NodejsFunctionProps> = {}) {
  const { fn, role } = lambda(id, 'server/aws/handlers.ts', handler, {
    TABLE_NAME: table.tableName,
    QUEUE_URL: timers.queueUrl,
    SOCKET_ENDPOINT: `https://${api.apiId}.execute-api.${REGION}.amazonaws.com/ws`,
  }, extra);
  table.grant(role, 'dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:DeleteItem');
  role.addToPolicy(new PolicyStatement({ actions: ['sqs:SendMessage'], resources: [timers.queueArn] }));
  role.addToPolicy(new PolicyStatement({
    actions: ['execute-api:ManageConnections'],
    resources: ['POST', 'DELETE'].map(method => stack.formatArn({ service: 'execute-api', resource: api.apiId, resourceName: `ws/${method}/@connections/*` })),
  }));
  return fn;
}

const onSocket = gameFunction('OnSocket', 'onSocket');
const messages = api.addRoute('$default', { integration: new WebSocketLambdaIntegration('OnMessage', onSocket) });
cfnStage.node.addDependency(messages); // its throttle needs the route to exist
api.addRoute('$disconnect', { integration: new WebSocketLambdaIntegration('OnClose', onSocket) });

// A fuse queues the next round, which queues the next fuse, so this function
// starts itself on purpose. AWS stops such a chain after 16 runs, which blocked
// the fuse of round 9. The other functions keep that protection. This one has
// ours: old timers do nothing, and game.ts stops every game at MAX_TIMERS.
const onTimer = gameFunction('OnTimer', 'onTimer', { recursiveLoop: RecursiveLoop.ALLOW });
// At most this many at once. A full room needs one or two.
onTimer.addEventSource(new SqsEventSource(timers, { batchSize: 1, maxConcurrency: 20 }));

// A 40-player game makes about 100 of these runs in 5 minutes.
const tooMany = new Alarm(stack, 'TooManyTimers', {
  alarmDescription: 'Pass the Bomb is running its timer function far more than a game should.',
  metric: onTimer.metricInvocations({ period: Duration.minutes(5), statistic: Stats.SUM }),
  threshold: 1000,
  evaluationPeriods: 1,
  comparisonOperator: ComparisonOperator.GREATER_THAN_THRESHOLD,
  treatMissingData: TreatMissingData.NOT_BREACHING,
});
const alarms = new Topic(stack, 'Alarms');
tooMany.addAlarmAction(new SnsAction(alarms));
if (process.env.ALARM_EMAIL) alarms.addSubscription(new EmailSubscription(process.env.ALARM_EMAIL));
else console.warn('No ALARM_EMAIL in .env, so the alarm will not email anyone.');

const site = new Bucket(stack, 'Site', {
  blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
  enforceSSL: true,
  removalPolicy: RemovalPolicy.DESTROY,
});

// New AWS accounts cannot use CloudFront until AWS Support verifies them. Until
// then a small Lambda behind its own HTTPS address serves the same files.
if (app.node.tryGetContext('cdn') !== 'on') {
  const { fn, role } = lambda('OnRequest', 'server/aws/site.ts', 'onRequest',
    { BUCKET: site.bucketName, SOCKET_ORIGIN: api.apiEndpoint },
    // A flood of page loads must never use up the runs the game needs.
    { reservedConcurrentExecutions: 150 });
  role.addToPolicy(new PolicyStatement({ actions: ['s3:GetObject'], resources: [site.arnForObjects('*')] }));

  const web = new HttpApi(stack, 'Web', { createDefaultStage: false });
  web.addRoutes({ path: '/{proxy+}', methods: [HttpMethod.GET], integration: new HttpLambdaIntegration('Files', fn) });
  web.addRoutes({ path: '/', methods: [HttpMethod.GET], integration: new HttpLambdaIntegration('Page', fn) });
  // One phone asks for 4 files. Forty at the same moment is 160, so this
  // leaves room for a whole class to scan, reload and scan again.
  const webStage = new HttpStage(stack, 'WebStage', { httpApi: web, stageName: '$default', autoDeploy: true, throttle: { rateLimit: 200, burstLimit: 500 } });
  new CfnOutput(stack, 'Url', { value: webStage.url });
} else {
  const cdn = new Distribution(stack, 'Cdn', {
    comment: 'Pass the Bomb',
    defaultRootObject: 'index.html',
    priceClass: PriceClass.PRICE_CLASS_200, // the cheapest one that includes India
    defaultBehavior: {
      origin: S3BucketOrigin.withOriginAccessControl(site),
      viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      cachePolicy: CachePolicy.CACHING_OPTIMIZED,
      responseHeadersPolicy: ResponseHeadersPolicy.SECURITY_HEADERS,
    },
    additionalBehaviors: {
      '/ws': {
        origin: new HttpOrigin(`${api.apiId}.execute-api.${REGION}.amazonaws.com`, { protocolPolicy: OriginProtocolPolicy.HTTPS_ONLY }),
        viewerProtocolPolicy: ViewerProtocolPolicy.HTTPS_ONLY,
        allowedMethods: AllowedMethods.ALLOW_GET_HEAD,
        cachePolicy: CachePolicy.CACHING_DISABLED,
        originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
      },
    },
  });
  cdn.node.addDependency(stage);

  new CfnOutput(stack, 'Url', { value: `https://${cdn.distributionDomainName}` });
}

new CfnOutput(stack, 'SocketUrl', { value: stage.url });
new CfnOutput(stack, 'SiteBucket', { value: site.bucketName });
