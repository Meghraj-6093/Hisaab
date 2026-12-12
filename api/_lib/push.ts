import { adminDb } from './admin';

export type PushMessage = {
  to: string;
  title: string;
  body: string;
  data?: Record<string, string>;
  sound?: 'default';
  priority?: 'high';
};

const EXPO_URL = 'https://exp.host/--/api/v2/push/send';

export async function sendExpoPush(
  messages: PushMessage[]
): Promise<{ ok: number; failed: number; removed: number }> {
  let ok = 0;
  let failed = 0;
  const dead: string[] = [];

  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100).map((m) => ({
      sound: 'default' as const,
      priority: 'high' as const,
      ...m,
    }));
    try {
      const res = await fetch(EXPO_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(chunk),
        signal: AbortSignal.timeout(10_000),
      });
      const out = (await res.json().catch(() => null)) as {
        data?: Array<{ status?: string; details?: { error?: string } }>;
      } | null;
      const tickets = Array.isArray(out?.data) ? out.data : [];
      tickets.forEach((t, j) => {
        if (t?.status === 'ok') {
          ok++;
        } else {
          failed++;
          if (t?.details?.error === 'DeviceNotRegistered') {
            dead.push(chunk[j].to);
          }
        }
      });
    } catch (e) {
      console.error('[push] send failed', e);
      failed += chunk.length;
    }
  }

  if (dead.length) {
    await adminDb().from('push_tokens').delete().in('token', dead);
  }
  return { ok, failed, removed: dead.length };
}
