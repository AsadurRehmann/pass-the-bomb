import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { DeleteCommand, GetCommand, PutCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import type { Room } from '../game.ts';
import type { Seat, Store } from '../service.ts';

// One table, two kinds of item: ROOM#KTMW and CONN#<connection id>.
// DynamoDB deletes both by itself after expiresAt.
const HOURS_KEPT = 6;

export function dynamoStore(db: DynamoDBDocumentClient, table: string, now: () => number = Date.now): Store {
  const expiresAt = () => Math.floor(now() / 1000) + HOURS_KEPT * 3600;
  const roomKey = (id: string) => `ROOM#${id}`;
  const connKey = (id: string) => `CONN#${id}`;

  async function putIf(room: Room, condition: string, values?: Record<string, unknown>) {
    try {
      await db.send(new PutCommand({
        TableName: table,
        Item: { pk: roomKey(room.id), version: room.version, room, expiresAt: expiresAt() },
        ConditionExpression: condition,
        ExpressionAttributeNames: condition.includes('#version') ? { '#version': 'version' } : undefined,
        ExpressionAttributeValues: values,
      }));
      return true;
    } catch (e) {
      if (e instanceof ConditionalCheckFailedException) return false;
      throw e;
    }
  }

  return {
    async getRoom(id) {
      // Consistent, or a rule could refuse a fair pass because of old data.
      const { Item } = await db.send(new GetCommand({ TableName: table, Key: { pk: roomKey(id) }, ConsistentRead: true }));
      return Item?.room as Room | undefined;
    },
    createRoom: room => putIf(room, 'attribute_not_exists(pk)'),
    saveRoom: (room, expectedVersion) => putIf(room, '#version = :expected', { ':expected': expectedVersion }),
    async getSeat(connId) {
      const { Item } = await db.send(new GetCommand({ TableName: table, Key: { pk: connKey(connId) }, ConsistentRead: true }));
      return Item?.seat as Seat | undefined;
    },
    async setSeat(connId, seat) {
      await db.send(new PutCommand({ TableName: table, Item: { pk: connKey(connId), seat, expiresAt: expiresAt() } }));
    },
    async deleteSeat(connId) {
      await db.send(new DeleteCommand({ TableName: table, Key: { pk: connKey(connId) } }));
    },
  };
}
