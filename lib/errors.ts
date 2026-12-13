const DB_ERROR_MESSAGES: Record<string, string> = {
  not_signed_in: 'Please sign in again.',
  no_profile: 'Finish setting up your profile first.',
  room_not_found: 'No room has that code. Check it with whoever invited you.',
  too_many_join_attempts: 'Too many tries. Please wait an hour and try again.',
  room_limit_reached: "You're in 3 rooms, the most on Free. Archive a settled room or get Pro for ₹10 a month.",
  room_archived: "This room is archived, so it's read-only.",
  not_a_member: "You're not in this room any more.",
  not_owner: 'Only the room owner can do this.',
  not_creator: 'Only the person who added this can change it.',
  payer_not_member: "That person isn't in the room any more. Pick someone else.",
  shares_do_not_add_up: "The shares don't add up to the bill amount.",
  items_do_not_add_up: "The items and tax don't add up to the bill amount.",
  percent_not_100: 'The percentages need to add up to 100%.',
  all_shares_zero: 'At least one person needs a share.',
  bad_share: 'Something changed in this room. Please check the bill and save again.',
  duplicate_share_user: 'Something changed in this room. Please check the bill and save again.',
  share_user_not_member: 'Something changed in this room. Please check the bill and save again.',
  shares_required: 'Something changed in this room. Please check the bill and save again.',
  percent_required: 'Something changed in this room. Please check the bill and save again.',
  items_required: 'Something changed in this room. Please check the bill and save again.',
  item_needs_people: 'Something changed in this room. Please check the bill and save again.',
  bad_receipt_path: "The receipt didn't upload properly. Please scan it again.",
  pro_required: "That's a Pro feature. Get Pro for ₹10 a month.",
  expense_not_found: 'This was deleted.',
  payment_not_found: 'This was deleted.',
  not_found: 'This was deleted.',
  not_receiver: 'Only the person who got the money can confirm it.',
  not_payer: 'Only the person who paid can cancel it.',
  payment_already_decided: 'This payment was already marked.',
  not_settled: 'Settle up first. You owe or are owed money in this room.',
  member_not_settled: 'They still owe or are owed money here. Settle up first.',
  room_not_settled: 'Everyone needs to be settled before you archive.',
  use_leave_room: 'Use Leave room instead.',
  too_many_messages: "You're sending messages very fast. Please wait a moment.",
  bad_push_token: 'Something went wrong. Try again.',
  bad_date_range: 'Pick a range of a year or less.',
  already_pro: 'You already have Hisaab Pro.',
  scan_limit_reached: "You've scanned 30 receipts today. Try again tomorrow, or type the bill in.",
  scan_failed: "Couldn't read that receipt. Try a clearer photo or type it in.",
  no_subscription: 'No active subscription found.',
  razorpay_error: 'Payment service is busy. Please try again in a moment.',
  member_left_bill: "This bill can't change a person who already left the room.",
  pending_payment: 'Confirm or cancel pending payments in this room first.',
  overpay_former_member: "You can't pay or record more than a former member's balance.",
};

export type ProFeature =
  | 'general'
  | 'rooms'
  | 'receipt_scan'
  | 'item_split'
  | 'recurring'
  | 'charts'
  | 'export'
  | 'auto_remind';

const PRO_FEATURES = new Set<string>([
  'rooms',
  'receipt_scan',
  'item_split',
  'recurring',
  'charts',
  'export',
  'auto_remind',
]);

export function proFeatureFromError(err: unknown): ProFeature | null {
  const code = errorCode(err);
  if (code === 'room_limit_reached') return 'rooms';
  if (code !== 'pro_required') return null;
  if (err && typeof err === 'object') {
    const raw =
      (err as { details?: unknown }).details ?? (err as { detail?: unknown }).detail;
    if (typeof raw === 'string' && PRO_FEATURES.has(raw.trim())) {
      return raw.trim() as ProFeature;
    }
  }
  return 'general';
}

export function errorCode(err: unknown): string | null {
  if (!err || typeof err !== 'object') return null;
  const msg = (err as { message?: unknown }).message;
  if (typeof msg !== 'string') return null;
  const trimmed = msg.trim();
  return trimmed in DB_ERROR_MESSAGES ? trimmed : null;
}

function isNetworkError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const msg = String((err as { message?: unknown }).message ?? '').toLowerCase();
  const name = String((err as { name?: unknown }).name ?? '').toLowerCase();
  return (
    name === 'typeerror' && msg.includes('network') ||
    msg.includes('network request failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror')
  );
}

export function dbErrorText(err: unknown): string {
  const code = errorCode(err);
  if (code) return DB_ERROR_MESSAGES[code];
  if (isNetworkError(err)) return "You're offline. Check your internet.";
  if (err) console.error('[db]', err);
  return 'Something went wrong. Try again.';
}
