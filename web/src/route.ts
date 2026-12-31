// Which screen an address opens. The hash means the site needs no special
// routing: /          the home screen
//           /#host     the projector, for whoever created the room
//           /#new      choose how to host
//           /#play     host from a player's seat: asks for a nickname
//           /#practice try the tasks, without a room
//           /#join     join by typing a code
//           /#KTMW     join room KTMW, from a copied link or the QR code
export type Route = { screen: 'home' } | { screen: 'new' } | { screen: 'play' } | { screen: 'host' } | { screen: 'practice' } | { screen: 'join'; room: string };

export const joinLink = (origin: string, roomId: string) => `${origin}/#${roomId}`;

export function route(hash: string): Route {
  let word = '';
  try { word = decodeURIComponent(hash.replace(/^#/, '')).trim().toUpperCase(); } catch { /* a mangled link */ }
  if (word === 'HOST') return { screen: 'host' };
  // Room codes never contain I, L or O, so PLAY, HOST and JOIN cannot be one.
  if (word === 'NEW') return { screen: 'new' };
  if (word === 'PLAY') return { screen: 'play' };
  if (word === 'PRACTICE') return { screen: 'practice' };
  if (word === 'JOIN') return { screen: 'join', room: '' };
  const room = word.replace(/[^A-Z]/g, '').slice(0, 4);
  return room ? { screen: 'join', room } : { screen: 'home' };
}
