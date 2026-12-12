import { createHmac, timingSafeEqual } from 'node:crypto';
import { ApiError, mustEnv } from './http';

export type RzpSubscription = {
  id: string;
  plan_id: string;
  status: string;
  short_url?: string;
  current_start?: number | null;
  current_end?: number | null;
  notes?: Record<string, string>;
};

export async function rzp<T>(
  path: string,
  init: { method?: 'GET' | 'POST'; body?: unknown } = {}
): Promise<T> {
  const auth = Buffer.from(
    `${mustEnv('RAZORPAY_KEY_ID')}:${mustEnv('RAZORPAY_KEY_SECRET')}`
  ).toString('base64');
  let res: globalThis.Response;
  try {
    res = await fetch(`https://api.razorpay.com/v1${path}`, {
      method: init.method ?? 'GET',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    console.error('[razorpay] network', e);
    throw new ApiError(502, 'razorpay_error', 'Payments are not responding. Please try again.');
  }
  const data: any = await res.json().catch(() => null);
  if (!res.ok) {
    console.error('[razorpay]', res.status, data?.error);
    throw new ApiError(502, 'razorpay_error', 'Payments are not responding. Please try again.');
  }
  return data as T;
}

export function verifyRazorpaySignature(raw: Buffer, header: string, secret: string): boolean {
  if (!header || !secret) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(raw).digest('hex'), 'utf8');
  const got = Buffer.from(header.trim(), 'utf8');
  return expected.length === got.length && timingSafeEqual(expected, got);
}
