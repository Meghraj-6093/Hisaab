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
7. **One loud thing per screen.** Restrained neobrutalism: ink outlines and flat fills, with the lilac fill kept for the balance card and toasts. Green and red mean money and nothing else. Motion only where it explains a change.

## Visual system

All values live in `styles/theme/` (`colors.ts`, `typography.ts`, `spacing.ts`, `elevation.ts`) and are read through `useTheme()` in `styles/theme/index.ts`. The app is light only: it does not follow the phone’s dark setting. No screen or component writes a colour, size or font value directly. The background is cool grey paper, cards are white, outlines are ink and aubergine is the action colour (roughly 60 / 30 / 10). Lilac (`highlight`) is for the balance card and toasts, one balance card per screen. Money colours are used for money only.

### Colour tokens

The main pairs pass WCAG AA (4.5:1 for body text, 3:1 for large text and icons). Four do not reach 4.5:1, so avoid them for small text: `textFaint` on `highlight` (3.9:1) and on `bubbleMine` (4.46:1), and the `travel` category colour on `structure` (4.46:1). The `travel`, `food`, `shopping` and `fun` category colours are also below 4.5:1 on `highlight`.

| Token | Value | Used for |
| --- | --- | --- |
| bg | #F4F4F8 | Screen background |
| structure | #E8E7F0 | Headers, balance strip, date and system labels |
| highlight | #D8CCFF | Balance cards, toasts |
| surface | #FFFFFF | Cards, sheets, input fields |
| surfaceAlt | #E8E7F0 | Pressed rows, skeletons, disabled controls |
| border | #17131F | Outlines and shadows |
| primary | #3D1A78 | Main buttons, links, active tab, focus ring |
| primaryPressed | #2B1058 | Pressed state of primary |
| onPrimary | #FFFFFF | Text and icons on primary |
| text | #17131F | Main text |
| textMuted | #56536A | Secondary text, timestamps |
| textFaint | #65627A | Placeholders, disabled button outlines |
| positive | #0A5C36 | "You get back", confirmed payments |
| negative | #A3161F | "You owe" (with arrow) |
| warning | #8A3B00 | Pending payment, Pro ending soon |
| danger | #A3161F | Delete, leave, real errors |
| dangerPressed | #7F1018 | Pressed state of danger |
| onDanger | #FFFFFF | Text and icons on filled danger buttons |
| info | #3D1A78 | Info banners |
| bubbleMine | #E4DCFF | Your chat messages, update banner |
| bubbleOther | #FFFFFF | Other people's chat messages |
| overlay | rgba(23,19,31,0.5) | Behind sheets and dialogs |
| qrBg | #FFFFFF | Behind QR codes |

Category colours (`colors.categories`) and the 8-colour avatar palette (`colors.avatarPalette`) are also defined in `colors.ts`.

Never show money state by colour alone: "You owe" and "You get back" are always written out, and the arrow icon (up for owe, down for get back) goes with the colour.

### Type

Font: the system font on iOS (San Francisco), and Inter on Android and web (`@expo-google-fonts/inter`: 400, 500, 600, 700). Numbers use tabular figures (`tabularNums`) so amounts line up. Text follows the phone's Dynamic Type setting by default, so no screen sets a fixed text size.

| Style | Size / line height | Weight | Used for |
| --- | --- | --- | --- |
| largeTitle | 34 / 41 | 700 | Native large screen titles |
| display | 34 / 41 | 700 | The big balance figure |
| title | 22 / 28 | 700 | Screen titles |
| heading | 17 / 22 | 600 | Section headings, card titles |
| body | 17 / 22 | 400 | Normal text, chat text |
| bodyStrong | 17 / 22 | 600 | Amounts in lists, names, button labels |
| label | 15 / 20 | 500 | Input labels, chips, secondary buttons |
| caption | 13 / 18 | 400 | Timestamps, helper text |
| micro | 11 / 13 | 600 | Badges ("PRO", unread count), all caps |

### Spacing, size and shape

- **Spacing scale (pt, 8 pt grid):** `xs` 4, `sm` 8, `md` 16, `xl` 24, `xxxl` 32, `xxxxl` 40. `lg` and `xxl` alias `md` and `xl` for readability. Screen side padding is `md` (16). Space between cards is `sm` (8) to `md` (16). Space between sections is `xl` (24).
- **Radius:** `input` 10, `button` 10, `card` 14, `bubble` 14 (`bubbleTail` 2 on the corner nearest the sender), `sheet` 20 for bottom sheets’ top corners, `full` for avatars and labels.
- **Outlines:** 2 px (`stroke`) in `border` on cards, controls, avatars and dividers.
- **Touch targets:** at least 48 by 48 dp, even when the icon is 24. Chips (38 tall, with extra hit slop) and segments (40 tall) are the smaller exceptions. Primary buttons are 50 pt tall.
- **Elevation:** hard ink shadows with no blur (`boxShadow`, from `shadows` in `elevation.ts`: `card` 4 px, `floating` 5 px, `sheet` 5 px upward), only on the balance card, the primary and filled danger buttons, toasts and bottom sheets. A pressed primary button moves into its shadow. Everything else is an outline.
- **Widths on web:** content is centred with a max width of 560 px, so the web app and a desktop browser look the same.

### Icons

Use `lucide-react-native` at 24 pt, stroke 2, for in-app icons. On iOS and Android the bottom tabs use the platform's own icons (SF Symbols on iOS, Material on Android) because native tabs require them. The web tab bar uses Lucide, so it matches the in-app family.

Fixed icon for each idea: Wallet (balances), Receipt (bill), Send (pay), CheckCircle2 (confirmed), Clock (pending), XCircle (rejected), Users (members), UserPlus (invite), MessageCircle (chat), Repeat (monthly bill), ScanLine (scan receipt), BarChart3 (spending), Crown (Pro), Settings, Copy, QrCode, LogOut (leave), Archive, Trash2.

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
| Button | label, onPress, variant (`primary`, `secondary`, `ghost`, `danger`, `dangerSolid`), icon?, loading?, disabled?, helperText?, fullWidth? | Min height 50, label in `bodyStrong`. All but ghost have a 2 px outline; only primary and DangerSolid have a shadow. Primary: `primary` fill. Secondary: `surface` fill. Danger: `danger` text on `surface`. |
| IconButton | icon, label, onPress, badge?, disabled? | Min 48 by 48 touch area, 24 dp Lucide icon, required `accessibilityLabel`. |
| ScreenHeader | title, subtitle?, showBack?, onBack?, backLabel?, onTitlePress?, left?, right? | Centered `maxWidth: 560` header on a `structure` surface, 64 pt tall, matching the tab headers. Supports optional back button (`showBack`) and tappable title. |
| Card | children, tone (`surface` \| `structure`), style? | `radius.card`, 16 pt padding, 2 px `border`. `tone="structure"` is the balance card: `highlight` fill and `shadows.card`. |
| ListRow | title, subtitle?, left?, right?, onPress?, accessibilityLabel? | Min height 56 grouped list row with optional press feedback and web pointer cursor. |
| Avatar | userId?, name, size (`28`, `36`, `44`, `56`), emoji? | Circle with user initials hashed to one of 8 palette colours (`colors.avatarPalette`). Room emoji is no longer passed in, so room avatars show initials. |
| Money | paise, tone (`neutral`, `positive`, `negative`, `muted`), direction? (`owe`, `getBack`, `settled`), prefix?, size? | Tabular INR amount with directional Lucide arrow (`ArrowDownLeft` / `ArrowUpRight` / `CheckCircle2`). Money state colours are always paired with words and arrows. |
| Chip | label, selected, onPress, icon?, disabled? | Outlined chip. Unselected: `surface` fill. Selected: `primary` fill with `onPrimary` text. |
| ActivityRow | message, roomName, amount?, first, last, onPress | History row on Home and Activity. Rows join into one outlined list: icon by kind, sentence, room and time, and the amount on the right (struck through when the bill is deleted or the payment rejected or cancelled). |
| SegmentedControl | options, value, onChange | Tablist track with optional `locked` Crown indicator (used for Equal / Exact / Percent / Items and Spending date ranges). |
| TextField | label, value, onChangeText, helper?, error?, valid?, ...TextInputProps | Label above input box (`minHeight: 48`, radius 10 = `radius.input`), `primary` border + web focus ring on focus, `danger` border and live error text on error. |
| BottomSheet | open, onClose, title, children, scrollable? | Centred (`maxWidth: 560`) bottom sheet with handle, close `IconButton`, `shadows.sheet`, backdrop dismiss, and optional `ScrollView`. |
| EmptyState | icon?, title, body, actionLabel?, onAction? | Centred empty card with icon, heading, body text, and single action button. |
| Skeleton | width?, height?, borderRadius? | `surfaceAlt` loading placeholder block. |
| Toast | text, actionLabel?, onAction? | Compact status pill above the bottom edge. |

Domain components in `/components/` (`BillCard`, `PaymentCard`, `CreateRoomSheet`, `InviteSheet`, `RoomInfoSheet`, `PaymentCheckSheet`, `ProUpsellSheet`, `UpdateBanner`) build on these primitives.

## Navigation and routes

The signed-in home uses a bottom tab bar (`app/(tabs)/_layout.tsx`) with four tabs: **Home**, **Rooms**, **Activity**, and **Profile**. On iOS and Android these are native tabs (Liquid Glass on iOS 26 and later). On web they are a custom bar with the same four tabs. Spending and Settings are routable but hidden from the bar; Profile links to Settings. Expo Router strips the `(tabs)` group segment from URLs, so `/rooms`, `/home`, `/activity`, `/profile`, `/spending` and `/settings` work directly alongside the stack screens below. All screens and bottom sheets center within `maxWidth: 560` on desktop web.

| Route (file) | Screen | Opened from | Back goes to |
| --- | --- | --- | --- |
| `/` (`app/index.tsx`) | Sign in | App start when signed out | Closes the app |
| `/onboarding` (`app/onboarding.tsx`) | Your name and UPI ID | After first sign in, or if profile has no UPI ID | Sign out action |
| `/rooms` (`app/(tabs)/rooms.tsx`) | Your rooms (Rooms tab) | After sign in and onboarding | Closes the app |
| `/home` (`app/(tabs)/home/`) | Home (placeholder) | Bottom tab bar | — |
| `/activity` (`app/(tabs)/activity/`) | Activity (placeholder) | Bottom tab bar | — |
| `/profile` (`app/(tabs)/profile/`) | Profile (placeholder, links to Settings) | Bottom tab bar | — |
| `/spending` (`app/(tabs)/spending.tsx`) | My spending (Pro), hidden from the tab bar | Direct link | — |
| `/settings` (`app/(tabs)/settings.tsx`) | Settings, hidden from the tab bar | Profile, "Open settings" | Profile |
| `/join?code=AB12CD` (`app/join.tsx`) | Join a room | "Join with code" on Rooms, invite link, or deep link | Rooms |
| `/room/[id]` (`app/room/[id].tsx`) | Room chat | Tapping a room card, after creating or joining | Rooms |
| `/balances/[roomId]` (`app/balances/[roomId].tsx`) | Balances and settle up | Balance strip in Room chat | Room chat |
| `/bill/new?roomId=` (`app/bill/new.tsx`) | Add or edit bill | "Add bill" in Room chat, or "Edit" in Bill details | Room chat / Bill details |
| `/bill/[id]` (`app/bill/[id].tsx`) | Bill details | Tapping a `BillCard` | Room chat |
| `/pay?roomId=&to=&amount=` (`app/pay.tsx`) | Pay someone | "Pay" in Balances | Where it was opened from |
| `/recurring/[roomId]` (`app/recurring/[roomId].tsx`) | Monthly bills (Pro) | Room info sheet, "Monthly bills" | Room chat |
| `/pro` (`app/pro.tsx`) | Hisaab Pro | Crown button on Rooms, Pro upsell sheets, or Settings | Where it was opened from |

**Room info** (`RoomInfoSheet`) opens as a bottom sheet over Room chat when tapping the room header title (members, invite link, rename, monthly bills, export, leave, archive).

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

- **Shows:** a `structure` brand card ("Hisaab" and "Split bills with friends. Pay back with UPI."), then a main card with "Continue with Google" (primary) and Email 6-digit code sign-in ("Email", "Send code", 6-digit verification code, "Resend code" after 30 s, and "Change email").
- **Does:** Google uses Clerk's `useSSO()` (`oauth_google`); email uses Clerk's `signIn.emailCode` / `signUp.verifications` passwordless OTP flow.

### Your rooms (`/rooms`)

- **Header:** `ScreenHeader` (`Rooms`) with a `Crown` icon button opening `/pro`.
- **Balance hero (`structure` card):** overall total across active rooms (`You get back` / `You owe` / `All settled` with arrow and display `Money`), plus active free-room count (`X of 3 free active rooms`) and a `Get Pro` button for Free users.
- **List:** active room cards ordered by `last_message_at`, each showing an initials avatar, room name up to two lines with full width, member count + role, and a bottom balance strip (words + arrow + tabular `Money`). Collapsible `Archived` rooms appear at the bottom.
- **Bottom actions:** side-by-side `Create room` (primary) and `Join with code` (secondary) sticky above the bottom tab bar.

### Room chat (`/room/[id]`)

- **Header & balance strip:** slim `ScreenHeader` (back to `/rooms`, tappable title opening `RoomInfoSheet`, and `UserPlus` invite button) paired with a `structure` balance strip (`You get back` / `You owe` / `All settled` + `Balances` action).
- **Feed & composer:** inverted `FlatList` with day separators, chat bubbles, `BillCard`s (Lucide category icon, total, payer, and your share with arrow/words), `PaymentCard`s (`Got it`, `Not received`, `Cancel payment`), loading `Skeleton`, `EmptyState` (`Add bill`), and a thumb-reachable composer (`Add bill` primary button, `Message` input, and `SendHorizontal` icon button).

### Add bill and Edit bill (`/bill/new`, `/bill/[id]`)

- **Form order:** large centred `Amount` first with `₹` directly beside the digits, `Title` card, then one grouped card with four compact rows (`Paid by`, `Category`, `Date`, `Split`), each opening a `BottomSheet` (plus optional `Scan receipt` and `Note`).
- **Sticky footer:** the Save button dynamically displays what is missing (`Enter an amount to save`, `Add a title to save`, split difference) until valid, then reads `Save bill` or `Save changes`. Edit mode keeps former members who appear on the bill so title/category/date/note edits preserve their shares.
- **Bill details (`/bill/[id]`):** category badge, title, tabular `Money`, metadata list, per-person `Shares` (and `Items` breakdown / clickable receipt image), plus `Edit` and `Delete` (`dangerSolid` confirm dialog) for the creator.

### Balances (`/balances/[roomId]`)

- **Top hero (`structure` card):** your room balance (`Money` with arrow/words) and direct `Pay` / `Got cash` action buttons (opening a chooser sheet when multiple people match).
- **Pending:** `Waiting for you` and `Waiting for others` cards (`PaymentCard`).
- **Merged list (`People in this room`):** merges settle-up suggestions and everyone's room balance into a single list so each person appears once, with suggested transfers, pending notes, net balance (`Money`), and tap-to-expand breakdown (`Paid · Share · Sent · Received`) plus quick `Pay` / `Got cash` actions.

### Pay (`/pay`)

- **Top-to-bottom:** `structure` amount hero (`Change amount` + `Round to ₹X` when paise are non-zero), one payee card (avatar, display name, copyable UPI ID, bank account name only when it differs), primary `Open UPI app` (hidden on desktop web; iPhone Safari help shown only on iPhone web), Android quick-app shortcuts (`GPay`, `PhonePe`, `Paytm`, `BHIM`), QR code with `Copy UPI ID` and Android `Save QR to gallery`, and `I've paid` (`PaymentCheckSheet`). Empty/error states handle unknown payees or missing UPI IDs without defaulting a missing amount to ₹1.

### Settings (`/settings`) and Hisaab Pro (`/pro`)

- **Settings (opened from Profile):** profile card (`Avatar`, `Your name`, `UPI ID`, `Name on your bank account`, `Save changes`), grouped list cards for Plan & Auto reminders (`Switch` + `3 days` / `7 days` chips), Android notification status, App link & About, and `Sign out` / `Delete my account` (confirming `DELETE` with settled-up checks).
- **Pro (`/pro`):** `structure` hero card showing ₹10/month pricing, active status, Razorpay checkout / cancellation, and a grouped list card of Free vs Pro features.

### My spending (`/spending`, Pro) & Monthly bills (`/recurring/[roomId]`, Pro)

- **Spending (Pro, opened by link):** `SegmentedControl` range (`1 month`, `3 months`, `12 months`), horizontal room `Chip` filter, `react-native-svg` bar chart with `Inter` labels, category breakdown bars using `tabularNums`, and per-room CSV/PDF export buttons.
- **Monthly bills:** active/paused recurring bills with clear pause explanations (`error`, `pro_ended`, `member_left`, `room_archived`), switch toggle, stop confirm dialog, and creation form.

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

- **Contrast:** use only the colour tokens; the app is light only, and the pairs that fall short of WCAG AA are listed under Colour tokens.
- **Screen readers:** every IconButton has a label ("Open balances", "Send message"). Amounts are read as words by giving the Text an `accessibilityLabel` like "You owe 333 rupees 33 paise". BillCard and PaymentCard are one focusable item each with a full sentence label ("Bill, Villa, 1000 rupees, paid by Asha, your share 333 rupees 33 paise").
- **Text size:** all text scales with the phone setting up to 1.6x; layouts must wrap, not cut off. Test at the largest size.
- **Touch:** 48 dp minimum targets, 8 dp minimum gap between targets.
- **Not colour alone:** owe and get back always have words and an arrow; payment status always has a word and an icon.
- **Focus on web:** visible focus ring (3 px primary outline, 2 px offset, set in `app/+html.tsx`) on every pressable element, and everything reachable with Tab.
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

The app reads this once a day to show the update Banner, and the site reads it for the version line. Update it each time a new APK is released.

### iPhone web app (Expo web build)

- Built with `npx expo export --platform web` and deployed as its own Vercel project (the one that also holds `/api`). Uses `output: "single"` in `app.json`'s `web` section so every route serves the app.
- Home Screen setup in `public/manifest.json`: `name` "Hisaab", `short_name` "Hisaab", `theme_color` "#E8E7F0", `background_color` "#F4F4F8", `display` "standalone", and a 512 px icon. Add `<meta name="apple-mobile-web-app-capable" content="yes">`, an `apple-touch-icon` (180 px) and the status bar style in `app/+html.tsx`.
- Layout is the same as the Android app, centred at 560 px wide on large screens, and respects the iPhone notch with `react-native-safe-area-context`.
- Differences from Android: no push notifications, no app-switch buttons on Pay, QR is saved by press and hold, and files from Export download instead of opening the share sheet.
