import { formatINR, settleUp } from '../../lib/money';
import { adminDb } from '../_lib/admin';
import { ApiError, handle, json, mustEnv, safeEqual } from '../_lib/http';
import { sendExpoPush, type PushMessage } from '../_lib/push';

export const maxDuration = 60;

const DAY = 24 * 3600 * 1000;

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

  const { data: subs, error: e1 } = await db
    .from('subscriptions')
    .select('user_id')
    .gt('pro_until', new Date(now).toISOString());
  if (e1) throw fail(e1);
  if (!subs?.length) return json(200, { ok: true, creditors: 0, rooms: 0, reminders: 0 });

  const { data: creditors, error: e2 } = await db
    .from('profiles')
    .select('id, display_name, remind_every_days')
    .in(
      'id',
      subs.map((s) => s.user_id)
    )
    .eq('auto_remind', true)
    .is('deleted_at', null);
  if (e2) throw fail(e2);
  if (!creditors?.length) return json(200, { ok: true, creditors: 0, rooms: 0, reminders: 0 });
  const credById = new Map(creditors.map((c) => [c.id, c]));

  const { data: mems, error: e3 } = await db
    .from('room_members')
    .select('room_id, user_id, rooms!inner(name, emoji, archived_at)')
    .in(
      'user_id',
      creditors.map((c) => c.id)
    )
    .is('rooms.archived_at', null);
  if (e3) throw fail(e3);
  const roomInfo = new Map<string, { name: string; emoji: string; creditors: string[] }>();
  for (const m of (mems ?? []) as any[]) {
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

  const [{ data: bal, error: e4 }, { data: recent, error: e5 }] = await Promise.all([
    db.from('room_balances').select('room_id, user_id, net_paise').in('room_id', roomIds),
    db
      .from('reminder_log')
      .select('room_id, from_user, to_user, sent_at')
      .in('room_id', roomIds)
      .gte('sent_at', new Date(now - 7 * DAY).toISOString()),
  ]);
  if (e4) throw fail(e4);
  if (e5) throw fail(e5);

  type Due = { room_id: string; from_user: string; to_user: string; amount_paise: number };
  const due: Due[] = [];
  for (const roomId of roomIds) {
    const nets: Record<string, number> = {};
    for (const b of bal ?? []) if (b.room_id === roomId) nets[b.user_id] = Number(b.net_paise);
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
      const sentRecently = (recent ?? []).some(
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
  const [{ data: liveDebtors }, { data: tokens }] = await Promise.all([
    db.from('profiles').select('id').in('id', debtorIds).is('deleted_at', null),
    db.from('push_tokens').select('token, user_id').in('user_id', debtorIds),
  ]);
  const live = new Set((liveDebtors ?? []).map((p) => p.id));

  const messages: PushMessage[] = [];
  const logRows: Due[] = [];
  for (const d of due) {
    if (!live.has(d.to_user)) continue;
    const toks = (tokens ?? []).filter((t) => t.user_id === d.to_user);
    if (!toks.length) continue;
    const room = roomInfo.get(d.room_id)!;
    const body = `Friendly reminder from ${credById.get(d.from_user)!.display_name}: you owe ${formatINR(d.amount_paise)}`;
    for (const t of toks) {
      messages.push({
        to: t.token,
        title: `${room.emoji} ${room.name}`,
        body,
        data: { type: 'reminder', room_id: d.room_id, screen: 'balances' },
      });
    }
    logRows.push(d);
  }

  const sent = await sendExpoPush(messages);
  if (logRows.length) {
    const { error } = await db.from('reminder_log').insert(logRows);
    if (error) throw fail(error);
  }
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
