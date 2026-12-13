# Hisaab: design and UX spec

Dec 12, 2026 · @Meghraj Ravani

This is the look and behaviour of every Hisaab screen, written so an AI coding tool can build each screen from it without guessing. It goes with "Hisaab: product requirements (PRD)" (what each feature does), "Hisaab: money rules and settle-up algorithm" (how numbers are worked out) and "Hisaab: database schema and security rules" (the functions each screen calls). Where this doc and the PRD differ, the PRD wins.

## How to use this doc

- Build the theme (`styles/theme/`) and the shared components first, then the screens. Every screen uses only these tokens and components, so the app looks the same everywhere.
- Each screen section lists its route, what it shows from top to bottom, what each tap does, which database function it calls, and its loading, empty and error states. Build exactly that.
- One Expo codebase serves two places: the Android APK and the iPhone web app (Expo web, added to the Home Screen). Where they differ, the screen says so under "Android only" or "Web only".
- Money is always integer paise in code. Screens show it with `formatINR()` from `/lib/money.ts`: ₹1,23,456.78 in Indian grouping, and whole rupees without ".00" in lists (₹450) but with paise when there are any (₹333.33).

## Design principles

1. **Your number first.** Every room and balance screen leads with what you owe or are owed, in one large figure, coloured green (you get money) or red (you owe money). Nobody should have to do sums in their head.
2. **One tap to pay.** From anywhere you see "You owe Riya ₹450", one tap opens the Pay screen with the amount and the UPI ID already filled.
3. **Chat is the room.** A room opens on its chat. Bills, payments and changes appear in the chat as cards, so the history reads like a WhatsApp group.
4. **Nothing changes money silently.** Every bill, edit, delete, payment and confirmation posts a card in the chat that everyone sees.
5. **Plain words.** Buttons start with a verb ("Add bill", "Pay ₹450"). No jargon like "settle up" without the plain meaning next to it ("Settle up: pay back what you owe").
6. **Works one-handed.** Main actions sit in the bottom third of the screen. Touch targets are at least 48 by 48 dp.
7. **Colour carries meaning.** The app is near-black with white actions. Colour comes from rooms, categories, people and money, never from decoration. Green and red mean money (and the green "Recorded" screen). Motion only where it explains a change.

Everything is free: there is no paid plan and no room limit.

Offline: saved rooms, bills and balances can be read. New bills and payments wait on the device and are sent when the internet returns.

## Visual system

All values live in `styles/theme/` (`colors.ts`, `typography.ts`, `spacing.ts`, `elevation.ts`) and are read through `useTheme()` in `styles/theme/index.ts`. The app is dark only: it does not follow the phone’s light setting. No screen or component writes a colour, size or font value directly. Screens are near-black, cards are a step lighter, primary actions are white, and history sits on a white sheet. Each room has a solid bright colour picked from its id, with dark text on it.

### Colour tokens

Text on the bright colours is always `onBright` or the room colour’s own ink. Do not put `positive` or `negative` text on a bright colour: put it on a dark pill (as bill cards do). Money colours are used for money only.

| Token | Value | Used for |
| --- | --- | --- |
| bg | #0D0D10 | Screen background |
| structure | #0D0D10 | Same as bg (headers) |
| highlight | #23232B | Highlighted surfaces |
| surface | #19191E | Cards, bottom sheets, input fields |
| surfaceAlt | #26262E | Pressed rows, skeletons, operator keys, disabled controls |
| border | #2C2C35 | Dividers and card edges |
| primary | #FFFFFF | Main buttons, selected chips, focus ring |
| primaryPressed | #D9D9DF | Pressed state of primary |
| onPrimary | #0D0D10 | Text and icons on primary |
| text | #FFFFFF | Main text |
| textMuted | #A4A4AE | Secondary text, timestamps |
| textFaint | #8D8D97 | Placeholders, disabled button outlines |
| positive | #3DF58A | "You get back", confirmed payments |
| negative | #FF7A70 | "You owe" (with arrow) |
| warning | #FFB45C | Pending payment |
| danger | #FF7A70 | Delete, leave, real errors |
| dangerPressed | #E85C52 | Pressed state of danger |
| onDanger | #1F0402 | Text and icons on filled danger buttons |
| info | #8FC9FF | Info banners |
| bubbleMine | #3A2E66 | Your chat messages |
| bubbleOther | #1C1C22 | Other people's chat messages |
| overlay | rgba(0,0,0,0.7) | Behind sheets and dialogs |
| qrBg | #FFFFFF | Behind QR codes |
| sheet | #FFFFFF | White sheet that holds history |
| sheetPressed | #F1F1F4 | Pressed row on the sheet |
| onSheet | #111114 | Text on the sheet |
| onSheetMuted | #63636D | Secondary text on the sheet |
| sheetLine | #E8E8ED | Dividers on the sheet |
| onBright | #0D0D10 | Text on room, category and avatar colours |

Category colours (`colors.categories`), the room colours (`colors.roomPalette`, each a `bg` and an `ink`) and the 8-colour avatar palette (`colors.avatarPalette`) are also defined in `colors.ts`. `pickById()` gives an id the same colour everywhere.

Never show money state by colour alone: "You owe" and "You get back" are always written out, and the arrow icon (up for owe, down for get back) goes with the colour.

### Type

Font: the system font on iOS (San Francisco), and Inter on Android and web (`@expo-google-fonts/inter`: 400, 500, 600, 700). Numbers use tabular figures (`tabularNums`) so amounts line up. Text follows the phone's Dynamic Type setting by default, so no screen sets a fixed text size.

| Style | Size / line height | Weight | Used for |
| --- | --- | --- | --- |
| largeTitle | 34 / 41 | 700 | Native large screen titles |
| hero | 48 / 56 | 700 | Very large amounts, the "Recorded" title |
| display | 34 / 41 | 700 | The big balance figure |
| title | 22 / 28 | 700 | Screen titles |
| heading | 17 / 22 | 600 | Section headings, card titles |
| body | 17 / 22 | 400 | Normal text, chat text |
| bodyStrong | 17 / 22 | 600 | Amounts in lists, names, button labels |
| label | 15 / 20 | 500 | Input labels, chips, secondary buttons |
| caption | 13 / 18 | 400 | Timestamps, helper text |
| micro | 11 / 13 | 600 | Badges (unread count), all caps |

### Spacing, size and shape

- **Spacing scale (pt, 8 pt grid):** `xs` 4, `sm` 8, `md` 16, `xl` 24, `xxxl` 32, `xxxxl` 40. `lg` and `xxl` alias `md` and `xl` for readability. Screen side padding is `md` (16). Space between cards is `sm` (8) to `md` (16). Space between sections is `xl` (24).
- **Radius:** `input` 14, `card` 22, `button` fully round, `bubble` 20 (`bubbleTail` 6 on the corner nearest the sender), `sheet` 28, `full` for avatars and labels.
- **Edges:** 1 px (`stroke`) in `border` where a divider or card edge is needed. Coloured cards have none.
- **Touch targets:** at least 48 by 48 dp, even when the icon is 24. Chips (38 tall, with extra hit slop) and segments (40 tall) are the smaller exceptions. Primary buttons are 50 pt tall and fully round.
- **Elevation:** flat. Depth comes from surface colour. Only the floating tab bar, toasts and bottom sheets have a soft shadow (`floating`, `sheet`). A pressed button scales down slightly.
- **Widths on web:** content is centred with a max width of 560 px, so the web app and a desktop browser look the same.

### Icons

Use `lucide-react-native` at 24 pt, stroke 2, for all icons, including the tab bar on every platform.

Fixed icon for each idea: Wallet (balances), Receipt (bill), Send (pay), CheckCircle2 (confirmed), Clock (pending), XCircle (rejected), Users (members), UserPlus (invite), MessageCircle (chat), Repeat (monthly bill), ScanLine (scan receipt), BarChart3 (spending), Settings, Copy, QrCode, LogOut (leave), Archive, Trash2.

Avatars: a 36 pt circle with the person's initials on a colour picked from the 8-colour avatar palette by a hash of their user id, so each person keeps one colour everywhere. Rooms are shown by name and initials. Room emoji are not shown in the app, and push notification titles use the room name only.

Category icons and labels (the same list as the database): food (Utensils, "Food"), travel (Car, "Travel"), stay (Bed, "Stay"), rent (Home, "Rent"), utilities (Zap, "Bills & utilities"), groceries (ShoppingBasket, "Groceries"), shopping (ShoppingBag, "Shopping"), fun (PartyPopper, "Fun"), other (Tag, "Other").

### Motion

- Durations (`motion` in `styles/theme/spacing.ts`): 90 ms press in, 160 ms press out, 260 ms for items and toasts appearing, 45 ms stagger between list items. Easing: ease-out when things enter, ease-in when they leave.
- Animate only opacity and position (`react-native-reanimated`). Never animate an amount counting up.
- New chat message: fades and slides up. Payment confirmed: the card's status chip changes with a short fade.
- When the phone's reduce-motion setting is on, all of this becomes an instant change. Reanimated screens read `useReducedMotion()` and skip their entrance animations; the loading skeleton reads `AccessibilityInfo.isReduceMotionEnabled()` and stops pulsing.

## Shared components

Core UI primitives live in `/components/ui/`, reading tokens from `useTheme()` in `/styles/theme/`, and domain cards/sheets live in `/components/`:

| Component | Props | Looks and behaves |
| --- | --- | --- |
| Button | label, onPress, variant (`primary`, `secondary`, `ghost`, `danger`, `dangerSolid`), icon?, loading?, disabled?, helperText?, fullWidth? | Fully round, min height 50, label in `bodyStrong`. Primary: white fill, dark text. Secondary: `surface` fill. Danger: `danger` text on `surface`. |
| IconButton | icon, label, onPress, badge?, disabled? | Min 48 by 48 touch area, 24 dp Lucide icon, required `accessibilityLabel`. |
| ScreenHeader | title, subtitle?, showBack?, onBack?, backLabel?, onTitlePress?, left?, right? | Centered `maxWidth: 560` header on the screen background, 64 pt tall, matching the tab headers. Supports optional back button (`showBack`) and tappable title. |
| Card | children, tone (`surface` \| `structure`), style? | `radius.card`, 16 pt padding, 1 px `border`, flat. |
| ListRow | title, subtitle?, left?, right?, onPress?, accessibilityLabel? | Min height 56 grouped list row with optional press feedback and web pointer cursor. |
| Avatar | userId?, name, size (`28`, `36`, `44`, `56`), emoji? | Circle with user initials hashed to one of 8 palette colours (`colors.avatarPalette`). Room emoji is no longer passed in, so room avatars show initials. |
| Money | paise, tone (`neutral`, `positive`, `negative`, `muted`), direction? (`owe`, `getBack`, `settled`), prefix?, size? | Tabular INR amount with directional Lucide arrow (`ArrowDownLeft` / `ArrowUpRight` / `CheckCircle2`). Money state colours are always paired with words and arrows. |
| Chip | label, selected, onPress, icon?, disabled? | Outlined chip. Unselected: `surface` fill. Selected: `primary` fill with `onPrimary` text. |
| ActivityRow | message, roomName, amount?, last, onSheet?, onPress | History row on Home and Activity: round icon chip by kind, sentence, room and time, amount on the right (struck through when the bill is deleted or the payment rejected or cancelled). `onSheet` styles it for the white sheet. |
| SegmentedControl | options, value, onChange | Tablist track (used for Equal / Exact / Percent / Items and Spending date ranges). |
| TextField | label, value, onChangeText, helper?, error?, valid?, ...TextInputProps | Label above input box (`minHeight: 48`, radius 10 = `radius.input`), `primary` border + web focus ring on focus, `danger` border and live error text on error. |
| BottomSheet | open, onClose, title, children, scrollable? | Centred (`maxWidth: 560`) bottom sheet with handle, close `IconButton`, `shadows.sheet`, backdrop dismiss, and optional `ScrollView`. |
| EmptyState | icon?, title, body, actionLabel?, onAction? | Centred empty card with icon, heading, body text, and single action button. |
| Skeleton | width?, height?, borderRadius? | `surfaceAlt` loading placeholder block. |
| HeroAmount | paise | Very large amount with dimmed paise. Home, Rooms and Balances totals. |
| AmountDisplay | expression, label, onPress? | The amount being typed, with the working shown above the result. |
| AmountPad | onChange, disabled? | Number pad with + − × ÷ (× and ÷ first). Long press delete clears. A real keyboard also works on web. Logic in `lib/calc.ts`, which returns whole paise. |
| Toast | text, actionLabel?, onAction? | Compact status pill above the bottom edge. |
| LoadError (`components/LoadError.tsx`) | message, onRetry | The one "didn't load" box: red message and `Try again`, on every screen. |

Domain components in `/components/` (`BillCard`, `PaymentCard`, `CreateRoomSheet`, `InviteSheet`, `RoomInfoSheet`, `PaymentCheckSheet`, `UpdateBanner`, `TabBar`) build on these primitives.

## Navigation and routes

The signed-in home has four tabs: **Home**, **Rooms**, **Activity**, and **Profile**, shown in one floating pill bar (`components/TabBar.tsx`) on every platform. Tap a tab, or drag sideways on the bar: the white pill follows the finger and opens the tab where it is let go. Tab screens add `useTabBarSpace()` of bottom padding so nothing hides behind it. Spending and Settings are routable but hidden from the bar; Profile shows Settings. Expo Router strips the `(tabs)` group segment from URLs, so `/rooms`, `/home`, `/activity`, `/profile`, `/spending` and `/settings` work directly alongside the stack screens below. All screens and bottom sheets center within `maxWidth: 560` on desktop web.

| Route (file) | Screen | Opened from | Back goes to |
| --- | --- | --- | --- |
| `/` (`app/index.tsx`) | Sign in | App start when signed out | Closes the app |
| `/onboarding` (`app/onboarding.tsx`) | Your name and UPI ID | After first sign in, or if profile has no UPI ID | Sign out action |
| `/rooms` (`app/(tabs)/rooms.tsx`) | Your rooms (Rooms tab) | After sign in and onboarding | Closes the app |
| `/home` (`app/(tabs)/home/`) | Home | Bottom tab bar | — |
| `/activity` (`app/(tabs)/activity/`) | Activity | Bottom tab bar | — |
| `/profile` (`app/(tabs)/profile/`) | Profile (shows Settings) | Bottom tab bar | — |
| `/spending` (`app/(tabs)/spending.tsx`) | My spending, hidden from the tab bar | Profile, "My spending" | Profile |
| `/settings` (`app/(tabs)/settings.tsx`) | Settings, hidden from the tab bar | Profile, "Open settings" | Profile |
| `/join?code=AB12CD` (`app/join.tsx`) | Join a room | "Join with code" on Rooms, invite link, or deep link | Rooms |
| `/room/[id]` (`app/room/[id].tsx`) | Room chat | Tapping a room card, after creating or joining | Rooms |
| `/balances/[roomId]` (`app/balances/[roomId].tsx`) | Balances and settle up | Balance strip in Room chat | Room chat |
| `/bill/new?roomId=` (`app/bill/new.tsx`) | Add or edit bill | "Add bill" in Room chat, or "Edit" in Bill details | Room chat / Bill details |
| `/bill/[id]` (`app/bill/[id].tsx`) | Bill details | Tapping a `BillCard` | Room chat |
| `/pay?roomId=&to=&amount=` (`app/pay.tsx`) | Pay someone | "Pay" in Balances | Where it was opened from |
| `/bills` (`app/bills.tsx`) | Search bills | Activity, or Room info sheet | Where it was opened from |
| `/recurring/[roomId]` (`app/recurring/[roomId].tsx`) | Monthly bills | Room info sheet, "Monthly bills" | Room chat |

**Room info** (`RoomInfoSheet`) opens as a bottom sheet over Room chat when tapping the room header title (members, invite link, rename, monthly bills, export, leave, archive).

### Route guards (in `app/_layout.tsx`)

1. Wrap everything in `ClerkProvider` (with the secure-store token cache on Android, the default on web), then a `SupabaseProvider` that makes one client with the Clerk token.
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

- **Shows:** a solid colour block with "Hisaab" and "Split bills with friends. Pay back with UPI.", then a card with "Continue with Google" (primary) and Email 6-digit code sign-in ("Email", "Send code", 6-digit verification code, "Resend code" after 30 s, and "Change email").
- **Does:** Google uses Clerk's `useSSO()` (`oauth_google`); email uses Clerk's `signIn.emailCode` / `signUp.verifications` passwordless OTP flow.

### Home (`/home`)

- **Top to bottom:** greeting and avatar, your overall total (`HeroAmount`) with "You owe" / "You get back" / "All settled", a "Settle up in <room>" button, an "Owed to you" card with avatars, a sideways row of room tiles in their colours, and a white "Lately" sheet of recent activity.

### Your rooms (`/rooms`)

- **Header:** title, `Join` (secondary) and `New` (primary).
- **Total:** overall total across active rooms (`HeroAmount` with words).
- **List:** one solid colour card per active room, ordered by `last_message_at`, with name, member count and your balance in words and figures. Collapsible `Archived` rooms at the bottom.
- **Pay bar:** when you owe money, a floating "You owe ₹X in <room> · Pay" bar sits above the tab bar.

### Room chat (`/room/[id]`)

- **Header & balance card:** `ScreenHeader` (back, tappable title opening `RoomInfoSheet`, `UserPlus` invite) and a card in the room’s colour with your balance and a `Balances` pill. A pending payment to you shows below it with `Review`.
- **Feed & composer:** inverted `FlatList` with day separators, chat bubbles, `BillCard`s (solid category colour, title, large total, payer, and your share on a dark pill), `PaymentCard`s (`Got it`, `Not received`, `Cancel payment`), loading `Skeleton`, `EmptyState` (`Add bill`), and a composer (round `Add bill`, `Message` input, round send button).

### Add bill and Edit bill (`/bill/new`, `/bill/[id]`)

- **Form order:** large `Amount` first, typed on `AmountPad` docked above the Save button (it closes when Title or Note is focused; tap the amount to reopen; hidden for item splits). Then `Title`, one card with four rows (`Paid by`, `Category`, `Date`, `Split`), each opening a `BottomSheet`, plus optional `Scan receipt` and `Note`.
- **Sticky footer:** the Save button dynamically displays what is missing (`Enter an amount to save`, `Add a title to save`, split difference) until valid, then reads `Save bill` or `Save changes`. Edit mode keeps former members who appear on the bill so title/category/date/note edits preserve their shares.
- **Bill details (`/bill/[id]`):** a card in the category colour with title and large total, a details card, per-person `Shares` (and `Items` / receipt image), plus `Edit` and `Delete` (`dangerSolid` confirm dialog) for the creator.

### Balances (`/balances/[roomId]`)

- **Top:** your room balance (`HeroAmount` with words) and `Pay` / `Got cash` buttons (a chooser sheet when several people match).
- **Pending:** `Waiting for you` and `Waiting for others` cards (`PaymentCard`).
- **People:** a three-across grid of round avatars with name, amount and words; a clock badge marks a pending payment. Tapping one opens a sheet with `Paid · Share · Sent · Received`, pending notes and `Pay` / `Got cash`.
- **Who pays whom:** the settle-up suggestions on a white sheet.

### Pay (`/pay`)

- **Top-to-bottom:** large amount (`Change amount` opens `AmountPad`; `Round to ₹X` when there are paise), one payee card (avatar, name, copyable UPI ID, bank account name only when it differs), primary `Open UPI app` (hidden on desktop web; iPhone Safari help only on iPhone web), Android shortcuts (`GPay`, `PhonePe`, `Paytm`, `BHIM`), QR code with `Copy UPI ID` and Android `Save QR to gallery`, and `I've paid` (`PaymentCheckSheet`). Empty/error states handle unknown payees or missing UPI IDs without defaulting a missing amount to ₹1.
- **After recording:** a full green screen reads "Recorded", with the amount, "Waiting for <name> to confirm they got it." and `Back to room`. Never say "Sent": Hisaab can’t see the UPI app’s result. Back goes to the room, not to Pay.

### Settings (`/settings`)

- **Settings (opened from Profile):** profile card (`Avatar`, `Your name`, `UPI ID`, `Name on your bank account`, `Save changes`), grouped list cards for Auto reminders (`Switch` + `3 days` / `7 days` chips), Android notification status, App link & About, and `Sign out` / `Delete my account` (confirming `DELETE` with settled-up checks).

### My spending (`/spending`) & Monthly bills (`/recurring/[roomId]`)

- **Spending (opened from Profile):** a `SegmentedControl` switches between **Charts** and **Budgets**.
  - Charts: range `1M`, `3M`, `6M`, `1Y`, `All`, room `Chip` filter, total with average a month and top category, a bar for every month (scrolls sideways when long), category bars, and per-room CSV/PDF export.
  - Budgets: one monthly limit per category, the same every month, compared with your share of room bills. Arrows move between months. The bar is green, amber from 80% and red from 100%. Home shows one line when a budget this month is amber or red.
- **Monthly bills:** active/paused recurring bills with clear pause explanations (`error`, `member_left`, `room_archived`), switch toggle, `Edit` and `Delete` for the creator, delete confirm dialog, and one form for adding and editing. Dates read "5 Jan 2027".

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

## Loading, empty, error and offline states

| State | What the user sees | Rule |
| --- | --- | --- |
| First load of a list | 3 to 6 Skeleton rows shaped like the real rows | Show skeletons only if loading takes over 150 ms, so fast loads don't flicker. |
| Refresh | Pull-to-refresh spinner at the top | Every list screen supports pull-to-refresh. |
| Saving (bill, payment, profile) | The button shows its spinner and stays pressed; the rest of the form stays visible | Never cover the whole screen with a spinner. Block a second tap. |
| Empty | EmptyState with one action | Each empty state says what the screen is for and the first step (see each screen). |
| Load failed | `LoadError` box with the plain reason and "Try again". If the profile itself can't load, a full "Couldn't load this" screen | Keep any data already shown; don't blank the screen. |
| Save failed | The form stays filled; an `ErrorNote` (soft box, alert icon, red text) next to the button that failed, with the plain reason from the error table | Never lose what the user typed. Field mistakes show under the field (`TextField`). |
| Crash | `CrashScreen`: "Something went wrong" with "Try again" and, on a single screen, "Go to Rooms" | Never show technical error text to people. |
| Unknown link | "This page isn't here" with "Go to Rooms" (`app/+not-found.tsx`) | |
| Offline | Saved rooms, bills and balances stay readable. A new bill or payment is kept on the device, listed in a "Not sent yet" box, and sent when the internet returns. Editing, deleting and chat messages need internet. |
| Signed out by Clerk (token expired) | Redirect to Sign in, then back to the same screen | Handled in `_layout.tsx`. |
| Realtime dropped | Nothing visible; reconnect in the background, and refetch the latest 50 messages when it reconnects | Also refetch when the app comes back to the foreground. |
| App update available (Android) | Banner on Home "A new version (1.2.0) is ready" with "Download" and "Later" | Compare the newest GitHub release with the installed version, at most every six hours. |

## Copy and wording

### Rules for every piece of text

- Sentence case everywhere ("Add bill", not "Add Bill"). The app name is always "Hisaab".
- Buttons start with a verb and say what happens: "Save bill", "Pay ₹450", "Leave room". Never "OK", "Submit" or "Yes".
- Money words: "You owe" and "You get back". "Settled up" means less than ₹1 either way. Never "debt", "credit" or "due".
- Use people's names, never he or she. When a name won't fit, use "they".
- Errors say what happened and what to do next, without blaming: "That code didn't match. Check the SMS and try again.", not "Invalid OTP".
- No exclamation marks anywhere, even on success. Keep the tone calm.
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
- Monthly bills: "Dev set up a monthly bill: Wifi", "Dev stopped the monthly bill: Wifi"

### Push notification texts (Android)

| Event | Title | Body | Opens |
| --- | --- | --- | --- |
| New bill you're in | Goa trip | Asha added Villa · your share ₹333.33 | `/room/<id>` |
| Payment to you marked paid | Goa trip | Bilal says they paid you ₹333.33. Check and confirm. | `/room/<id>` |
| Your payment confirmed | Goa trip | Asha confirmed your ₹333.33 | `/balances/<id>` |
| Your payment not received | Goa trip | Asha says your ₹333.33 didn't arrive | `/pay?...` |
| New chat message | Goa trip | Bilal: See you at 6 | `/room/<id>` |
| Auto reminder | Goa trip | Friendly reminder from Asha: you owe ₹300 | `/pay?roomId=&to=&amount=` |

Chat message pushes are grouped per room (Android notification `tag` = room id) so a busy chat shows one notification, not twenty.

## Accessibility

- **Contrast:** use only the colour tokens; the app is dark only. Text on bright colours is `onBright` or the room ink.
- **Screen readers:** every IconButton has a label ("Open balances", "Send message"). Amounts are read as words by giving the Text an `accessibilityLabel` like "You owe 333 rupees 33 paise". BillCard and PaymentCard are one focusable item each with a full sentence label ("Bill, Villa, 1000 rupees, paid by Asha, your share 333 rupees 33 paise").
- **Text size:** all text scales with the phone setting up to 1.6x; layouts must wrap, not cut off. Test at the largest size.
- **Touch:** 48 dp minimum targets, 8 dp minimum gap between targets.
- **Not colour alone:** owe and get back always have words and an arrow; payment status always has a word and an icon.
- **Focus on web:** visible focus ring (set in `app/+html.tsx`) on every pressable element, and everything reachable with Tab.
- **Forms:** every field has a visible label; errors are announced (`accessibilityLiveRegion="polite"` on Android, `aria-live` on web).
- **Motion:** respect reduce motion as described under Motion.
- **Haptics:** only as an extra, never the only signal.

## Download site and iPhone web app

The download site is plain HTML, CSS and JavaScript in separate files (`/site/index.html`, `/site/join.html`, `/site/styles.css`, `/site/app.js`, `/site/latest.json`, `/site/img/`), deployed as its own Vercel project. It uses the Inter font, with colour tokens as CSS variables in `css/site.css`. It has not yet been restyled to match the app: it keeps the earlier teal palette and a dark mode.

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

The site reads it for the APK link. The version shown on the site, and the app's update banner, come from the newest GitHub release (see `11-releasing.md`).

### iPhone web app (Expo web build)

- Built with `npx expo export --platform web` and deployed as its own Vercel project (the one that also holds `/api`). Uses `output: "single"` in `app.json`'s `web` section so every route serves the app.
- Home Screen setup in `public/manifest.json`: `name` "Hisaab", `short_name` "Hisaab", `theme_color` "#0D0D10", `background_color` "#0D0D10", `display` "standalone", and a 512 px icon. Add `<meta name="apple-mobile-web-app-capable" content="yes">`, an `apple-touch-icon` (180 px) and the status bar style in `app/+html.tsx`.
- Layout is the same as the Android app, centred at 560 px wide on large screens, and respects the iPhone notch with `react-native-safe-area-context`.
- Differences from Android: no push notifications, no app-switch buttons on Pay, QR is saved by press and hold, and files from Export download instead of opening the share sheet.
