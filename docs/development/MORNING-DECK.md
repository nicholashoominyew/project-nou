# Morning Deck

A story-style deck of about three minutes that ends. Open it from **Morning Deck** in the sidebar or on Home.

## What is built (stage 1 of 3)
- Desktop player with eight slides (Japanese is left out for now), **invented data only**, labelled "Sample" on screen.
- Controls: tap the right 65% for next, the left 35% for back. Arrow keys, Space and Esc. Swipe up, the chevron or ↑ opens the sheet; swipe down, a tap outside, ×, Esc or ↓ closes it.
- Sheet: **Ask Claude** (three questions) opens a new chat with the text filled in and not sent. **Open in Notion** is off until stage 2.
- Dark and light follow the app. Motion stops with reduced motion.

## Not built yet
Stage 2: Notion settings, token (DPAPI), fetch, parsing, cache, "no page for today". The Japanese slide: its module and date rotation are written but it is not in `registry.ts`, and its three sources have not been chosen. Stage 3: Android, the shared package and the reminder. Delivery of the daily illustration (the slide already accepts one).

## Where it lives
`apps/desktop/src/deck/`. Only `MorningDeck.tsx` uses Tauri; the rest is meant to move to a shared package for Android. `src-tauri/src/deck.rs` opens links and allows only Claude's new-chat address and Notion pages. If Windows has no program for `claude:` it opens `https://claude.ai/new` instead.

## Add a slide
1. Write `slides/<name>.tsx` exporting a `SlideModule` (see `types.ts`):
   - `id`, `name`, `kanji`
   - `load(day)`: your data from `day.slides.<id>`, or `null` to leave the slide out
   - `Component`: draws it, using `parts.tsx` and `diagrams.tsx`
   - `notionLink`, `context` (what Claude is told), and `stat` if it has a headline number
2. Add it to the list in `registry.ts`.

The player, progress bars and final count need no change. To see it with data, add an invented entry to `sample.ts`. A slide should fit without scrolling: cap lists with `Capped`.

## Rules
- The repository is public. No real daily-page content, IDs, phrases or results in code, tests or commits.
- The deck is read-only and ends: no wrapping round, no refresh.

## Weekday themes
`themes.ts` holds the deck's list. It differs from `daily/section-registry.json` (the Daily page), which was left as it is.
