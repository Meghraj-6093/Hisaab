import { createHash, timingSafeEqual } from 'node:crypto';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export function json(status: number, data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export function sendError(status: number, code: string, message: string): Response {
  return json(status, { error: { code, message } });
}

export function handle(fn: (request: Request) => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    try {
      return await fn(request);
    } catch (e) {
      if (e instanceof ApiError) return sendError(e.status, e.code, e.message);
      console.error('[api] unhandled', e);
      return sendError(500, 'server_error', 'Something went wrong. Please try again.');
    }
  };
}

export function mustEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`[api] missing env ${name}`);
    throw new ApiError(500, 'server_misconfigured', 'Server is not set up yet.');
  }
  return v;
}

export async function readRawBody(request: Request, limitBytes = 100_000): Promise<Buffer> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > limitBytes) throw new ApiError(413, 'body_too_large', 'Request is too big.');
  const buf = Buffer.from(await request.arrayBuffer());
  if (buf.length > limitBytes) throw new ApiError(413, 'body_too_large', 'Request is too big.');
  return buf;
}

export async function readJson<T>(request: Request, limitBytes = 100_000): Promise<T> {
  const raw = await readRawBody(request, limitBytes);
  if (raw.length === 0) return {} as T;
  try {
    return JSON.parse(raw.toString('utf8')) as T;
  } catch {
    throw new ApiError(400, 'bad_json', 'Body must be JSON.');
  }
}

export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb) && a.length === b.length;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
