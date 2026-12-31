import { networkInterfaces } from 'node:os';
import { defineConfig } from 'vite';

// The address phones on the same Wi-Fi can reach, for the QR code.
function lanAddress() {
  const found = Object.entries(networkInterfaces())
    .filter(([name]) => !/vethernet|wsl|virtual|vmware|docker|loopback/i.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter(a => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'));
  return (found.find(a => a.address.startsWith('192.168.')) ?? found[0])?.address ?? 'localhost';
}

export default defineConfig(({ command }) => ({
  // Preact is React's API in a tenth of the size, which matters on mobile data.
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  resolve: { alias: { 'react-dom/client': 'preact/compat/client', react: 'preact/compat' } },
  define: { __LAN_ADDRESS__: JSON.stringify(command === 'serve' ? lanAddress() : '') },
  server: {
    host: true,
    proxy: { '/ws': { target: 'ws://127.0.0.1:8787', ws: true }, '/dev': 'http://127.0.0.1:8787' },
  },
}));
