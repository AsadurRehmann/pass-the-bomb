// The Lambda side of service.ts: DynamoDB for rooms, SQS for timers and API
// Gateway for messages. The rules in game.ts are the same as on a laptop.
import { randomUUID } from 'node:crypto';
import { ApiGatewayManagementApiClient, DeleteConnectionCommand, GoneException, PostToConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { NodeHttp2Handler } from '@smithy/node-http-handler';
import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import type { APIGatewayProxyWebsocketEventV2, SQSEvent } from 'aws-lambda';
import { SETTINGS, type Timer } from '../game.ts';
import { createService } from '../service.ts';
import { dynamoStore } from './dynamo-store.ts';

const { TABLE_NAME = '', QUEUE_URL = '', SOCKET_ENDPOINT = '' } = process.env;
// One pass is 41 messages. Over HTTP/2 they share one connection, where a new
// Lambda used to open 41, each with its own encryption handshake.
const sockets = new ApiGatewayManagementApiClient({ endpoint: SOCKET_ENDPOINT, maxAttempts: 6, requestHandler: new NodeHttp2Handler({ requestTimeout: 2000, sessionTimeout: 300_000 }) });
const queue = new SQSClient({});
const store = dynamoStore(DynamoDBDocumentClient.from(new DynamoDBClient({})), TABLE_NAME);

// Open the connections while the Lambda is still starting, not during the first
// request. The room and the phone do not exist, so nothing comes back.
const ready = Promise.allSettled([store.getRoom('-'), sockets.send(new DeleteConnectionCommand({ ConnectionId: 'none' }))]);

const service = createService({
  store,
  settings: SETTINGS,
  now: Date.now,
  random: Math.random,
  newId: randomUUID,
  lobbyPauseMs: 250,
  async schedule(timer) {
    await queue.send(new SendMessageCommand({ QueueUrl: QUEUE_URL, MessageBody: JSON.stringify(timer), DelaySeconds: Math.ceil(timer.delayMs / 1000) }));
  },
  async send(connId, message) {
    try {
      await sockets.send(new PostToConnectionCommand({ ConnectionId: connId, Data: JSON.stringify(message) }));
    } catch (e) {
      if (e instanceof GoneException) return false;
      // A hiccup is not a disconnect: keep the player in the game.
      console.error('Could not send', (e as Error).name);
    }
    return true;
  },
  async close(connId) {
    try {
      await sockets.send(new DeleteConnectionCommand({ ConnectionId: connId }));
    } catch (e) {
      if (!(e instanceof GoneException)) console.error('Could not close', (e as Error).name);
    }
  },
});

export async function onSocket(event: APIGatewayProxyWebsocketEventV2) {
  await ready;
  const { connectionId, routeKey } = event.requestContext;
  if (routeKey === '$disconnect') await service.onDisconnect(connectionId);
  else await service.onMessage(connectionId, event.body ?? '');
  return { statusCode: 200 };
}

// One message at a time. A timer for a moment that has passed changes nothing
// and counts as done; only a real failure is retried.
export async function onTimer(event: SQSEvent) {
  await ready;
  for (const record of event.Records) await service.onTimer(JSON.parse(record.body) as Timer);
}
