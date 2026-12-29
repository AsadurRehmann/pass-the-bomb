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

type File = { body: string; base64: boolean; headers: Record<string, string> };
const kept = new Map<string, Promise<File>>(); // files that never change, so 40 phones cost one read

async function load(key: string, type: string, forever: boolean): Promise<File> {
  const { Body } = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
  const bytes = await Body!.transformToByteArray();
  const zip = type !== TYPES.woff2; // fonts are already compressed
  return {
    body: Buffer.from(zip ? gzipSync(bytes) : bytes).toString('base64'),
    base64: true,
    headers: { 'content-type': type, 'cache-control': forever ? 'public,max-age=31536000,immutable' : 'no-cache', ...(zip && { 'content-encoding': 'gzip' }), ...SECURITY },
  };
}

export async function onRequest(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyStructuredResultV2> {
  const key = event.rawPath === '/' ? 'index.html' : event.rawPath.slice(1);
  const type = /^(index\.html|(assets|fonts)\/[\w.-]+)$/.test(key) ? TYPES[key.split('.').at(-1)!] : undefined;
  if (!type) return { statusCode: 404, headers: SECURITY, body: 'Not here.' };
  const forever = key !== 'index.html';
  const file = kept.get(key) ?? load(key, type, forever);
  if (forever) kept.set(key, file);
  try {
    const { body, base64, headers } = await file;
    return { statusCode: 200, headers, body, isBase64Encoded: base64 };
  } catch (e) {
    kept.delete(key);
    // Without permission to list the bucket, a missing file reads as "forbidden".
    if (e instanceof NoSuchKey || (e instanceof S3ServiceException && e.name === 'AccessDenied')) return { statusCode: 404, headers: SECURITY, body: 'Not here.' };
    throw e;
  }
}
