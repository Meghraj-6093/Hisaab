# Hisaab: product requirements (PRD)

> **Update, 13 December 2026: there is no paid plan.** Every feature is free and there is no room limit. Parts of this document about Pro, ₹10 a month, the 3-room limit or Razorpay are out of date and kept for history. The database change is `supabase/migrations/009_all_free.sql`.

Dec 12, 2026 · @Meghraj Ravani

Hisaab is a bill-splitting app for Indian friend groups: each group is a room with live chat, every member sees their own share, and friends pay each other back through their UPI app. This document says what to build and how to know it works; the other Hisaab docs say how.

## Product summary

Hisaab replaces the "who owes whom" spreadsheet and the WhatsApp argument with one room per group, where bills, payments and messages share one timeline. It is built for Meghraj and his friends, installed outside the app stores, and runs from one Expo codebase as an Android app (APK) and an iPhone Home Screen web app.

### Problem

- Friend groups in India split rent, trips, food and outings constantly, and track it in chat messages, notes or Splitwise.
- Splitwise limits free use to a few expenses a day and keeps receipt scan and search behind Pro.
- Paying back is the slow part: people ask for each other's UPI ID, type amounts by hand, and later argue about whether a payment happened.
- Nobody but the person who received the money can say for sure that it arrived, and most apps never ask them.

### Goals

1. **Settle any group in under 2 minutes per person:** from opening the room to seeing "You're settled up".
2. **Exact money:** every bill's shares add up to the bill to the paisa, and every balance in a room adds up to zero.
3. **Pay back without typing:** the payer never types the friend's UPI ID; the amount is filled in wherever the UPI app allows it.
4. **No disputes:** a payment counts only after the receiver confirms it.
5. **Free for the basics:** splitting, chatting and paying back never need Pro.

### Non-goals

- Holding or moving money. Hisaab never touches the money between friends; UPI apps do.
- Being a public product. No Play Store or App Store listing, no marketing site beyond the download page.
- Multi-currency trips. Everything is in Indian rupees.
- Business expense management, invoices or GST.

### Product principles

- **The room is the product.** Everything that happens to a group's money appears in its chat as a card.
- **Show me my number.** Each screen leads with what *this* user owes or gets back, not the whole table.
- **The database is the referee.** Totals, limits and permissions are enforced in Supabase (constraints, RLS and RPCs), never only in the app.
- **Assume the UPI link may fail.** Every pay action has a QR code and a Copy UPI ID fallback next to it.

## Users and situations

Every user is a person in a friend group; there are no admins beyond a room's owner. Most users join because a friend sent them a room code on WhatsApp.

| Person | Device | What they want | What worries them |
| --- | --- | --- | --- |
| Room starter (Meghraj) | Android or iPhone | Create a room, add bills fast, get paid back without chasing | Friends not installing, typing errors in amounts |
| Flatmate | Android APK | Split rent, Wi-Fi and groceries every month | Forgetting who paid what last month |
| Trip friend | iPhone (Home Screen web app) | Join in under a minute, see one number, pay and be done | Installing yet another app, giving out bank details |
| Classmate | Either | Split a one-off outing or project cost | Being chased for small amounts |

### Situations to design for

1. **Weekend trip:** 4 to 8 people, 10 to 40 bills in 3 days, one person pays most of them, everyone settles at the end.
2. **Shared flat:** 2 to 5 people, monthly rent and bills, the same amounts every month, settled monthly.
3. **Dinner out:** one bill, sometimes split by items ("I only had the paneer"), settled the same night.
4. **Class or club fund:** 10 to 30 people, small equal amounts, many payments to one person.

### Limits that shape the design

- Up to **50 members** per room and **2,000 bills** per room must stay fast.
- Users have patchy mobile data; the app must survive the network dropping mid-action.
- Friends use GPay, PhonePe, Paytm and BHIM. GPay and PhonePe often refuse a prefilled payment link to a person, so fallbacks are mandatory.
- iPhone users run the web version in Safari from the Home Screen; it can't list UPI apps or receive Expo push notifications.

## Scope

The full product is built in five phases; nothing is limited by plan until Pro is switched on as the last step of phase 5.

### Features in scope

| ID | Feature | What it does | Phase | Plan |
| --- | --- | --- | --- | --- |
| F-01 | Sign in | Email and 6-digit code with Clerk; one screen for new and returning users | 1 | Free |
| F-02 | Profile | Display name, UPI ID and the name the UPI app shows, entered once | 1 | Free |
| F-03 | Rooms | Create a room with a name and emoji; list my rooms by latest activity | 1 | Free (3 active rooms) |
| F-04 | Invite and join | Share a 6-character room code and join link; join by code or link | 1 | Free |
| F-05 | Room chat | Live text messages, system messages, bill and payment cards | 1 | Free |
| F-06 | iPhone web app and download site | Expo web build added to the Home Screen; plain HTML site with the APK download and join page | 1 | Free |
| F-07 | Add, edit, delete bills | Payer, amount, title, category, date, note; split equally, by exact amounts or by percentage | 2 | Free |
| F-08 | Balances | My share per bill, my net per room and overall, everyone's net in a room | 2 | Free |
| F-09 | Settle-up plan | Fewest payments that settle the room, for example "You pay Riya ₹420" | 2 | Free |
| F-10 | Pay by UPI | UPI link button, QR code, Copy UPI ID; on Android, copy-and-open for GPay, PhonePe, Paytm, BHIM | 3 | Free |
| F-11 | Mark paid and confirm | Payer taps I've paid; receiver taps Got it or Not received | 3 | Free |
| F-12 | Cash | Payer records a cash payment, or receiver records cash received | 3 | Free |
| F-13 | WhatsApp reminder | Share sheet with a polite reminder and the amount | 4 | Free |
| F-14 | Item-wise split | Items with prices, tick who had each, tax or discount shared in proportion | 4 | Pro |
| F-15 | Push notifications | New bills, payments waiting for my confirmation, confirmations (Android APK) | 4 | Free |
| F-16 | Room settings | Rename, change emoji, new invite code, remove member, leave, archive | 4 | Free |
| F-17 | Delete my account | Removes my profile details once I'm settled everywhere | 4 | Free |
| F-18 | AI receipt scan | Photo of a bill becomes an item-wise split to review | 5 | Pro |
| F-19 | Monthly bills | Rent, Wi-Fi and similar added automatically on a set day | 5 | Pro |
| F-20 | Automatic reminders | Reminds people who owe me after a set number of days | 5 | Pro |
| F-21 | Spending charts and export | My spending by category and month; PDF and CSV export of a room | 5 | Pro |
| F-22 | Pro plan | ₹10 a month through Razorpay Subscriptions on the web; unlocks Pro features and unlimited rooms | 5 | — |

### Free and Pro

|  | Free | Pro, ₹10 a month |
| --- | --- | --- |
| Active rooms | Up to 3 | Unlimited |
| Bills and members | Unlimited | Unlimited |
| Room chat | Yes | Yes |
| Splits | Equal, exact amounts, percentage | Also item by item |
| Paying back | UPI button, QR, Copy UPI ID, cash | Same |
| Confirming | Mark paid, receiver confirms | Same |
| Receipts | Typed in by hand | AI receipt scan |
| Monthly bills | Added by hand | Added automatically |
| Reminders | One-tap WhatsApp reminder | Automatic reminders |
| Spending | Room balances | Charts, PDF and CSV export |

A room counts as active until its owner archives it. Archived rooms stay readable but take no new bills, messages or payments.

### Out of scope

- Play Store and App Store releases, in-app purchases, Apple Developer account builds.
- Moving money inside Hisaab, payment gateways for friend-to-friend payments, UPI collect requests (NPCI ended person-to-person collect on 1 October 2025).
- Checking the account name behind a UPI ID through a payment gateway.
- Phone-number login, contact syncing, finding friends by phone number.
- Multiple currencies, foreign exchange.
- Group video, voice notes, images in chat (receipt photos are attached to bills only).
- Web push on the iPhone Home Screen app (possible later).
- Admin dashboard, analytics tracking, ads.

## User stories and acceptance criteria

Each story has an ID that the test plan and roadmap refer to. A story is done only when every acceptance criterion passes on an Android phone (APK or Expo Go) and on an iPhone (Home Screen web app or Expo Go).

### Sign in and profile

**US-01 Sign in with my email.** As a new or returning user, I enter my email and a 6-digit code so I don't need a password.

- The login screen has one email field and a Send code button; there is no separate sign-up screen.
- An email with no account gets a sign-up code; an email with an account gets a sign-in code. The user never chooses.
- A wrong code shows "That code isn't right. Check the email and try again."; an expired code offers Resend code; too many attempts shows a wait message from Clerk.
- After a successful code, a user with no profile goes to onboarding; a user with a profile goes to the rooms list.
- Closing and reopening the app keeps me signed in (secure store on phones, Clerk's storage on web).

**US-02 Set up my profile once.** As a new user, I enter my name, UPI ID and the name my UPI app shows, so friends can pay me without asking.

- Name: 1 to 40 characters after trimming.
- UPI ID: trimmed, lower-cased, must match `^[a-z0-9.\-_]{2,256}@[a-z]{2,64}$`; the error shows when the field loses focus and clears as soon as the value is valid.
- UPI name: 1 to 60 characters, with the helper "Friends see this before paying you, so they know it's really you."
- Saving inserts one profiles row whose id is my Clerk user id; the database rejects a second row for the same id.

**US-03 Edit my profile.** As a user, I change my name, UPI ID or UPI name from Settings.

- Changing the UPI ID posts a system message in every room I'm in: "Riya changed their UPI ID."
- Payments already marked as paid keep the UPI ID they were made to.
- Log out ends the Clerk session on this device and returns to the login screen.

### Rooms and joining

**US-04 Create a room.** As a user, I create a room with a name and an emoji.

- Name 1 to 40 characters; emoji picked from 12 options, default 💸.
- The room gets a unique 6-character code from A to Z and 2 to 9, without 0, O, 1 or I.
- I become the owner, the room opens, and a system message "Meghraj created the room" is the first message.
- When Pro is live, a Free user already in 3 active rooms sees the room limit sheet instead.

**US-05 Invite friends.** As a member, I share the room on WhatsApp.

- Share opens the phone's share sheet (or the browser's on web, or copies the text if there is none) with: "Join our room Goa trip on Hisaab to split bills. Room code: AB12CD. Open: https://SITE\_URL/join.html?code=AB12CD".
- Copy code copies only the 6 characters and shows "Code copied".

**US-06 Join a room.** As an invited friend, I join with the code or the link.

- The join field upper-cases as I type, ignores spaces and accepts only valid characters; it checks the code at 6 characters.
- Before joining I see only the room's emoji, name and member count.
- A wrong code shows "No room with that code. Check it with whoever sent it."
- Joining adds me as a member and posts "Aman joined"; if I'm already a member, the room opens.
- If I open a join link before signing in, the code survives login and onboarding and the join screen opens with it filled.

**US-07 See my rooms.** As a user, I see all my rooms with the latest activity first.

- Each row shows emoji, name, member count, my net in that room ("You owe ₹420", "You get back ₹1,200" or "Settled up"), and the time of the latest message.
- Pull down refreshes; new messages move a room to the top live.
- Archived rooms sit under a collapsed "Archived" heading.

### Room chat

**US-08 Chat live.** As a member, I send and receive messages instantly.

- Messages up to 2,000 characters; my messages on the right, others on the left with the sender's name.
- New messages from others appear within 2 seconds on a normal connection without refreshing.
- A message shows immediately while sending; if sending fails it shows "Not sent. Tap to retry."
- After the app returns from the background, missed messages load.
- Scrolling up loads older messages 50 at a time.

**US-09 See money in the chat.** As a member, I see every bill, payment and confirmation as a card in the timeline.

- A bill card shows title, amount, who paid and my share; a payment card shows who paid whom, amount, method and status.
- Edits and deletions post a system message ("Riya edited Dinner at Thalassa").

### Bills

**US-10 Add a bill split equally.** As a member, I add a bill and split it equally among chosen members.

- Fields: title (1 to 80 characters), amount (₹0.01 to ₹10,00,000), paid by (default me), category (default Other), date (default today), note (optional, up to 500 characters), and who's in (default everyone).
- Shares are equal to the paisa; leftover paise go one each to members in the order the money rules doc defines, so shares always add up to the amount.
- Saving posts a bill card to the chat for everyone.

**US-11 Split by exact amounts or percentage.** As a member, I enter each person's amount or percentage.

- Exact: the screen shows "₹X left to assign" until the shares add up to the amount exactly; Save is disabled until then.
- Percentage: up to 2 decimal places per person, must total 100%; amounts are computed as the money rules doc says.
- The database refuses any bill whose shares don't add up, whatever the app sends.

**US-12 Edit or delete a bill.** As the person who added a bill, I fix mistakes.

- Only the creator sees Edit and Delete; others see the bill read-only.
- Delete asks "Delete this bill? Balances will update for everyone." and soft-deletes it.
- Balances update for everyone as soon as the change is saved.

### Balances and settling

**US-13 See my number.** As a member, I see what I owe or get back in this room.

- The room header shows my net: "You owe ₹420", "You get back ₹1,200" or "You're settled up".
- Net amounts below ₹1 count as settled up.
- The balances screen lists every member's net, and all nets in a room add up to ₹0 exactly.

**US-14 See who pays whom.** As a member, I see the fewest payments that settle the room.

- The list shows lines like "You pay Riya ₹420" with mine first, each with a Pay button on lines where I'm the payer.
- Running the plan on the same balances always gives the same list.

### Paying back

**US-15 Pay a friend by UPI.** As a member who owes money, I pay a friend without typing their UPI ID.

- The pay screen shows the amount big, then "Paying Riya Shah (riya@okaxis)" with the UPI name the friend entered.
- Pay with UPI app opens `upi://pay` with pa, pn, am, cu=INR and tn; the amount is editable before opening.
- A QR code of the same link and a Copy UPI ID button are always on the screen.
- On Android, "Copy and open GPay" (and PhonePe, Paytm, BHIM) copies the UPI ID and opens that app; if it isn't installed, the button says so.
- I can pay any member in the room, not only the one the plan suggests.

**US-16 Mark it paid.** As the payer, I tell the room I've paid.

- After returning from the UPI app, the screen asks "Did the payment go through?" with I've paid and Not yet.
- I've paid creates a pending payment and a payment card; balances don't change yet.
- I can cancel my own pending payment.

**US-17 Confirm money I received.** As the receiver, I confirm or reject a pending payment.

- Only the receiver sees Got it and Not received on the card.
- Got it confirms it, updates balances for everyone and posts "Riya confirmed ₹420 from Aman".
- Not received marks it rejected, balances don't change, and the payer sees "Riya says the money hasn't arrived".

**US-18 Settle in cash.** As a payer or receiver, I record cash.

- The payer can record a cash payment, which waits for the receiver's confirmation like UPI.
- The receiver can record "Cash received from Aman", which counts as confirmed straight away.

### Reminders, notifications and settings

**US-19 Remind a friend.** As someone owed money, I send a polite reminder through WhatsApp.

- The button opens the share sheet with "Hi Aman, a reminder from Hisaab: you owe me ₹420 for Goa trip. You can pay from the room."

**US-20 Get notified.** As an Android user, I get push notifications for new bills that include me, payments waiting for my confirmation, and confirmations or rejections of my payments.

- The app asks for notification permission after my first bill or join, not at first launch.
- Tapping a notification opens that room.
- iPhone Home Screen users see the same events in the app only.

**US-21 Manage a room.** As the owner, I rename the room, change the emoji, make a new invite code, remove a member and archive the room; as any member, I leave it.

- Leaving or removing is blocked while that member's net in the room is ₹1 or more either way.
- If the owner leaves, ownership passes to the member who joined earliest.
- Archiving needs everyone settled up; an archived room is read-only and doesn't count toward the 3-room limit.

**US-22 Delete my account.** As a user, I delete my account when I'm settled everywhere.

- Blocked with a list of rooms while any net is ₹1 or more.
- Removes my UPI ID and UPI name, renames me "Deleted user" in old bills and messages, removes me from my rooms and deletes my Clerk user.

### Pro features

**US-23 Split by items.** As a Pro user, I list a bill's items and tick who had each.

- Each item has a name and price; each item needs at least one person.
- Tax, service charge or discount is one extra amount (can be negative) shared in proportion to each person's items.
- The total is the items plus the extra, and shares add up to it exactly.

**US-24 Scan a receipt.** As a Pro user, I photograph a bill and get its items filled in.

- Photo from the camera or gallery, compressed to at most 1,600 pixels on the long side before upload.
- The scan returns items, prices and tax in under 20 seconds or shows "Couldn't read this receipt. Add the items by hand."
- I always review and edit the items before saving; nothing is saved automatically.
- Up to 30 scans a day per user.

**US-25 Add monthly bills.** As a Pro user, I set rent or Wi-Fi to be added on a day of the month.

- Fields: title, amount, paid by, split (equal or exact), members, day of month (1 to 28).
- On that day the bill is added and posts a card marked "Monthly"; pausing stops it.
- If the creator stops being Pro, the monthly bill pauses and the room is told.

**US-26 Get automatic reminders.** As a Pro user, people who owe me get reminded every 3 or 7 days (my choice) while they owe me ₹1 or more.

- A reminder is a push notification to them (Android) and a system message in the room.
- No one gets more than one automatic reminder per room every 3 days.
- I can switch it off in Settings.

**US-27 See my spending.** As a Pro user, I see my share of spending by category and by month, for one room or all rooms, and export a room as PDF or CSV.

- Charts use my share, not the bill totals.
- The CSV opens in Excel and Google Sheets with Indian rupee amounts in a plain number column.

### Pro plan

**US-28 Go Pro.** As a Free user, I pay ₹10 a month on Razorpay's page and get Pro.

- Go Pro opens Razorpay's subscription page in the browser; there is no payment form inside the app.
- Pro switches on only after Razorpay's webhook is verified, usually within a minute; the app refreshes the plan when it comes back to the foreground.
- Settings shows "Pro until 12 Jan 2027" and Cancel Pro; cancelling keeps Pro until the paid period ends.
- If a renewal fails, Pro stays on until the paid period ends, then features lock; existing data stays readable.

## Business rules and edge cases

These rules apply everywhere; the database enforces each one marked DB.

### Money rules

| Rule | Detail | Enforced by |
| --- | --- | --- |
| Money is whole paise | Every amount is a bigint number of paise; no decimals anywhere in storage or maths | DB column types, app types |
| Bill amount range | ₹0.01 to ₹10,00,000 (1 to 100,000,000 paise) | DB check |
| Shares add up | The sum of a bill's shares equals its amount exactly | DB, inside create\_expense and update\_expense |
| Shares are never negative | Each share is 0 or more; at least one share is above 0 | DB check |
| Members only | The payer and everyone with a share must be members of the room when the bill is saved | DB, inside the RPCs |
| Balance | Net = paid for bills − own shares + confirmed payments sent − confirmed payments received | DB view room\_balances |
| Settled up | A net between −₹0.99 and +₹0.99 counts as settled | App and DB functions |
| Payment counts | Only confirmed payments change balances; pending, rejected and cancelled ones don't | DB view |
| Payment amount | ₹1 to ₹1,00,000 per UPI payment; cash up to ₹10,00,000 | DB check |

### Edge cases

- **Member leaves with a balance:** blocked while their net in that room is ₹1 or more either way. The message lists what they owe or are owed.
- **Removed member had bills:** blocked under the same rule. After they leave, their old bills and messages stay and show their name.
- **Owner leaves:** ownership moves to the earliest-joined remaining member; if no one is left, the room is archived.
- **Bill payer leaves later:** history keeps them; they can't be chosen for new bills.
- **Two people edit the same bill:** only the creator can edit, so this can't happen; the last save wins across the creator's own devices.
- **Bill deleted after it was paid back:** balances recompute and may show the receiver now owes money back; the settle-up plan shows it.
- **Payment pending when a bill changes:** the payment stays pending with its own amount; balances use it once confirmed.
- **Receiver never confirms:** the payment stays pending; the payer can cancel it or remind the receiver.
- **Double tap on I've paid or Got it:** the RPCs are idempotent for a pending payment; the second call returns the same result.
- **UPI ID changed mid-payment:** a pending payment keeps the UPI ID it was made to (copied into the payment row).
- **Payer overpays:** allowed; the balances then show the receiver owing the difference.
- **UPI app shows a different name:** the pay screen always shows the UPI name the friend entered so the payer can compare before entering their PIN.
- **No UPI app installed:** opening the link fails; the screen shows "No UPI app found on this phone. Use the QR code or copy the UPI ID."
- **Offline:** reading cached rooms works; sending a message, bill or payment shows "You're offline. We'll try again when you're back." Messages retry automatically; bills and payments don't, the user retries by tapping.
- **Room code guessed:** codes are random, room\_preview shows only name, emoji and member count, and join attempts are limited to 20 an hour per user.
- **Room code leaked:** the owner makes a new code; the old one stops working at once.
- **Free user at the room limit is invited:** join shows the room limit sheet with Leave or archive a room and Go Pro.
- **Pro ends with more than 3 active rooms:** nothing is removed; the user can't create or join more until they're under the limit or Pro again.
- **Pro ends with monthly bills:** they pause, with a system message in each room.
- **Account deleted:** see US-22; balances must be settled first.
- **Clock differences:** all dates are stored in UTC; "today" for a bill's date and monthly bills uses India time (Asia/Kolkata).

## Success measures

Hisaab is for one friend circle, so success is measured by hand on real use, not analytics.

| Measure | Target | How to check |
| --- | --- | --- |
| Join time | A friend joins from a WhatsApp link in under 1 minute | Time 3 friends on first join |
| Bill entry time | An equal bill takes under 15 seconds to add | Time it on both phones |
| Exactness | 0 rooms where nets don't add up to ₹0 | SQL check in the test plan, run after every phase |
| Settling | A 6-person trip settles with at most 5 payments | Settle-up tests |
| UPI success | Each tested UPI app can complete a ₹1 payment by at least one of: button, QR, copy | Phase 3 device matrix |
| Disputes | Every payment in a real trip ends confirmed, rejected or cancelled within 2 days | Look at the payments table after the trip |
| Speed | Rooms list and room chat open in under 1 second on a mid-range Android phone with cached data | Stopwatch on device |

## Assumptions

- Everyone in a room trusts each other enough to share UPI IDs; strangers never join.
- Most friends have a UPI app; a few use cash.
- Free plans of Clerk, Supabase, Vercel and Expo cover a friend group's usage.
- Percentage split is part of Free, since it is phase 2 work and only a different way to enter exact amounts.
- AI receipt scan uses Google's Gemini API from a Vercel Function; the model name lives in an environment variable so it can change.
- Push notifications work in the Android APK only; Expo Go on Android and the iPhone web app don't receive them.

## Open questions

- Android package id (com.yourname.hisaab): Meghraj picks it before step 1 runs.
- Download site domain: a free vercel.app address until he chooses one.
- Whether auto reminders should also post in the room, or only notify the person; current rule: both.
