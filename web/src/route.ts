// Which screen an address opens. The hash means the site needs no special
// routing: /          the home screen
//           /#host     the projector, for whoever created the room
//           /#join     join by typing a code
//           /#KTMW     join room KTMW, from a copied link or the QR code
export type Route = { screen: 'home' } | { screen: 'host' } | { screen: 'join'; room: string };

export const joinLink = (origin: string, roomId: string) => `${origin}/#${roomId}`;

export function route(hash: string): Route {
  let word = '';
  try { word = decodeURIComponent(hash.replace(/^#/, '')).trim().toUpperCase(); } catch { /* a mangled link */ }
  if (word === 'HOST') return { screen: 'host' };
  if (word === 'JOIN') return { screen: 'join', room: '' };
  const room = word.replace(/[^A-Z]/g, '').slice(0, 4);
  return room ? { screen: 'join', room } : { screen: 'home' };
}
