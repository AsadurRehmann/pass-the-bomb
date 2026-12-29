// npm run dev: the game server and the web app together.
import { createServer } from 'vite';
import { startWsServer } from './ws-server.ts';

await startWsServer({ port: 8787 });
const vite = await createServer({ root: 'web' });
await vite.listen();
const { local = [], network = [] } = vite.resolvedUrls ?? {};
console.log(`\n  This computer:  ${local[0]}`);
for (const url of network) console.log(`  Phones:         ${url}`);
console.log('');
