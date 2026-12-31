// Serves the web app from the private bucket. Used while the account cannot
// have CloudFront. It can only read files, and only the kinds listed here.
import { gzipSync } from 'node:zlib';
import { GetObjectCommand, NoSuchKey, S3Client, S3ServiceException } from '@aws-sdk/client-s3';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';

const { BUCKET = '', SOCKET_ORIGIN = '' } = process.env;
const s3 = new S3Client({});
const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', txt: 'text/plain; charset=utf-8', woff2: 'font/woff2' };
const SECURITY = {
  'content-security-policy': `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src data:; connect-src ${SOCKET_ORIGIN}; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
  'strict-transport-security': 'max-age=31536000',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

type File = { body: string; headers: Record<string, string> };
const kept = new Map<string, Promise<File>>(); // so 40 phones cost one read
const PAGE_MS = 10_000; // the page itself may change, so read it again after this
let pageAt = 0;

const read = async (key: string) => (await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }))).Body!.transformToByteArray();

async function load(key: string, type: string, brotli: boolean): Promise<File> {
  const zip = type !== TYPES.woff2; // fonts are already compressed
  const forever = key !== 'index.html';
  // The deploy leaves a .br next to each file, squeezed harder than there is time for here.
  const bytes = zip ? (brotli ? await read(`${key}.br`) : gzipSync(await read(key))) : await read(key);
  return {
    body: Buffer.from(bytes).toString('base64'),
    headers: { 'content-type': type, vary: 'accept-encoding', 'cache-control': forever ? 'public,max-age=31536000,immutable' : 'no-cache', ...(zip && { 'content-encoding': brotli ? 'br' : 'gzip' }), ...SECURITY },
  };
}

function file(key: string, type: string, brotli: boolean) {
  if (key === 'index.html' && Date.now() - pageAt > PAGE_MS) {
    kept.delete('index.html/true');
    kept.delete('index.html/false');
    pageAt = Date.now();
  }
  const id = `${key}/${brotli}`;
  const found = kept.get(id) ?? load(key, type, brotli);
  kept.set(id, found);
  found.catch(() => kept.delete(id));
  return found;
}

const typeOf = (key: string) => (/^(index\.html|(assets|fonts)\/[\w.-]+)$/.test(key) ? TYPES[key.split('.').at(-1)!] : undefined);

// Read what every phone will ask for while the Lambda is still starting.
const ready = (async () => {
  const page = new TextDecoder().decode(await read('index.html'));
  await Promise.all(['index.html', ...[...page.matchAll(/(?:src|href)="\/([^"]+)"/g)].map(m => m[1]!)].map(key => { const type = typeOf(key); return type && file(key, type, true); }));
})().catch(() => {}); // then each request reads for itself

export async function onRequest(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyStructuredResultV2> {
  await ready;
  const key = event.rawPath === '/' ? 'index.html' : event.rawPath.slice(1);
  const type = typeOf(key);
  if (!type) return { statusCode: 404, headers: SECURITY, body: 'Not here.' };
  try {
    const { body, headers } = await file(key, type, /\bbr\b/.test(event.headers['accept-encoding'] ?? ''));
    return { statusCode: 200, headers, body, isBase64Encoded: true };
  } catch (e) {
    // Without permission to list the bucket, a missing file reads as "forbidden".
    if (e instanceof NoSuchKey || (e instanceof S3ServiceException && e.name === 'AccessDenied')) return { statusCode: 404, headers: SECURITY, body: 'Not here.' };
    throw e;
  }
}
