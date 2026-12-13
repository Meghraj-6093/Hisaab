import { adminDb } from '../_lib/admin';
import { handle, json, mustEnv, readJson, safeEqual, ApiError } from '../_lib/http';
import { sendExpoPush, type PushMessage } from '../_lib/push';
import { REMINDER_PREFIX } from '../_lib/reminder';

type MessageRow = {
  id: number;
  room_id: string;
  sender_id: string | null;
  kind: 'text' | 'expense' | 'payment' | 'system';
  body: string;
};

type HookPayload = {
  type?: string;
  table?: string;
  record?: MessageRow | null;
};

export const POST = handle(async (request) => {
  const secret = request.headers.get('x-hisaab-hook-secret') ?? '';
  if (!safeEqual(secret, mustEnv('HOOK_SECRET'))) {
    throw new ApiError(401, 'unauthorized', 'Not allowed.');
  }

  const p = await readJson<HookPayload>(request);
  const m = p.record;
  if (p.type !== 'INSERT' || p.table !== 'messages' || !m) {
    return json(200, { ok: true, skipped: true });
  }

  // The reminder job sends its own notification, only to the person who owes.
  if (m.kind === 'system' && !m.sender_id && m.body.startsWith(REMINDER_PREFIX)) {
    return json(200, { ok: true, skipped: true });
  }

  const db = adminDb();
  const [{ data: room }, { data: members }, { data: sender }] = await Promise.all([
    db.from('rooms').select('name, emoji').eq('id', m.room_id).maybeSingle(),
    db.from('room_members').select('user_id').eq('room_id', m.room_id),
    m.sender_id
      ? db.from('profiles').select('display_name').eq('id', m.sender_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  if (!room) return json(200, { ok: true, skipped: true });

  const recipients = (members ?? [])
    .map((x: { user_id: string }) => x.user_id)
    .filter((id) => id !== m.sender_id);
  if (!recipients.length) return json(200, { ok: true, pushes_ok: 0 });

  const { data: tokens } = await db
    .from('push_tokens')
    .select('token')
    .in('user_id', recipients);
  if (!tokens?.length) return json(200, { ok: true, pushes_ok: 0 });

  const name = (sender as { display_name?: string } | null)?.display_name ?? 'Someone';
  const text =
    m.kind === 'text'
      ? `${name}: ${m.body}`
      : m.kind === 'expense'
      ? `${name} added a bill: ${m.body}`
      : m.body;
  const body = text.length > 140 ? `${text.slice(0, 139)}…` : text;

  const messages: PushMessage[] = tokens.map((t: { token: string }) => ({
    to: t.token,
    title: room.name,
    body,
    data: { type: 'message', room_id: m.room_id },
  }));

  const sent = await sendExpoPush(messages);
  return json(200, {
    ok: true,
    pushes_ok: sent.ok,
    pushes_failed: sent.failed,
    tokens_removed: sent.removed,
  });
});
