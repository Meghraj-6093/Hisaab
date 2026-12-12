import { adminDb } from '../_lib/admin';
import { requireUser } from '../_lib/auth';
import { ApiError, handle, json, mustEnv } from '../_lib/http';
import { rzp, type RzpSubscription } from '../_lib/razorpay';

export const POST = handle(async (request) => {
  const { userId } = await requireUser(request);
  const db = adminDb();

  const { data: profile } = await db
    .from('profiles')
    .select('id, deleted_at')
    .eq('id', userId)
    .maybeSingle();
  if (!profile || profile.deleted_at) {
    throw new ApiError(409, 'no_profile', 'Finish setting up your profile first.');
  }

  const { data: sub } = await db
    .from('subscriptions')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  const now = Date.now();
  const stillPro = !!sub?.pro_until && Date.parse(sub.pro_until) > now;
  if (
    sub &&
    stillPro &&
    ['active', 'authenticated', 'pending'].includes(sub.status) &&
    !sub.cancel_at_period_end
  ) {
    throw new ApiError(409, 'already_pro', 'You already have Pro.');
  }

  if (sub?.status === 'created' && now - Date.parse(sub.updated_at) < 30 * 60 * 1000) {
    const existing = await rzp<RzpSubscription>(`/subscriptions/${sub.razorpay_subscription_id}`);
    if (existing.status === 'created' && existing.short_url) {
      return json(200, { short_url: existing.short_url, subscription_id: existing.id });
    }
  }

  if (
    sub &&
    ['created', 'authenticated', 'active', 'pending', 'halted'].includes(sub.status)
  ) {
    try {
      await rzp(`/subscriptions/${sub.razorpay_subscription_id}/cancel`, {
        method: 'POST',
        body: { cancel_at_cycle_end: 0 },
      });
    } catch (e) {
      console.warn('[subscribe] cancel previous sub', e);
    }
  }

  const created = await rzp<RzpSubscription>('/subscriptions', {
    method: 'POST',
    body: {
      plan_id: mustEnv('RAZORPAY_PLAN_ID'),
      total_count: 120,
      quantity: 1,
      customer_notify: 1,
      notes: { clerk_user_id: userId, app: 'hisaab' },
    },
  });

  const { error } = await db.from('subscriptions').upsert(
    {
      user_id: userId,
      plan: 'pro_monthly',
      status: 'created',
      razorpay_subscription_id: created.id,
      cancel_at_period_end: false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );
  if (error) {
    console.error('[subscribe] db', error);
    throw new ApiError(500, 'db_error', 'Could not save. Please try again.');
  }
  return json(200, { short_url: created.short_url, subscription_id: created.id });
});
