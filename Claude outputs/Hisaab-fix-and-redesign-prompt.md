# Hisaab: finish the fixes, then redesign the UI and UX

You are working in `D:\Hisaab` (Expo SDK 58, Expo Router, react-native-web, Clerk, Supabase, Vercel, Razorpay). `origin/master` was at `66dff26` when this was written.

## Ground rules

1. Read `Docs/01-start-here.md`, `03-design-ux.md`, `05-database-schema.md`, `06-api.md`, `07-money-rules.md`, `08-security-privacy.md` before editing.
2. Work on a new branch `redesign`. Commit after each phase. Do not push or deploy unless I say so.
3. **Stop at the end of every phase.** Tell me what changed, what you checked and how I can test it on the live server, then wait for my approval.
4. Money stays in integer paise. Do not change the split or settle-up maths.
5. Never edit migrations `001`–`006`. Put database changes in `supabase/migrations/007_*.sql`, and tell me to apply it (and `006_fixes.sql`, if it is not applied yet) to Supabase. Pushing to GitHub may not do that.
6. No secrets in client code. Only `EXPO_PUBLIC_*` variables there.
7. Line numbers may have moved. Find code by function and component name.
8. After each phase run `npx tsc --noEmit` and `npx expo lint`, and paste the real results. Never say something works if you did not run it.

---

## Phase 1: database and payment bugs

### 1.1 Rooms can get permanently stuck
A former member can end up with a balance nobody can settle, so the room can never be archived.

- `update_expense`: for every person on the bill who is no longer a member, `(amount if they paid, else 0) - their share` must be the same before and after. Otherwise raise `member_left_bill`. Title, category, date and note edits must still work.
- `delete_expense`: refuse with `member_left_bill` if any non-member's `paid - share` on that bill is not zero.
- `leave_room`, the remove-member function and account deletion: refuse with `pending_payment` while the person has a pending payment, sent or received.
- `confirm_payment`: accepting requires both people to still be members.
- Rooms that are already stuck: let `record_payment` and `record_cash_received` work with a former member, only when the payment moves that member's balance towards zero and not past it.
- Add friendly text for new error codes in `lib/errors.ts`.

Test each case with SQL: create the situation, call the function, check `room_balances`.

### 1.2 Razorpay cancel errors are ignored
In `api/pro/subscribe.ts` and `api/account/delete.ts`, if cancelling a subscription fails, fetch it from Razorpay. Continue only if its status is `cancelled`, `completed` or `expired`. Otherwise return an error so the user can retry. Never mark it `cancelled` in our database unless Razorpay confirms it. In `api/razorpay/webhook.ts`, do not let a late `authenticated` event downgrade an `active` subscription.

### 1.3 Smaller server issues
- A failed recurring bill pauses silently. Post a system message in the room, and show "Paused because the bill couldn't be added. Turn it on to try again." instead of "Paused (error)".
- The 3-room free limit and the daily receipt-scan limit can be beaten by parallel requests. Use a per-user advisory lock, or count and insert atomically.

### 1.4 Stale data
- Invalidate `['expenses', roomId]` after creating a bill, `['balances']` after leaving or removing a member, and `['my_plan']` after creating, joining, leaving or archiving a room.
- On a realtime system message in `lib/realtime.ts`, also invalidate `['people', roomId]` and `['room', roomId]`.
- `proFeatureFromError` must not default to `'rooms'` for an unknown feature.

### 1.5 Payment screen gaps (see `Docs/07-money-rules.md`)
Add "Round to ₹X", "Save QR to gallery" (Android) and a message if no UPI app opens within 2 seconds. Hide "Open UPI app" on desktop web. Show iPhone help text only on iPhone. Use the UPI note format `<room name> - Hisaab`. Never default a missing amount to ₹1.

---

## Phase 2: design system

`Docs/03-design-ux.md` already asks for Inter, Lucide icons, initials avatars and shared components. Build these first.

### 2.1 Colour: 60-30-10
- **60%** `bg`: screen background.
- **30%** `structure`: header, balance hero, tab bar, avatar fills, selected chips. Cards stay `surface` with a 1px `border`.
- **10%** `primary`: main button, links, active tab, focus ring. Nothing else.
- `positive` and `negative` are only for money state, always with words and an arrow.

Add the tokens `structure` and `onDanger` to `styles/theme.ts`. Use **Palette A** (below) unless I tell you otherwise.

| token | light | dark |
|---|---|---|
| bg | #F7F7FB | #101017 |
| structure | #E8E7F6 | #232236 |
| surface | #FFFFFF | #1A1A25 |
| surfaceAlt | #F1F0F9 | #2A2940 |
| border | #DEDDEC | #34334A |
| primary | #4F46E5 | #A5A0FF |
| primaryPressed | #4338CA | #8F89F5 |
| onPrimary | #FFFFFF | #17153B |
| text | #17162B | #F1F0F8 |
| textMuted | #55546B | #ABAAC0 |
| textFaint | #66657A | #9291A8 |
| positive | #0D7250 | #4ADE9A |
| negative | #B93E0A | #FB923C |
| warning | #9A4A06 | #FBBF24 |
| danger | #B91C1C | #F87171 |
| onDanger | #FFFFFF | #2A0A0A |
| info | #1D4ED8 | #93B4FF |
| bubbleMine | #E4E2FB | #2C2A55 |
| bubbleOther | #FFFFFF | #1A1A25 |
| overlay | rgba(0,0,0,0.4) | rgba(0,0,0,0.6) |

Remove every hard-coded colour in `app/`, `components/` and `styles/`, including `#FFFFFF` on danger buttons and the category colours in `spending.tsx`. Update `theme-color` and `background_color` in `public/index.html`, `manifest.json` and `app.json`. Update the token table in `Docs/03`.

### 2.2 Type, icons, components
- Load Inter 400/500/600/700. Use tabular figures for amounts, including chart labels.
- Add `lucide-react-native` with `npx expo install`. 24dp, stroke 2.
- Build in `components/ui/`: `Button`, `IconButton`, `ScreenHeader` (back arrow icon), `Card`, `ListRow`, `Avatar`, `Money`, `Chip`, `SegmentedControl`, `TextField`, `BottomSheet`, `EmptyState`, `Skeleton`, `Toast`.
- Spacing 4/8/12/16/20/24/32. Radius 8 inputs, 12 cards and buttons. Touch targets at least 48dp. No gradients, no glass, shadows only on sheets and floating buttons.

---

## Phase 3: screens and UX

Redesign one group at a time and stop after each: (a) navigation and rooms, (b) room chat, (c) add and edit bill, (d) balances and pay, (e) the rest.

- **Navigation:** bottom tab bar with Rooms, Spending, Settings. Replace the text links in the header. Keep existing URLs and deep links working.
- **Rooms:** hero with the overall total you owe or get back. Each row has an emoji avatar, a room name that gets the width it needs, member count, and the balance underneath or right-aligned without truncating the name to a few letters. "Create room" is primary, "Join with code" secondary.
- **Room chat:** slim header with balance and a Balances button. Bill cards show category icon, amount, payer and your share. A clear "Add bill" action near the thumb. Date separators stay.
- **Add bill:** amount first and large, with ₹ right beside the number. Then title, then one compact row each for paid by, category, date and split, each opening a sheet. A sticky Save button that says what is missing.
- **Balances:** your total on top, then "Pay" and "Got cash" actions. Do not list the same people twice: merge "Settle up" and "Everyone", with details on tap. Long names and large amounts must wrap without pushing buttons off screen.
- **Pay:** amount, one payee block (name and UPI ID once, not three times), primary "Open UPI app", then QR and copy.
- **Settings and Pro:** grouped list rows. Pro screen lists the features and price.
- **Every screen:** loading skeleton, empty state with one action, error state with retry.
- **Desktop web:** keep content centred, max width 560px, and check the tab bar and sheets there.

---

## Phase 4: verification

- Screenshots of every screen at 390px and 1280px, light and dark, as Free and as Pro, with a 40-character name and amounts like ₹9,99,999.99. Nothing may overflow or truncate money.
- Contrast: at least 4.5:1 for text.
- Keyboard focus is visible on web. Icon-only buttons have accessibility labels.
- `tsc` passes and `expo lint` has no errors (fix the existing quote and effect errors).
- On a real Android phone and an installed iPhone web app, I will test: add bill, UPI pay, confirm, sign out (no more notifications), and scrolling old chat messages.
- Update `Docs/03`, `05`, `06` to match what was built.

---

## Other palettes (swap into 2.1 only if I ask)

Order: bg, structure, surface, surfaceAlt, border, primary, primaryPressed, onPrimary, text, textMuted, textFaint, positive, negative, warning, danger, onDanger, info, bubbleMine.

**B, Teal and ink**
- Light: #F4F7F5 #DDEBE5 #FFFFFF #EDF3F0 #D6E2DD #0B6E5A #09594A #FFFFFF #10211D #4C5F59 #566862 #12703F #B93E0A #9A4A06 #B91C1C #FFFFFF #1D4ED8 #D3EDE3
- Dark: #0E1412 #1A2C27 #151E1B #22302C #2E3F3A #4FD1B2 #3FB89C #05201A #EEF5F2 #A3B5AF #8A9D97 #6EE08A #FB923C #FBBF24 #F87171 #2A0A0A #93B4FF #173A31

**C, Plum**
- Light: #FAF7F6 #F1E6EC #FFFFFF #F5EFF2 #E6DAE0 #8A2D6B #732558 #FFFFFF #24141E #63515C #75636E #157352 #B4430C #92480A #B91C1C #FFFFFF #1D4ED8 #F4DFEB
- Dark: #141013 #2C1F28 #1F181D #33252F #43323D #F09BD0 #DE85BC #3A0B2A #F6EFF3 #BBA9B4 #9F8D98 #4ADE9A #FB923C #FBBF24 #F87171 #2A0A0A #93B4FF #3D2233
