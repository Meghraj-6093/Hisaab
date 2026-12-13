import { Platform } from 'react-native';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

const BASE = Platform.OS === 'web' ? '' : (process.env.EXPO_PUBLIC_WEBAPP_URL ?? '');

type Opts = { method?: 'GET' | 'POST'; body?: unknown; timeoutMs?: number };

export async function apiFetch<T>(
  path: string,
  getToken: () => Promise<string | null>,
  opts: Opts = {}
): Promise<T> {
  const token = await getToken();
  if (!token) throw new ApiError(401, 'unauthorized', 'Please sign in again.');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 15_000);
  try {
    const res = await fetch(`${BASE}${path}`, {
      method: opts.method ?? 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: ctrl.signal,
    });
    const data = (await res.json().catch(() => null)) as
      | { error?: { code?: string; message?: string } }
      | null;
    if (!res.ok) {
      throw new ApiError(
        res.status,
        data?.error?.code ?? 'server_error',
        data?.error?.message ?? 'Something went wrong.'
      );
    }
    if (data === null) {
      throw new ApiError(res.status, 'bad_response', 'Unexpected response from Hisaab. Try again.');
    }
    return data as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if ((e as { name?: string })?.name === 'AbortError') {
      throw new ApiError(0, 'timeout', 'This is taking too long. Please try again.');
    }
    throw new ApiError(0, 'network_error', 'Could not reach Hisaab. Check your internet.');
  } finally {
    clearTimeout(timer);
  }
}
