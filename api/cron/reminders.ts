import { formatINR, settleUp } from '../../lib/money';
import { adminDb } from '../_lib/admin';
import { ApiError, handle, json, mustEnv, safeEqual } from '../_lib/http';
import { sendExpoPush, type PushMessage } from '../_lib/push';
import { REMINDER_PREFIX } from '../_lib/reminder';

export const maxDuration = 60;

const DAY = 24 * 3600 * 1000;

type Page = PromiseLike<{ data: unknown[] | null; error: unknown }>;

// Everyone can get reminders, so read in small batches of ids and page through
// the rows. One query stops at 1000 rows and a very long id list fails.
async function fetchAll<T>(ids: string[], query: (batch: string[], from: number, to: number) => Page) {
  const rows: T[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await query(ids.slice(i, i + 100), from, from + 999);
      if (error) throw error;
      rows.push(...((data ?? []) as T[]));
      if ((data?.length ?? 0) < 1000) break;
    }
  }
  return rows;
}

export const GET = handle(async (request) => {
  if (!safeEqual(request.headers.get('authorization') ?? '', `Bearer ${mustEnv('CRON_SECRET')}`)) {
    throw new ApiError(401, 'unauthorized', 'Not allowed.');
  }
  const db = adminDb();
  const now = Date.now();
  const fail = (e: unknown) => {
    console.error('[cron]', e);
    return new ApiError(500, 'db_error', 'Database error.');
  };

  type Creditor = { id: string; display_name: string; remind_every_days: number };
  const creditors: Creditor[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('profiles')
      .select('id, display_name, remind_every_days')
      .eq('auto_remind', true)
      .is('deleted_at', null)
      .order('id')
      .range(from, from + 999);
    if (error) throw fail(error);
    creditors.push(...((data ?? []) as Creditor[]));
    if ((data?.length ?? 0) < 1000) break;
  }
  if (!creditors.length) return json(200, { ok: true, creditors: 0, rooms: 0, reminders: 0 });
  const credById = new Map(creditors.map((c) => [c.id, c]));

  const mems = await fetchAll<any>(
    creditors.map((c) => c.id),
    (batch, from, to) =>
      db
        .from('room_members')
        .select('room_id, user_id, rooms!inner(name, emoji, archived_at)')
        .in('user_id', batch)
        .is('rooms.archived_at', null)
        .order('room_id')
        .order('user_id')
        .range(from, to)
  ).catch((e) => {
    throw fail(e);
  });
  const roomInfo = new Map<string, { name: string; emoji: string; creditors: string[] }>();
  for (const m of mems) {
    const r = roomInfo.get(m.room_id) ?? {
      name: String(m.rooms.name),
      emoji: String(m.rooms.emoji),
      creditors: [] as string[],
    };
    r.creditors.push(m.user_id);
    roomInfo.set(m.room_id, r);
  }
  const roomIds = [...roomInfo.keys()];
  if (!roomIds.length) {
    return json(200, { ok: true, creditors: creditors.length, rooms: 0, reminders: 0 });
  }

  type Balance = { room_id: string; user_id: string; net_paise: number };
  type Sent = { room_id: string; from_user: string; to_user: string; sent_at: string };
  const [bal, recent] = await Promise.all([
    fetchAll<Balance>(roomIds, (batch, from, to) =>
      db
        .from('room_balances')
        .select('room_id, user_id, net_paise')
        .in('room_id', batch)
        .order('room_id')
        .order('user_id')
        .range(from, to)
    ),
    fetchAll<Sent>(roomIds, (batch, from, to) =>
      db
        .from('reminder_log')
        .select('room_id, from_user, to_user, sent_at')
        .in('room_id', batch)
        .gte('sent_at', new Date(now - 7 * DAY).toISOString())
        .order('id')
        .range(from, to)
    ),
  ]).catch((e) => {
    throw fail(e);
  });

  type Due = { room_id: string; from_user: string; to_user: string; amount_paise: number };
  const due: Due[] = [];
  for (const roomId of roomIds) {
    const nets: Record<string, number> = {};
    for (const b of bal) if (b.room_id === roomId) nets[b.user_id] = Number(b.net_paise);
    let transfers: ReturnType<typeof settleUp> = [];
    try {
      transfers = settleUp(nets);
    } catch (e) {
      console.error('[cron] nets do not add up', roomId, e);
      continue;
    }
    for (const t of transfers) {
      const c = credById.get(t.to);
      if (!c || !roomInfo.get(roomId)!.creditors.includes(t.to) || t.amountPaise < 100) continue;
      const windowStart = now - c.remind_every_days * DAY;
      const sentRecently = recent.some(
        (r) =>
          r.room_id === roomId &&
          r.from_user === t.to &&
          r.to_user === t.from &&
          Date.parse(r.sent_at) > windowStart
      );
      if (!sentRecently) {
        due.push({
          room_id: roomId,
          from_user: t.to,
          to_user: t.from,
          amount_paise: t.amountPaise,
        });
      }
    }
  }
  if (!due.length) {
    return json(200, { ok: true, creditors: creditors.length, rooms: roomIds.length, reminders: 0 });
  }

  const debtorIds = [...new Set(due.map((d) => d.to_user))];
  const [liveDebtors, tokens] = await Promise.all([
    fetchAll<{ id: string; display_name: string }>(debtorIds, (batch, from, to) =>
      db
        .from('profiles')
        .select('id, display_name')
        .in('id', batch)
        .is('deleted_at', null)
        .order('id')
        .range(from, to)
    ),
    fetchAll<{ token: string; user_id: string }>(debtorIds, (batch, from, to) =>
      db.from('push_tokens').select('token, user_id').in('user_id', batch).order('token').range(from, to)
    ),
  ]).catch((e) => {
    throw fail(e);
  });
  const live = new Set(liveDebtors.map((p) => p.id));
  const names = new Map(liveDebtors.map((p) => [p.id, p.display_name]));

  const messages: PushMessage[] = [];
  const logRows: Due[] = [];
  const chatLines = new Map<string, string[]>();
  for (const d of due) {
    if (!live.has(d.to_user)) continue;
    const room = roomInfo.get(d.room_id)!;
    const creditor = credById.get(d.from_user)!.display_name;
    const amount = formatINR(d.amount_paise);
    // The chat line reaches everyone, including iPhone web users with no push.
    const lines = chatLines.get(d.room_id) ?? [];
    lines.push(`${names.get(d.to_user)} owes ${creditor} ${amount}`);
    chatLines.set(d.room_id, lines);
    for (const t of tokens.filter((t) => t.user_id === d.to_user)) {
      messages.push({
        to: t.token,
        title: room.name,
        body: `Friendly reminder from ${creditor}: you owe ${amount}`,
        data: { type: 'reminder', room_id: d.room_id, screen: 'balances' },
      });
    }
    logRows.push(d);
  }

  // Logged first: if a later step fails, a rerun must not post the same reminder twice.
  if (logRows.length) {
    const { error } = await db.from('reminder_log').insert(logRows);
    if (error) throw fail(error);
    const { error: chatError } = await db.from('messages').insert(
      [...chatLines].map(([room_id, lines]) => {
        const body = `${REMINDER_PREFIX}${lines.join('. ')}`;
        return { room_id, sender_id: null, kind: 'system', body: body.slice(0, 2000) };
      })
    );
    if (chatError) throw fail(chatError);
  }
  const sent = await sendExpoPush(messages);
  return json(200, {
    ok: true,
    creditors: creditors.length,
    rooms: roomIds.length,
    reminders: logRows.length,
    pushes_ok: sent.ok,
    pushes_failed: sent.failed,
    tokens_removed: sent.removed,
  });
});
