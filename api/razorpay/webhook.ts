import type { SupabaseClient } from '@supabase/supabase-js';
import { adminDb } from '../_lib/admin';
import { ApiError, handle, json, mustEnv, readRawBody } from '../_lib/http';
import { verifyRazorpaySignature, type RzpSubscription } from '../_lib/razorpay';

const STATUS_BY_EVENT: Record<string, string> = {
  'subscription.authenticated': 'authenticated',
  'subscription.activated': 'active',
  'subscription.charged': 'active',
  'subscription.pending': 'pending',
  'subscription.halted': 'halted',
  'subscription.cancelled': 'cancelled',
  'subscription.completed': 'completed',
};
const EXTENDS = new Set(['subscription.activated', 'subscription.charged']);
const FINAL = new Set(['cancelled', 'completed', 'expired']);

export const POST = handle(async (request) => {
  const raw = await readRawBody(request, 1_000_000);
  const sig = request.headers.get('x-razorpay-signature') ?? '';
  if (!verifyRazorpaySignature(raw, sig, mustEnv('RAZORPAY_WEBHOOK_SECRET'))) {
    throw new ApiError(400, 'bad_signature', 'Signature check failed.');
  }
  const eventId = request.headers.get('x-razorpay-event-id');
  if (!eventId) throw new ApiError(400, 'missing_event_id', 'No event id.');

  let body: any;
  try {
    body = JSON.parse(raw.toString('utf8'));
  } catch {
    throw new ApiError(400, 'bad_json', 'Body must be JSON.');
  }

  const db = adminDb();
  const { data: seen } = await db
    .from('webhook_events')
    .select('event_id')
    .eq('event_id', eventId)
    .maybeSingle();
  if (seen) return json(200, { ok: true, duplicate: true });

  const status = STATUS_BY_EVENT[body?.event];
  if (status) {
    await applySubscriptionEvent(db, body.event, status, body?.payload?.subscription?.entity);
  }

  const { error } = await db
    .from('webhook_events')
    .insert({ event_id: eventId, event: String(body?.event ?? ''), payload: body });
  if (error && error.code !== '23505') {
    console.error('[webhook] log', error);
    throw new ApiError(500, 'db_error', 'Could not save event.');
  }
  return json(200, status ? { ok: true } : { ok: true, ignored: true });
});

async function applySubscriptionEvent(
  db: SupabaseClient,
  event: string,
  status: string,
  ent?: RzpSubscription
) {
  if (!ent?.id || ent.plan_id !== mustEnv('RAZORPAY_PLAN_ID')) return;
  const periodEnd =
    typeof ent.current_end === 'number' && ent.current_end > 0
      ? new Date(ent.current_end * 1000).toISOString()
      : null;
  const nowIso = new Date().toISOString();

  const { data: row } = await db
    .from('subscriptions')
    .select('*')
    .eq('razorpay_subscription_id', ent.id)
    .maybeSingle();

  if (!row) {
    const userId = ent.notes?.clerk_user_id;
    if (!userId) return;
    const { data: other } = await db
      .from('subscriptions')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle();
    if (other) return;
    const { error } = await db.from('subscriptions').insert({
      user_id: userId,
      plan: 'pro_monthly',
      status,
      razorpay_subscription_id: ent.id,
      pro_until: EXTENDS.has(event) ? periodEnd : null,
      updated_at: nowIso,
    });
    if (error) {
      console.error('[webhook] insert', error);
      throw new ApiError(500, 'db_error', 'Could not save.');
    }
    return;
  }

  if (FINAL.has(row.status) && !FINAL.has(status)) return;
  if (row.status === 'active' && status === 'authenticated') return;

  const update: Record<string, unknown> = { status, updated_at: nowIso };
  if (
    EXTENDS.has(event) &&
    periodEnd &&
    (!row.pro_until || Date.parse(periodEnd) > Date.parse(row.pro_until))
  ) {
    update.pro_until = periodEnd;
  }
  if (status === 'cancelled' || status === 'completed') update.cancel_at_period_end = false;

  const { error } = await db
    .from('subscriptions')
    .update(update)
    .eq('razorpay_subscription_id', ent.id);
  if (error) {
    console.error('[webhook] update', error);
    throw new ApiError(500, 'db_error', 'Could not save.');
  }
}
