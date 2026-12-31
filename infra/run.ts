// npm run aws:deploy   builds everything and puts it on AWS
//   -- --cdn           serves the site with CloudFront, once AWS has verified the account
// npm run aws:destroy  deletes everything it made, and checks that it is gone
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { brotliCompressSync } from 'node:zlib';
import { ASSET_BUCKET_PREFIX, REGION, STACK_NAME } from './names.ts';

const OUTPUTS = 'cdk.out/outputs.json';
const env: NodeJS.ProcessEnv = { ...process.env, AWS_REGION: REGION, AWS_DEFAULT_REGION: REGION, AWS_PAGER: '' };

const aws = (...args: string[]) => execFileSync('aws', args, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const show = (...args: string[]) => execFileSync('aws', args, { env, stdio: 'inherit' });
const works = (...args: string[]) => spawnSync('aws', args, { env }).status === 0;
const node = (script: string, ...args: string[]) => execFileSync(process.execPath, [script, ...args], { env, stdio: 'inherit' });
const cdk = (...args: string[]) => node('node_modules/aws-cdk/bin/cdk', ...args);

function account() {
  try {
    return aws('sts', 'get-caller-identity', '--query', 'Account', '--output', 'text');
  } catch {
    console.error('Not signed in to AWS. Run "aws login" first, then try again.');
    process.exit(1);
  }
}

function deploy() {
  const cdn = process.argv.includes('--cdn');
  const assets = `${ASSET_BUCKET_PREFIX}-${account()}`;
  node('node_modules/typescript/bin/tsc', '--noEmit');

  // Holds the Lambda code while CloudFormation reads it. Private by default.
  if (!works('s3api', 'head-bucket', '--bucket', assets)) show('s3', 'mb', `s3://${assets}`);
  cdk('deploy', '--require-approval', 'never', '--outputs-file', OUTPUTS, ...(cdn ? ['-c', 'cdn=on'] : []));

  const { Url = '', SiteBucket, SocketUrl } = (JSON.parse(readFileSync(OUTPUTS, 'utf8')) as Record<string, Record<string, string>>)[STACK_NAME]!;
  const url = Url.replace(/\/$/, '');
  // With CloudFront the game is at /ws on the same address. Without it, the app
  // has to be told where the game server is.
  if (!cdn) env.VITE_WS_URL = SocketUrl;
  node('node_modules/vite/bin/vite.js', 'build', 'web');

  // Squeezed as hard as possible here, so the site only has to pass it on.
  for (const name of readdirSync('web/dist', { recursive: true, encoding: 'utf8' })) if (/\.(html|js|css)$/.test(name)) writeFileSync(`web/dist/${name}.br`, brotliCompressSync(readFileSync(`web/dist/${name}`)));

  // Scripts are named by content and the font never changes, so cache them for good.
  // The page itself is always checked again.
  show('s3', 'sync', 'web/dist', `s3://${SiteBucket}`, '--exclude', 'index.html*', '--cache-control', 'public,max-age=31536000,immutable', '--only-show-errors');
  show('s3', 'cp', 'web/dist/index.html', `s3://${SiteBucket}/index.html`, '--cache-control', 'no-cache', '--only-show-errors');
  show('s3', 'cp', 'web/dist/index.html.br', `s3://${SiteBucket}/index.html.br`, '--cache-control', 'no-cache', '--only-show-errors');
  console.log(`\n  Play:  ${url}\n`);
}

async function destroy() {
  const id = account();
  const assets = `${ASSET_BUCKET_PREFIX}-${id}`;
  console.log(`This deletes the ${STACK_NAME} stack and its buckets in ${REGION}, account ending ${id.slice(-4)}. It cannot be undone.`);
  if (!process.argv.includes('--yes')) {
    const ask = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await ask.question('Type "destroy" to go ahead: ');
    ask.close();
    if (answer.trim() !== 'destroy') return console.log('Nothing was deleted.');
  }
  if (works('cloudformation', 'describe-stacks', '--stack-name', STACK_NAME)) {
    // CloudFormation cannot delete a bucket with files in it.
    const site = aws('cloudformation', 'describe-stack-resources', '--stack-name', STACK_NAME, '--query', "StackResources[?ResourceType=='AWS::S3::Bucket' && ResourceStatus!='DELETE_COMPLETE'].PhysicalResourceId", '--output', 'text');
    if (site) show('s3', 'rm', `s3://${site}`, '--recursive', '--only-show-errors');
    aws('cloudformation', 'delete-stack', '--stack-name', STACK_NAME);
    console.log('Deleting. This can take several minutes.');
    show('cloudformation', 'wait', 'stack-delete-complete', '--stack-name', STACK_NAME);
  }
  if (works('s3api', 'head-bucket', '--bucket', assets)) show('s3', 'rb', `s3://${assets}`, '--force');
  if (existsSync('cdk.out')) rmSync('cdk.out', { recursive: true });

  const left = aws('resourcegroupstaggingapi', 'get-resources', '--tag-filters', 'Key=project,Values=pass-the-bomb', '--query', 'ResourceTagMappingList[].ResourceARN', '--output', 'text');
  console.log(left ? `AWS still lists these. It can lag by a few minutes, so check again:\n${left}` : 'Everything is gone.');
}

if (process.argv[2] === 'deploy') deploy();
else if (process.argv[2] === 'destroy') await destroy();
else console.log('Usage: npm run aws:deploy | npm run aws:destroy');
