import type { Room } from './game.ts';
import type { Seat, Store } from './service.ts';

// Keeps rooms in memory, with the same promise DynamoDB makes: a save only
// happens if the version is the one you read. Copies everything, so nobody can
// change a stored room by accident.
export function memoryStore(): Store {
  const rooms = new Map<string, Room>();
  const seats = new Map<string, Seat>();
  return {
    async getRoom(id) { return structuredClone(rooms.get(id)); },
    async createRoom(room) {
      if (rooms.has(room.id)) return false;
      rooms.set(room.id, structuredClone(room));
      return true;
    },
    async saveRoom(room, expectedVersion) {
      if (rooms.get(room.id)?.version !== expectedVersion) return false;
      rooms.set(room.id, structuredClone(room));
      return true;
    },
    async getSeat(connId) { return seats.get(connId); },
    async setSeat(connId, seat) { seats.set(connId, seat); },
    async deleteSeat(connId) { seats.delete(connId); },
  };
}
