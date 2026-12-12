import { adminDb } from '../_lib/admin';
import { requireUser } from '../_lib/auth';
import { ApiError, handle, json } from '../_lib/http';
import { rzp } from '../_lib/razorpay';

export const POST = handle(async (request) => {
  const { userId } = await requireUser(request);
  const db = adminDb();
  const { data: sub } = await db
    .from('subscriptions')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (!sub || !['active', 'authenticated', 'pending'].includes(sub.status)) {
    throw new ApiError(409, 'no_subscription', 'You have no Pro plan to cancel.');
  }
  if (sub.cancel_at_period_end) {
    return json(200, { ok: true, pro_until: sub.pro_until, already: true });
  }

  await rzp(`/subscriptions/${sub.razorpay_subscription_id}/cancel`, {
    method: 'POST',
    body: { cancel_at_cycle_end: sub.status === 'authenticated' ? 0 : 1 },
  });
  const { error } = await db
    .from('subscriptions')
    .update({ cancel_at_period_end: true, updated_at: new Date().toISOString() })
    .eq('user_id', userId);
  if (error) throw new ApiError(500, 'db_error', 'Could not save. Please try again.');
  return json(200, { ok: true, pro_until: sub.pro_until, already: false });
});
