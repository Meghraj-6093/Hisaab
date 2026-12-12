export type Profile = {
  id: string;
  display_name: string;
  upi_id: string;
  upi_name: string;
  auto_remind?: boolean;
  remind_every_days?: 3 | 7;
  created_at: string;
};

export type Room = {
  id: string;
  name: string;
  emoji: string;
  invite_code: string;
  created_by: string;
  created_at: string;
  archived_at: string | null;
};

export type RoomMember = {
  room_id: string;
  user_id: string;
  role: 'owner' | 'member';
  joined_at: string;
};

export type MessageKind = 'text' | 'expense' | 'payment' | 'system';

export type Message = {
  id: number;
  room_id: string;
  sender_id: string | null;
  kind: MessageKind;
  body: string;
  expense_id: string | null;
  payment_id: string | null;
  created_at: string;
};

export type SplitType = 'equal' | 'exact' | 'percent' | 'items';

export type ExpenseCategory =
  | 'food'
  | 'travel'
  | 'stay'
  | 'rent'
  | 'utilities'
  | 'groceries'
  | 'shopping'
  | 'fun'
  | 'other';

export type ExpenseShare = {
  expense_id: string;
  user_id: string;
  share_paise: number;
  percent_bp: number | null;
};

export type ExpenseItem = {
  id: string;
  expense_id: string;
  position: number;
  name: string;
  amount_paise: number;
  expense_item_people?: { user_id: string }[];
};

export type Expense = {
  id: string;
  room_id: string;
  paid_by: string;
  title: string;
  amount_paise: number;
  split_type: SplitType;
  category: ExpenseCategory;
  spent_on: string;
  note: string | null;
  items_extra_paise: number;
  receipt_path: string | null;
  recurring_bill_id: string | null;
  client_request_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  expense_shares?: Pick<ExpenseShare, 'user_id' | 'share_paise' | 'percent_bp'>[];
  expense_items?: ExpenseItem[];
};

export type RoomPerson = {
  user_id: string;
  display_name: string;
  is_member: boolean;
  role: 'owner' | 'member' | null;
  joined_at: string | null;
  upi_id: string | null;
  upi_name: string | null;
};

export type MyRoom = {
  room_id: string;
  name: string;
  emoji: string;
  role: 'owner' | 'member';
  member_count: number;
  last_message_at: string | null;
  my_net_paise: number;
  archived_at: string | null;
};

export type RoomBalance = {
  room_id: string;
  user_id: string;
  paid_paise: number;
  share_paise: number;
  sent_paise: number;
  received_paise: number;
  net_paise: number;
};

export type PaymentMethod = 'upi' | 'cash';
export type PaymentStatus = 'pending' | 'confirmed' | 'rejected' | 'cancelled';

export type Payment = {
  id: string;
  room_id: string;
  from_user: string;
  to_user: string;
  amount_paise: number;
  to_upi_id: string | null;
  to_upi_name: string | null;
  method: PaymentMethod;
  status: PaymentStatus;
  note: string | null;
  client_request_id: string | null;
  created_by: string;
  created_at: string;
  decided_at: string | null;
};

export type SubscriptionStatus =
  | 'created'
  | 'authenticated'
  | 'active'
  | 'pending'
  | 'halted'
  | 'cancelled'
  | 'completed'
  | 'expired';

export type Subscription = {
  user_id: string;
  plan: string;
  status: SubscriptionStatus;
  razorpay_subscription_id: string;
  pro_until: string | null;
  cancel_at_period_end: boolean;
  updated_at: string;
};

export type PlanInfo = {
  is_pro: boolean;
  pro_until: string | null;
  status: SubscriptionStatus | null;
  cancel_at_period_end: boolean;
  active_rooms: number;
  room_limit: number | null;
};

export type RecurringBillPerson = {
  user_id: string;
  share_paise: number | null;
};

export type RecurringBill = {
  id: string;
  room_id: string;
  title: string;
  amount_paise: number;
  paid_by: string;
  split_type: 'equal' | 'exact';
  category: ExpenseCategory;
  day_of_month: number;
  next_run_on: string;
  active: boolean;
  paused_reason: string | null;
  created_by: string;
  created_at: string;
  recurring_bill_people?: RecurringBillPerson[];
};
