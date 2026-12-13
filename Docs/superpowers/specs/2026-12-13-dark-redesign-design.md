# Dark redesign

## Why
The light neobrutalist look reads as generic. The owner wants something with more character, inspired by a banking-app recording (dark screens, very large balance, solid colour cards, white sheet, floating tab bar, number pad, full-colour success screen) and Apple Music's Library screen (big titles, plain rows with hairlines, floating bar above the tabs).

## Approaches
- **Dark with room colours (picked).** Near-black screens; colour comes from rooms and money. Closest to both references.
- Light with the same colour cards. Smaller change, less character.

## Design
- Near-black background, white text, no ink outlines and no hard shadows.
- Each room has one solid colour (lime yellow, mint, sky, coral, lilac, orange), picked from its id, with dark text on it.
- Very large balance figure with dimmed paise.
- History sits on a white sheet.
- Floating pill tab bar, the same on Android, iOS and web (replaces native tabs).
- A floating "You owe … · Pay" bar above the tabs where useful.
- Amount entry uses a large number pad with + − × ÷.
- After recording a payment: full green screen reading "Recorded", waiting for the other person to confirm. Never "Sent": Hisaab cannot see the UPI app's result.

## Non-goals
No change to money rules, data, routes or features. The download site in `site/` is left alone.

## Stages
1. Theme and shared components, tab bar, Home, Rooms. Owner tries it.
2. Room chat, Balances.
3. Add bill and Pay with the number pad and success screen.
4. Remaining screens and sheets; update `Docs/03-design-ux.md` and the design system.
