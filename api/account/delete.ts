import { createClerkClient } from '@clerk/backend';
import { adminDb, userDb } from '../_lib/admin';
import { requireUser } from '../_lib/auth';
import { ApiError, handle, json, mustEnv } from '../_lib/http';
import { cancelPreviousSubscription } from '../_lib/razorpay';

export const POST = handle(async (request) => {
  const { userId, token } = await requireUser(request);

  const { error } = await userDb(token).rpc('delete_my_account');
  if (error) {
    if (error.message === 'not_settled') {
      throw new ApiError(
        409,
        'not_settled',
        'Settle up in every room before deleting your account.'
      );
    }
    if (error.message === 'pending_payment') {
      throw new ApiError(
        409,
        'pending_payment',
        'Wait until pending payments are confirmed or cancelled before deleting your account.'
      );
    }
    console.error('[delete] rpc', error);
    throw new ApiError(500, 'db_error', 'Could not delete your account. Please try again.');
  }

  const db = adminDb();
  const { data: profile } = await db
    .from('profiles')
    .select('deleted_at')
    .eq('id', userId)
    .maybeSingle();
  if (profile && !profile.deleted_at) {
    throw new ApiError(
      500,
      'delete_not_confirmed',
      'Could not delete your account. Please try again.'
    );
  }

  const { data: sub } = await db.from('subscriptions').select('*').eq('user_id', userId).maybeSingle();
  if (
    sub &&
    ['created', 'authenticated', 'active', 'pending', 'halted'].includes(sub.status)
  ) {
    await cancelPreviousSubscription(sub.razorpay_subscription_id);
    const { error: subErr } = await db
      .from('subscriptions')
      .update({ status: 'cancelled', cancel_at_period_end: false, updated_at: new Date().toISOString() })
      .eq('user_id', userId);
    if (subErr) {
      console.error('[delete] sub update', subErr);
      throw new ApiError(500, 'db_error', 'Could not delete your account. Please try again.');
    }
  }

  try {
    await createClerkClient({ secretKey: mustEnv('CLERK_SECRET_KEY') }).users.deleteUser(
      userId
    );
  } catch (e: unknown) {
    const status = (e as { status?: number } | null)?.status;
    if (status !== 404) {
      console.error('[delete] clerk', e);
      throw new ApiError(502, 'clerk_delete_failed', 'Almost done. Please tap Delete again.');
    }
  }

  return json(200, { ok: true });
});
