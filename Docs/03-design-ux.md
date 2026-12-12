# Hisaab: design and UX spec

Dec 12, 2026 · @Meghraj Ravani

This is the look and behaviour of every Hisaab screen, written so an AI coding tool can build each screen from it without guessing. It goes with "Hisaab: product requirements (PRD)" (what each feature does), "Hisaab: money rules and settle-up algorithm" (how numbers are worked out) and "Hisaab: database schema and security rules" (the functions each screen calls). Where this doc and the PRD differ, the PRD wins.

## How to use this doc

- Build the theme file (`/theme/tokens.ts`) and the shared components first, then the screens. Every screen uses only these tokens and components, so the app looks the same everywhere.
- Each screen section lists its route, what it shows from top to bottom, what each tap does, which database function it calls, and its loading, empty and error states. Build exactly that.
- One Expo codebase serves two places: the Android APK and the iPhone web app (Expo web, added to the Home Screen). Where they differ, the screen says so under "Android only" or "Web only".
- Money is always integer paise in code. Screens show it with `formatINR()` from `/lib/money.ts`: ₹1,23,456.78 in Indian grouping, and whole rupees without ".00" in lists (₹450) but with paise when there are any (₹333.33).

## Design principles

1. **Your number first.** Every room and balance screen leads with what you owe or are owed, in one large figure, coloured green (you get money) or orange (you owe money). Nobody should have to do sums in their head.
2. **One tap to pay.** From anywhere you see "You owe Riya ₹450", one tap opens the Pay screen with the amount and the UPI ID already filled.
3. **Chat is the room.** A room opens on its chat. Bills, payments and changes appear in the chat as cards, so the history reads like a WhatsApp group.
4. **Nothing changes money silently.** Every bill, edit, delete, payment and confirmation posts a card in the chat that everyone sees.
5. **Plain words.** Buttons start with a verb ("Add bill", "Pay ₹450"). No jargon like "settle up" without the plain meaning next to it ("Settle up: pay back what you owe").
6. **Works one-handed.** Main actions sit in the bottom third of the screen. Touch targets are at least 48 by 48 dp.
7. **Calm, not flashy.** Flat surfaces, one accent colour, no gradients, no glass effects, motion only where it explains a change.

## Visual system

All values live in `/theme/tokens.ts` and are read through a `useTheme()` hook that follows the phone's light or dark setting (`useColorScheme()`), with a manual override in Settings (System, Light, Dark). No screen writes a colour, size or font value directly.

### Colour tokens

Every text and background pair below passes WCAG AA contrast (4.5:1 for body text, 3:1 for large text and icons).

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| bg | #F7F7FB | #101017 | Screen background (60%) |
| structure | #E8E7F6 | #232236 | Header, balance hero, tab bar, avatar fills, selected chips (30%) |
| surface | #FFFFFF | #1A1A25 | Cards, sheets, input fields |
| surfaceAlt | #F1F0F9 | #2A2940 | Unselected chips, segmented control track, skeletons |
| border | #DEDDEC | #34334A | Dividers, 1px card & input borders |
| primary | #4F46E5 | #A5A0FF | Main buttons, links, active tab, focus ring (10%) |
| primaryPressed | #4338CA | #8F89F5 | Pressed state of primary |
| onPrimary | #FFFFFF | #17153B | Text and icons on a primary button |
| text | #17162B | #F1F0F8 | Main text |
| textMuted | #55546B | #ABAAC0 | Secondary text, timestamps |
| textFaint | #66657A | #9291A8 | Placeholders, disabled labels |
| positive | #0D7250 | #4ADE9A | "You get back", confirmed payments |
| negative | #B93E0A | #FB923C | "You owe" (with arrow) |
| warning | #9A4A06 | #FBBF24 | Pending payment, Pro ending soon |
| danger | #B91C1C | #F87171 | Delete, leave, real errors |
| onDanger | #FFFFFF | #2A0A0A | Text and icons on filled danger confirm buttons |
| info | #1D4ED8 | #93B4FF | Info banners, system message icon |
| bubbleMine | #E4E2FB | #2C2A55 | Your chat messages |
| bubbleOther | #FFFFFF | #1A1A25 | Other people's chat messages |
| overlay | rgba(0,0,0,0.4) | rgba(0,0,0,0.6) | Behind sheets and dialogs |

Never show money state by colour alone: "You owe" and "You get back" are always written out, and the arrow icon (up for owe, down for get back) goes with the colour.

### Type

Font: Inter (load with `@expo-google-fonts/inter`: 400, 500, 600, 700). Numbers use tabular figures (`fontVariant: ['tabular-nums']`) so amounts line up. Sizes follow the phone's text size setting (`allowFontScaling` on, capped at 1.6x with `maxFontSizeMultiplier`).

| Style | Size / line height | Weight | Used for |
| --- | --- | --- | --- |
| display | 34 / 40 | 700 | The big balance figure |
| title | 22 / 28 | 700 | Screen titles |
| heading | 17 / 22 | 600 | Section headings, card titles |
| body | 16 / 22 | 400 | Normal text, chat text |
| bodyStrong | 16 / 22 | 600 | Amounts in lists, names |
| label | 14 / 18 | 500 | Buttons, input labels, chips |
| caption | 13 / 18 | 400 | Timestamps, helper text |
| micro | 11 / 14 | 600 | Badges ("PRO", unread count), all caps |

### Spacing, size and shape

- **Spacing scale (dp):** 4, 8, 12, 16, 20, 24, 32, 40. Screen side padding is 16. Space between cards is 12. Space between sections is 24.
- **Radius:** 8 for inputs and chips, 12 for cards and buttons, 18 for chat bubbles (4 on the corner nearest the sender), 20 for bottom sheets' top corners, full for avatars and the floating button.
- **Touch targets:** at least 48 by 48 dp, even when the icon is 24.
- **Elevation:** flat by default. Cards use a 1 dp border in `border`. Only bottom sheets and the floating "Add bill" button get a shadow (Android `elevation: 6`, web `box-shadow: 0 4px 16px rgba(0,0,0,0.12)`).
- **Widths on web:** content is centred with a max width of 560 px, so the iPhone web app and a desktop browser look the same.

### Icons

Use `lucide-react-native` (it needs `react-native-svg`, and works in the web build too) at 24 dp, stroke 2. Fixed icon for each idea: Wallet (balances), Receipt (bill), Send (pay), CheckCircle2 (confirmed), Clock (pending), XCircle (rejected), Users (members), UserPlus (invite), MessageCircle (chat), Repeat (monthly bill), ScanLine (scan receipt), BarChart3 (spending), Crown (Pro), Settings, Copy, QrCode, LogOut (leave), Archive, Trash2.

Avatars: a 36 dp circle with the person's initials on a colour picked from 8 muted colours by a hash of their user id, so each person keeps one colour everywhere.

Category icons and labels (the same list as the database): food (Utensils, "Food"), travel (Car, "Travel"), stay (BedDouble, "Stay"), rent (Home, "Rent"), utilities (Zap, "Bills and utilities"), groceries (ShoppingBasket, "Groceries"), shopping (ShoppingBag, "Shopping"), fun (PartyPopper, "Fun"), other (Tag, "Other").

### Motion

- Durations: 120 ms for presses, 200 ms for items appearing, 280 ms for sheets. Easing: ease-out when things enter, ease-in when they leave.
- Animate only opacity and position (`react-native-reanimated`). Never animate an amount counting up.
- New chat message: fades and slides up 8 dp. Payment confirmed: the card's status chip changes with a 200 ms fade, plus one light haptic on Android (`expo-haptics`).
- When the phone's reduce-motion setting is on (`AccessibilityInfo.isReduceMotionEnabled`), all of this becomes an instant change.

## Shared components

Build these in `/components` before any screen. Each takes only the props listed, reads colours from `useTheme()`, and sets `accessibilityRole` and `accessibilityLabel` itself.

| Component | Props | Looks and behaves |
| --- | --- | --- |
| Button | label, onPress, variant (primary, secondary, ghost, danger), icon?, loading?, disabled?, fullWidth? | Height 52, radius 12, label style. Primary: primary fill, onPrimary text. Secondary: surface fill with border. Ghost: no fill, primary text. Danger: danger text on surface, filled danger only inside a confirm dialog. Loading shows a spinner in place of the icon and blocks presses. Disabled is 40% opacity and says why in helper text under it. |
| IconButton | icon, label (for screen readers), onPress, badge? | 48 by 48 touch area, 24 icon. Badge is a small dot or a count in micro style. |
| TextField | label, value, onChangeText, helper?, error?, keyboardType?, maxLength?, autoCapitalize? | Label always shown above the box (never only a placeholder). Height 52, radius 8, border turns primary on focus and danger on error. Error text replaces helper text under the box, starting with what to do ("Enter a UPI ID like name@okaxis"). |
| MoneyField | valuePaise, onChange, label, maxPaise | Big centred field with a fixed "₹" prefix, number keypad (`decimal-pad`), at most 2 decimals, parses with `parseRupeesToPaise`. Shows the amount in words under it for amounts over ₹10,000 ("₹12,500: twelve thousand five hundred rupees") so a missing zero is noticed. |
| Avatar | userId, name, size (28, 36, 56) | Initials on a hashed colour. "Deleted user" shows a grey circle with a dash. |
| BalanceHero | netPaise, subtitle? | Display-size figure. Uses `netLabel()`: "You get back ₹666.66" in positive with ArrowDownLeft, "You owe ₹333.33" in negative with ArrowUpRight, "All settled up" in textMuted with CheckCircle2. |
| PersonRow | user, rightText, rightTone (positive, negative, muted), onPress?, action? | 64 tall: avatar, name, small second line (UPI ID or "left the room"), amount on the right. Optional trailing button ("Pay", "Remind"). |
| RoomCard | room, myNetPaise, lastMessage, unreadCount, archived? | Emoji in a 44 circle, room name (heading), last message preview (caption, one line), your balance on the right, unread badge. Archived rooms are 60% opacity with an Archive icon. |
| ChatBubble | message, mine, showName, showTime | Text messages. Mine on the right in bubbleMine; others on the left in bubbleOther with the sender's name above the first bubble of a run. Time in caption under the last bubble of a run. Long-press copies the text. |
| BillCard | expense, myShare, onPress | A chat card for a bill: Receipt icon, title, total, "Paid by Riya", and "Your share ₹450" (or "You're not in this bill"). Edited bills say "Edited". Deleted bills turn into a one-line system message. |
| PaymentCard | payment, me, onConfirm, onReject, onCancel | A chat card for a payment: Send icon, "Aman paid Riya ₹450 by UPI", status chip (Pending in warning with Clock, Confirmed in positive, Not received in danger, Cancelled in textMuted). The receiver sees "Got it" and "Didn't get it" buttons while pending; the payer sees "Cancel". |
| SystemMessage | text, icon? | Centred caption in textMuted on a surfaceAlt pill ("Riya joined", "Aman changed their UPI ID"). |
| Chip | label, selected, onPress, icon? | Height 36, radius 8. Selected: primary border and primary text with a check. Used for categories, split type, date range. |
| SegmentedControl | options, value, onChange | For Equal / Exact / Percent / Items. The Items segment shows a small Crown for Free users and opens the Pro sheet instead of switching. |
| BottomSheet | open, onClose, title, children | `@gorhom/bottom-sheet` on Android; on web a fixed panel from the bottom with the same look. Drag handle, title, close button. Closes on back button and on tapping the overlay. |
| ConfirmDialog | title, body, confirmLabel, danger?, onConfirm | Two buttons: the safe one on the left ("Keep"), the action on the right ("Delete bill"). Used for every delete, leave, archive and account delete. |
| Banner | tone (info, warning, danger), text, action? | Full-width strip at the top of a screen's content. Used for offline, Pro ending, "Payments to you are waiting". |
| EmptyState | icon, title, body, action? | Centred, 48 icon in textMuted, heading, one or two lines of body, one button. |
| Skeleton | width, height, radius | surfaceAlt block that gently fades between 100% and 60% (static when reduce motion is on). |
| Toast | text, action? | Bottom of screen above the tab area, 3 seconds, one action at most ("Undo" is not used for money; use it only for leaving a draft). |
| ProBadge | none | "PRO" in micro style on a primary pill. |
| ProGate | feature, children | If the user isn't Pro, renders a locked row with a Crown and "Get Pro for ₹10 a month" that opens the Pro screen; otherwise renders children. Reads `my_plan()` from the plan context. |

## Navigation and routes

The app is one stack with no bottom tabs, because almost everything happens inside a room. Expo Router files live in `/app`, flat, one file per screen.

| Route (file) | Screen | Opened from | Back goes to |
| --- | --- | --- | --- |
| `/` (`app/index.tsx`) | Sign in | App start when signed out | Closes the app |
| `/onboarding` | Your name and UPI ID | After first sign in, or whenever the profile has no UPI ID | Can't go back until saved (Sign out link instead) |
| `/rooms` | Your rooms (home) | After sign in and onboarding | Closes the app |
| `/join?code=AB12CD` | Join a room | "Join with code" on Rooms, an invite link, or a deep link | Rooms |
| `/room/[id]` | Room chat | Tapping a room card, after creating or joining | Rooms |
| `/balances/[roomId]` | Balances and settle up | Wallet button in the room header, or tapping the balance strip | Room chat |
| `/bill/new?roomId=` | Add bill | Floating "Add bill" button in the room | Room chat (asks first if there are unsaved changes) |
| `/bill/[id]` | Bill details (and Edit) | Tapping a BillCard | Room chat |
| `/pay?roomId=&to=&amount=` | Pay someone | "Pay" on a PersonRow, a settle-up suggestion, or a reminder notification | Where it was opened from |
| `/recurring/[roomId]` | Monthly bills (Pro) | Room info sheet, "Monthly bills" | Room chat |
| `/spending` | My spending (Pro) | BarChart3 button in the Rooms header | Rooms |
| `/pro` | Hisaab Pro | Any ProGate, Settings, the room limit message | Where it was opened from |

Two things open as bottom sheets over the current screen instead of as routes: **Settings** (from the Settings button in the Rooms header) and **Room info** (from the room name in the room header: members, invite, rename, monthly bills, export, leave, archive).

### Route guards (in `app/_layout.tsx`)

1. Wrap everything in `ClerkProvider` (with the secure-store token cache on Android, the default on web), then a `SupabaseProvider` that makes one client with the Clerk token, then a `PlanProvider` that loads `my_plan()`.
2. While Clerk is loading, show the splash (app icon on bg). Keep the native splash screen up with `expo-splash-screen` until this is done.
3. Signed out: only `/` is allowed. Any other route redirects to `/` and remembers where it was going (for example a `/join?code=` link), and goes there after sign in.
4. Signed in but no profile, or a profile without a UPI ID: redirect to `/onboarding`.
5. Signed in with a profile: `/` and `/onboarding` redirect to `/rooms`.

### Deep links

- App scheme `hisaab` (set `scheme: "hisaab"` in `app.json`). `hisaab://join?code=AB12CD` opens `/join?code=AB12CD`.
- Invite links are `https://SITE_URL/join.html?code=AB12CD`. That download-site page tries to open the app, and falls back to download and web app buttons (see the last section).
- Notification taps carry a `url` field in their data (`/room/<id>`, `/pay?...`, `/balances/<id>`), opened with `router.push`.

### Android back button

Back closes an open sheet or dialog first, then goes back one screen. On Rooms it closes the app. On Add bill with unsaved changes it asks "Discard this bill?" with "Keep editing" and "Discard".

## Screens

Each screen is described top to bottom. "Calls" names the database function or API route from the schema and API docs. Every list that comes from the database shows Skeleton rows while loading, and the shared error state from the States section if loading fails.

### Sign in (`/`)

- **Shows:** the Hisaab logo and name, the line "Split bills with friends. Pay back with UPI.", then "Continue with Google" (primary) and "Continue with phone number" (secondary). Small print at the bottom: "For you and your friends. Not on the Play Store or App Store."
- **Does:** Google uses Clerk's `useSSO()` with the `oauth_google` strategy. Phone uses Clerk's phone code sign in: a TextField for a 10-digit Indian number with a fixed "+91", then a 6-box code field that fills from the SMS on Android and allows paste on web. "Resend code" unlocks after 30 seconds.
- **Errors:** wrong code shows "That code didn't match. Check the SMS and try again." under the boxes. No internet shows the offline Banner.

### Your name and UPI ID (`/onboarding`)

- **Shows:** title "Set up how friends pay you", then three fields: "Your name" (what friends see, 1 to 40 characters, filled from Google if there is one), "UPI ID" (helper: "Like name@okaxis or 98xxxxxx10@paytm. Find it in your UPI app under your profile."), and "Name on your bank account" (helper: "Shown in the UPI app when friends pay you, so they know it's really you.", 1 to 60 characters).
- **Checks as you type** (after the field loses focus, not on every key): the UPI ID is lowercased and trimmed, then checked with `isValidUpiId()`. A green "Looks right" appears under a valid ID. Hisaab can't check that the ID really belongs to the person, so the screen also says: "Double-check it. Money sent to a wrong UPI ID is hard to get back."
- **Button:** "Save and continue" (disabled until all three are valid). Calls: insert into `profiles` (the first time) or update of `display_name, upi_id, upi_name` (later). Then goes to `/rooms`, or to the saved invite link.
- **Also:** a ghost "Sign out" link at the bottom.

### Your rooms (`/rooms`)

- **Header:** title "Hisaab", then BarChart3 (My spending, with a small Crown for Free users), and Settings.
- **Top card:** your total across active rooms: "Overall, you get back ₹1,250" or "Overall, you owe ₹300" or "You're all settled up". This is the sum of `my_net_paise` across active rooms, shown with BalanceHero at heading size.
- **List:** RoomCards from `my_rooms()`, active rooms first ordered by `last_message_at`, then a collapsed "Archived rooms (2)" section. Each card shows your net in that room on the right ("you owe ₹300" in negative, "you get ₹900" in positive, "settled" in textMuted).
- **Bottom actions:** two buttons side by side: "New room" (primary) and "Join with code" (secondary).
- **New room sheet:** emoji picker (a row of 12 common ones: 🏖️ 🏠 🍕 ✈️ 🎉 🏕️ 🚗 🎬 ⚽ 📚 💼 💸, and "More" opens the keyboard), room name field (1 to 40 characters, placeholder "Goa trip"), "Create room". Calls `create_room(name, emoji)`, then opens the new room with the Invite sheet already open.
- **Room limit:** a Free user with 3 active rooms who taps "New room" or joins a 4th sees a sheet: "Free plan has 3 active rooms", "Archive a settled room, or get Pro for unlimited rooms at ₹10 a month.", buttons "See Pro" and "Not now". The same sheet appears if the database answers `room_limit_reached`.
- **Empty:** EmptyState with Users icon, "No rooms yet", "Make a room for a trip, your flat or a dinner, then invite friends with a code.", button "New room".
- **Android only:** a Banner "Turn on notifications to hear about new bills and payments" with "Turn on" until permission is granted or dismissed.

### Join a room (`/join`)

- **Shows:** title "Join a room", a 6-box code field (letters and numbers, auto uppercase, ignores spaces, accepts a pasted full invite link and pulls the code out of it). If the route has `?code=`, it's filled in and the preview loads at once.
- **Preview:** after 6 characters, calls `room_preview(code)` and shows the room's emoji, name and "4 members", with "Join room" (primary).
- **Join:** calls `join_room(code)`. A null answer means no room: show "No room with that code. Check it with the person who invited you." On success opens `/room/<id>`. Already a member opens the room straight away.
- **Errors:** `too_many_join_attempts` shows "Too many tries. Wait an hour and try again." Room limit shows the room limit sheet.

### Room chat (`/room/[id]`)

- **Header:** back, the room emoji and name (tapping opens Room info), a small line "4 members", and the Wallet button to Balances.
- **Balance strip** under the header: your net in this room with BalanceHero at heading size, plus a short action: "Pay" when you owe one person, "Settle up" when you owe several, "Remind" when you get money back (Pro auto reminders aside, this sends a nudge message, see Balances). Tap anywhere on it to open Balances.
- **Pending banner:** if someone marked a payment to you as paid, a warning Banner says "Aman says they paid you ₹450. Check your bank app, then confirm." with "Review" that scrolls to the PaymentCard. Never use he or she in app text; use the person's name or "they".
- **Messages:** newest at the bottom, inverted FlatList, 50 at a time, loading older ones when scrolled to the top. Day separators ("Today", "Yesterday", "12 Dec"). Message kinds: `text` as ChatBubble, `expense` as BillCard, `payment` as PaymentCard, `system` as SystemMessage. New messages arrive through Supabase Realtime (see the architecture doc); if you're scrolled up, a "New messages" pill appears instead of jumping.
- **Composer:** a text field ("Message", up to 2000 characters, grows to 5 lines), a send IconButton, and a plus IconButton that opens a small menu: "Add bill", "Record cash", and for Pro "Scan a receipt". Sending inserts into `messages` with `kind = 'text'`. The message shows at once in a faded state and turns solid when the insert returns; if it fails it shows a red "Not sent. Tap to retry.".
- **Floating button:** "Add bill" with Receipt icon, bottom right above the composer, hidden while the keyboard is open.
- **Archived room:** composer and Add bill are replaced by a Banner "This room is archived. You can read it but not add to it.".
- **Calls:** select from `messages` (with the linked expense and payment), `room_people(id)`, `room_balances` for this room, Realtime on `messages`, `expenses` and `payments` for this room.

### Room info (sheet)

- **Members:** PersonRows from `room_people(id)` with "Owner" chips; people who left show "left the room" and no UPI ID.
- **Invite:** the code in large letters ("AB12CD") with Copy, a "Share invite" button that opens the system share sheet with the PRD's invite text, and a QR of the invite link.
- **Owner only:** "Rename room" (calls `update_room`), "Make a new code" (calls `rotate_invite_code`, with a ConfirmDialog: "The old code will stop working."), "Remove" on each member row (calls `remove_member`; blocked with "Riya still owes or is owed money here. Settle up first."), "Archive room" (calls `archive_room`).
- **Everyone:** "Monthly bills" (Pro, opens `/recurring/<id>`), "Export" (Pro, PDF or CSV, see My spending), "Leave room" (danger, calls `leave_room`; blocked with "You still owe or get back money here. Settle up first.").

### Add bill and Edit bill (`/bill/new`, `/bill/[id]`)

- **Top:** MoneyField "Amount" (₹0.01 to ₹10,00,000), then TextField "What was it for?" (1 to 80 characters, placeholder "Dinner at Thalassa").
- **Paid by:** a row showing "Paid by You" that opens a sheet of members to pick from.
- **Category:** a horizontal row of Chips with the 9 categories, default Other. Typing a title with a known word picks a category ("uber, ola, petrol" to travel, "swiggy, zomato, dinner" to food, "rent" to rent, "wifi, electricity" to utilities, "blinkit, zepto" to groceries) unless the user has already picked one.
- **Date:** "Today" chip; tapping opens a date picker (no future dates).
- **Split:** SegmentedControl Equal / Exact / Percent / Items (Items is Pro).
  - **Equal:** checkbox list of members, all ticked. Each row shows its share from `splitEqual()` live. At least one person.
  - **Exact:** each member has a small money field. A sticky line at the bottom says "₹120 left to assign" or "₹50 too much" (from `checkExact()`) in warning, and turns into "Adds up" in positive when it's right.
  - **Percent:** each member has a percent field (up to 2 decimals). The line says "10% left". Amounts are shown next to each from `splitPercent()`.
  - **Items (Pro):** a list of items (name, price, and avatar chips for who had it), "Add item", and a "Tax, tip or discount" money field that can be negative. Shares come from `splitItems()` and are shown per person. The total of items plus extra must equal the amount; if it doesn't, show "Items add up to ₹560, the bill is ₹588" with "Use ₹560 as the amount".
- **Note:** optional TextField, up to 500 characters.
- **Receipt (Pro):** "Add receipt photo" (camera or gallery with `expo-image-picker`, resized to 1600 px wide with `expo-image-manipulator`, uploaded to the receipts bucket at `<room_id>/<uuid>.jpg`). "Scan it" fills amount, title, date and items from `/api/receipt/scan`, and the user checks them before saving.
- **Save:** "Save bill" (primary, sticky at the bottom). Disabled until the amount, title and split are valid, with the reason in helper text. Calls `create_expense(...)` with a `client_request_id` made when the screen opened, so a double tap or a retry never makes two bills. Edit calls `update_expense(...)`.
- **Bill details** (`/bill/[id]` before Edit): title, total, category icon, date, "Paid by Riya", the receipt photo if any, and each person's share. "Edit" and "Delete" show only for whoever added it (`created_by`). Delete uses ConfirmDialog "Delete this bill? Everyone's balances will change." and calls `delete_expense`.

### Balances (`/balances/[roomId]`)

- **Top:** BalanceHero with your net in this room.
- **Settle up:** a section "Fastest way to settle up" from `settleUp()` on all nets in the room: lines like "You pay Riya ₹450" with a "Pay" button, and lines that don't involve you in textMuted ("Aman pays Riya ₹200"). Helper: "This is the fewest payments that clears everything."
- **Everyone:** PersonRows for each member with their net ("gets back ₹900", "owes ₹300", "settled").
- **Remind:** next to someone who owes you, "Remind" posts a text message in the room in your name: "@Aman, a reminder: you owe me ₹300 for Goa trip." after the user sees and confirms the text in a small sheet. At most once a day per person (checked on the phone).
- **Pending:** a section "Waiting for confirmation" with PaymentCards that are pending, both to and from you.
- **Record cash:** "Someone paid me in cash" opens a sheet: pick the person, the amount, an optional note. Calls `record_cash_received`. It counts at once, because you are the one receiving it.

### Pay (`/pay`)

- **Shows:** the receiver's avatar and name, their UPI ID and bank name ("riya@okaxis · Riya Sharma"), and a MoneyField filled with the amount from the route (editable, ₹1 to ₹1,00,000).
- **Main button:** "Pay ₹450 with a UPI app". Builds the link with `buildUpiLink()` (`upi://pay?pa=...&pn=...&am=450.00&cu=INR&tn=Hisaab Goa trip`) and opens it with `Linking.openURL`. On Android the phone shows its list of UPI apps.
- **If the UPI app refuses:** some apps (often Google Pay and PhonePe) refuse a payment to a person opened from another app. So under the main button there is always: "Didn't work? Pay another way" with three options:
  1. "Copy UPI ID" (copies the ID and shows a Toast "Copied riya@okaxis"). On Android only, a row of app buttons follows: Google Pay, PhonePe, Paytm, BHIM. Each copies the ID and opens that app with `expo-intent-launcher` by its package name, so the user pastes the ID in the app's "Pay UPI ID" screen. Apps not installed are hidden.
  2. "Show QR code": a QR of the same UPI link (`react-native-qrcode-svg`) with "Save to gallery" (Android: `expo-media-library`), so the user can scan it from the gallery inside their UPI app.
  3. "I paid in cash": records a cash payment, which the receiver then confirms.
- **Web only (iPhone):** the main button still tries the UPI link, but iPhones often ignore it, so the copy option comes first and the QR "Save image" uses a long-press hint ("Press and hold the QR, then Save to Photos").
- **After paying:** when the user comes back to Hisaab (`AppState` becomes active) after opening a UPI app, a sheet asks "Did your payment to Riya go through?" with "Yes, I paid ₹450" (calls `record_payment(room, to, amount, 'upi')` with a `client_request_id`) and "No, it didn't go through". There is also a plain "I've already paid" link on the screen for when the user paid some other way.
- **After recording:** a Toast "Riya will confirm when they see it", and the screen goes back. The PaymentCard shows as Pending until confirmed.

### Settings (sheet)

- **Profile:** your avatar, name, and "Edit" opening the same three fields as onboarding. Changing the UPI ID shows a ConfirmDialog "Change your UPI ID? Your rooms will see a message that it changed.".
- **Plan:** "Free · 2 of 3 rooms used" with "Get Pro", or "Pro · renews 12 Jan" with "Manage".
- **Notifications (Android only):** a switch for push, and for Pro users "Remind people who owe me" (switch, `auto_remind`) with "Every 3 days" or "Every 7 days" (`remind_every_days`).
- **Appearance:** System, Light, Dark.
- **Help:** "How Hisaab works" (a short 4-card explainer), "Get the Android app" (link to the download site), "Version 1.0.0".
- **Account:** "Sign out", and "Delete my account" (danger). Delete first explains: "You'll leave all your rooms. Bills you were in stay, with your name shown as Deleted user. You can only do this when you're settled up everywhere." Then a ConfirmDialog where the user types DELETE. Calls `/api/account/delete`.

### Monthly bills (`/recurring/[roomId]`, Pro)

- **List:** each monthly bill with Repeat icon, title, amount, "Every month on the 5th", "Next: 5 Jan", and a status chip (Active, Paused). Paused bills say why: "Paused because your Pro ended", "Paused because someone in it left the room", "Paused by you".
- **Add:** "New monthly bill" opens a form like Add bill but with only Equal and Exact splits and a "Day of the month" picker 1 to 28 (helper: "Up to the 28th so it works in every month."). Calls `create_recurring_bill`.
- **Each row:** a switch to pause and resume (calls `set_recurring_bill_active`) and "Stop" (ConfirmDialog, calls `delete_recurring_bill`; bills already added stay). Only the person who set it up sees these.
- **Empty:** "No monthly bills", "Add rent, Wi-Fi or a maid's salary once and Hisaab adds it on the same day every month.".

### My spending (`/spending`, Pro)

- **Filters:** Chips for "This month", "Last 3 months", "This year", "Custom" (at most 366 days), and a room picker ("All rooms" by default).
- **Chart:** a stacked bar chart, one bar per month, stacked by category, showing your share only (from `get_spending_summary`). Use `victory-native` on Android and the same component on web, or draw bars with `react-native-svg` if that is lighter. Each category keeps the same colour as its chip. Tapping a bar shows that month's numbers.
- **Totals:** a list of categories with amounts and percentages, largest first.
- **Export:** in Room info, "Export" lets a Pro user pick PDF or CSV for that room. Both use `get_room_export(room)`. PDF: `expo-print` makes it from an HTML table (room name, dates, every bill and payment, your share column, totals) and `expo-sharing` shares the file. CSV: columns kind, date, title, category, amount, paid by, to, my share, status, with amounts in rupees with 2 decimals, saved and shared the same way. On web both download the file.

### Hisaab Pro (`/pro`)

- **Shows:** Crown icon, "Hisaab Pro", "₹10 a month. Cancel any time.", then a two-column table Free and Pro using the PRD's Free and Pro list (unlimited rooms, receipt scan, item splits, monthly bills, auto reminders, charts and export).
- **Button:** "Get Pro for ₹10 a month". Calls `/api/pro/subscribe`, which returns a Razorpay link; open it with `expo-web-browser` (Android) or the same tab (web). Razorpay's page handles UPI Autopay or card. Hisaab never sees payment details.
- **After paying:** when the user comes back, show "Checking your payment…" and refresh `my_plan()` every 3 seconds for up to 60 seconds. When `is_pro` turns true: "You're on Pro" with a short list of what's unlocked. If it doesn't within 60 seconds: "Your payment is still being checked. Pro turns on as soon as Razorpay confirms it, usually within a few minutes.".
- **Already Pro:** shows "Pro until 12 Jan" and "Cancel Pro" (calls `/api/pro/cancel` after a ConfirmDialog: "Pro stays on until 12 Jan. After that you can't make a 4th active room, Pro features lock, and your monthly bills pause. Rooms you already have keep working.").

## Key flows

Each flow is the exact path a person takes. Use these as manual test scripts too.

### 1. First time: sign in to first room

1. Open the app, see Sign in, tap "Continue with Google" and pick an account.
2. Land on onboarding with the name filled in. Type the UPI ID and bank name, tap "Save and continue".
3. Land on Rooms, empty state. Tap "New room", pick 🏖️, type "Goa trip", tap "Create room".
4. The room opens with the Invite sheet up. Tap "Share invite" and send it to a WhatsApp group.

### 2. Joining from an invite

1. A friend taps the link in WhatsApp. The download site's join page opens.
2. If the Android app is installed, the page opens it at `/join?code=AB12CD`. If not, the page shows "Download for Android" and "Open the web app" (iPhone), and the code in big letters.
3. If signed out, the friend signs in and does onboarding first; the app then returns to the join screen with the code filled.
4. The preview shows "Goa trip · 3 members". Tap "Join room". The chat shows "Bilal joined".

### 3. Adding a bill split equally

1. In the room, tap "Add bill". Type 1000 in Amount and "Villa" as the title, then tap the Stay chip (no keyword picks it for "villa").
2. Leave "Paid by You" and Equal with everyone ticked. Rows show ₹333.34, ₹333.33, ₹333.33 (the extra paisa goes to the first person by the money rules).
3. Tap "Save bill". The chat shows a BillCard. The balance strip now says "You get back ₹666.66".

### 4. Paying back with UPI

1. Bilal opens the room and sees "You owe ₹333.33" with "Pay". Taps it.
2. Pay screen shows "Asha · asha@okaxis · Asha K" and ₹333.33. Taps "Pay ₹333.33 with a UPI app" and picks Paytm.
3. Paytm opens with the ID, name and amount filled. Bilal pays with the UPI PIN in Paytm.
4. Back in Hisaab, the sheet asks "Did your payment to Asha go through?". Taps "Yes, I paid ₹333.33".
5. The chat shows a PaymentCard "Bilal paid Asha ₹333.33 by UPI · Pending". Balances don't change yet.
6. Asha gets a push "Bilal says they paid you ₹333.33. Check and confirm." Opens it, checks the bank app, taps "Got it". The card turns Confirmed and both balances update.
7. If Asha taps "Didn't get it", the card turns "Not received", Bilal gets a push, and Bilal still owes the money.

### 5. When the UPI app refuses

1. Bilal taps "Pay" and picks Google Pay, which shows an error or blocks the payment.
2. Bilal returns, answers "No, it didn't go through", and taps "Didn't work? Pay another way".
3. Taps the Google Pay button in the copy row. Hisaab copies asha@okaxis and opens Google Pay. Bilal picks "Pay UPI ID", pastes, types ₹333.33 and pays.
4. Back in Hisaab, taps "I've already paid" and records it. Same confirm step as flow 4.

### 6. Leaving a room

1. Bilal opens Room info and taps "Leave room".
2. If Bilal's net is ₹1 or more either way, a dialog says "You still owe or get back money here. Settle up first." with "See balances".
3. If settled, a ConfirmDialog "Leave Goa trip? You'll lose access to its chat." Then the chat shows "Bilal left" and Bilal returns to Rooms.
4. If the owner leaves, the person who joined earliest becomes owner, and the chat says so.

### 7. Going Pro

1. A Free user taps "Items" in the split control, or New room with 3 active rooms, and sees the Pro sheet.
2. Taps "Get Pro for ₹10 a month". Razorpay's page opens. The user approves UPI Autopay in their UPI app.
3. Comes back, sees "Checking your payment…", then "You're on Pro". The Items split now works.

## Loading, empty, error and offline states

| State | What the user sees | Rule |
| --- | --- | --- |
| First load of a list | 3 to 6 Skeleton rows shaped like the real rows | Show skeletons only if loading takes over 150 ms, so fast loads don't flicker. |
| Refresh | Pull-to-refresh spinner at the top | Every list screen supports pull-to-refresh. |
| Saving (bill, payment, profile) | The button shows its spinner and stays pressed; the rest of the form stays visible | Never cover the whole screen with a spinner. Block a second tap. |
| Empty | EmptyState with one action | Each empty state says what the screen is for and the first step (see each screen). |
| Load failed | Inline card: "Couldn't load this. Check your internet and try again." with "Try again" | Keep any data already shown; don't blank the screen. |
| Save failed | The form stays filled; an inline error above the button with the plain reason from the error table | Never lose what the user typed. |
| Offline | Banner "You're offline. You can read, but changes wait until you're back online." | Detect with `@react-native-community/netinfo`. Disable Save buttons with that reason. Chat messages typed offline stay in the composer, not queued. |
| Signed out by Clerk (token expired) | Redirect to Sign in, then back to the same screen | Handled in `_layout.tsx`. |
| Realtime dropped | Nothing visible; reconnect in the background, and refetch the latest 50 messages when it reconnects | Also refetch when the app comes back to the foreground. |
| Pro ended | Banner on Rooms "Your Pro ended on 12 Jan. Monthly bills are paused." with "Renew" | Shown for 7 days after `pro_until`. |
| App update available (Android) | Banner on Rooms "A new version of Hisaab is ready." with "Download" opening the download site | Compare the app version with `latest.json` on the download site once a day. |

## Copy and wording

### Rules for every piece of text

- Sentence case everywhere ("Add bill", not "Add Bill"). The app name is always "Hisaab".
- Buttons start with a verb and say what happens: "Save bill", "Pay ₹450", "Leave room". Never "OK", "Submit" or "Yes".
- Money words: "You owe" and "You get back". "Settled up" means less than ₹1 either way. Never "debt", "credit" or "due".
- Use people's names, never he or she. When a name won't fit, use "they".
- Errors say what happened and what to do next, without blaming: "That code didn't match. Check the SMS and try again.", not "Invalid OTP".
- No exclamation marks anywhere, even on success ("You're on Pro"). Keep the tone calm.
- Amounts always use `formatINR()`. Dates use "12 Dec" in lists and "12 Dec 2026" on details, in the phone's time zone (India for most users).
- English only in version 1. Keep all strings in `/lib/strings.ts` so Hindi can be added later.

### Error messages

The app maps every database error code to plain words in `/lib/errors.ts` (`dbErrorText`). The full list of codes and their words is in the Error codes section of "Hisaab: database schema and security rules", so there is one source. Server routes return `{ error: { code, message } }` and the app shows `message` (written for people) unless `errors.ts` has better words for that `code`. For any unknown error show: "Something went wrong. Try again, and if it keeps happening, tell Meghraj."

### System messages in the chat

These are written by the database, so the app shows them as they come. They are listed here so the words stay consistent if changed:

- "Asha created the room", "Bilal joined", "Bilal left", "Asha removed Bilal", "Chitra is now the room owner"
- "Asha renamed the room to Goa 2027", "Asha made a new invite code. The old one no longer works.", "Asha archived the room"
- "Asha changed their UPI ID"
- Bills: the BillCard itself when added, "Asha edited Villa" when edited (the card also shows an "Edited" tag), and "Asha deleted Villa" when deleted
- Payments: "Bilal paid Asha", "Asha got cash from Chitra", "Asha confirmed the payment from Bilal", "Asha did not receive the payment from Bilal", "Bilal cancelled a payment"
- Monthly bills: "Dev set up a monthly bill: Wifi", "Dev stopped the monthly bill: Wifi", "The monthly bill "Wifi" is paused because Pro has ended for Dev"

### Push notification texts (Android)

| Event | Title | Body | Opens |
| --- | --- | --- | --- |
| New bill you're in | Goa trip | Asha added Villa · your share ₹333.33 | `/room/<id>` |
| Payment to you marked paid | Goa trip | Bilal says they paid you ₹333.33. Check and confirm. | `/room/<id>` |
| Your payment confirmed | Goa trip | Asha confirmed your ₹333.33 | `/balances/<id>` |
| Your payment not received | Goa trip | Asha says your ₹333.33 didn't arrive | `/pay?...` |
| New chat message | Goa trip | Bilal: See you at 6 | `/room/<id>` |
| Auto reminder (Pro) | Goa trip | Friendly reminder from Asha: you owe ₹300 | `/pay?roomId=&to=&amount=` |

Chat message pushes are grouped per room (Android notification `tag` = room id) so a busy chat shows one notification, not twenty.

## Accessibility

- **Contrast:** use only the colour tokens; they were checked to pass WCAG AA in both themes.
- **Screen readers:** every IconButton has a label ("Open balances", "Send message"). Amounts are read as words by giving the Text an `accessibilityLabel` like "You owe 333 rupees 33 paise". BillCard and PaymentCard are one focusable item each with a full sentence label ("Bill, Villa, 1000 rupees, paid by Asha, your share 333 rupees 33 paise").
- **Text size:** all text scales with the phone setting up to 1.6x; layouts must wrap, not cut off. Test at the largest size.
- **Touch:** 48 dp minimum targets, 8 dp minimum gap between targets.
- **Not colour alone:** owe and get back always have words and an arrow; payment status always has a word and an icon.
- **Focus on web:** visible focus ring (2 px primary outline, 2 px offset) on every pressable element, and everything reachable with Tab.
- **Forms:** every field has a visible label; errors are announced (`accessibilityLiveRegion="polite"` on Android, `aria-live` on web).
- **Motion:** respect reduce motion as described under Motion.
- **Haptics:** only as an extra, never the only signal.

## Download site and iPhone web app

The download site is plain HTML, CSS and JavaScript in separate files (`/site/index.html`, `/site/join.html`, `/site/styles.css`, `/site/app.js`, `/site/latest.json`, `/site/img/`), deployed as its own Vercel project. It uses the same colour tokens and Inter font as the app, written as CSS variables in `styles.css` with a `prefers-color-scheme: dark` block.

### Home page (`index.html`)

1. **Top:** logo, "Hisaab", and "Split bills with friends. Pay back with UPI."
2. **Android card:** "Download for Android" (primary button to the APK link, `APK_URL` in `app.js`), the version and size from `latest.json` ("Version 1.0.0 · 28 MB"), and the install steps:
   1. Tap Download, then open the file from your notifications.
   2. If Android asks, allow your browser to "Install unknown apps" (Settings opens for you).
   3. Tap Install, then Open. A small line: "Android may warn that the app isn't from the Play Store. That's expected, because Hisaab is shared privately."
3. **iPhone card:** "Open Hisaab on iPhone" (button to the web app URL, `WEBAPP_URL`), then the steps: "In Safari, tap Share, then Add to Home Screen, then Add." with three small screenshots. A line: "It works like an app, but iPhone doesn't allow notifications for it in this version."
4. **Footer:** "Made by Meghraj for friends." and the version.

The page detects the phone (`navigator.userAgent` has "Android" or "iPhone"/"iPad") and puts that card first, without hiding the other.

### Join page (`join.html?code=AB12CD`)

1. Reads the code from the address, checks it against `^[A-HJ-NP-Z2-9]{6}$`, and shows it in large letters: "You're invited to a Hisaab room" and "Room code: AB12CD" with Copy.
2. **On Android:** tries to open the app at once with `intent://join?code=AB12CD#Intent;scheme=hisaab;package=com.yourname.hisaab;end`. If the app isn't installed, Chrome stays on the page, which shows "Get the app" (the APK link) and "I've installed it, open the room" (the same intent link).
3. **On iPhone and computers:** shows "Open in Hisaab web app" linking to `WEBAPP_URL/join?code=AB12CD`.
4. An unknown or missing code shows "This invite link looks broken. Ask your friend for the 6-letter room code." and a code box that goes to the same links.

The page never calls the database. It only passes the code on, so it needs no keys.

### `latest.json`

```json
{ "version": "1.0.0", "versionCode": 1, "apkUrl": "APK_URL", "sizeMb": 28, "notes": "First release" }
```

The app reads this once a day to show the update Banner, and the site reads it for the version line. Update it each time a new APK is released.

### iPhone web app (Expo web build)

- Built with `npx expo export --platform web` and deployed as its own Vercel project (the one that also holds `/api`). Uses `output: "single"` in `app.json`'s `web` section so every route serves the app.
- Home Screen setup in `app.json` `web`: `name` "Hisaab", `shortName` "Hisaab", `themeColor` "#0E7C66", `backgroundColor` "#F7F7F5", `display` "standalone", and a 512 px icon. Add `<meta name="apple-mobile-web-app-capable" content="yes">`, an `apple-touch-icon` (180 px) and the status bar style in `app/+html.tsx`.
- Layout is the same as the Android app, centred at 560 px wide on large screens, and respects the iPhone notch with `react-native-safe-area-context`.
- Differences from Android: no push notifications, no app-switch buttons on Pay, QR is saved by press and hold, and files from Export download instead of opening the share sheet.
