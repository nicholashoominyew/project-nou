# Morning Deck

A story-style deck of about three minutes that ends. Open it from **Morning Deck** in the sidebar or on Home.

## What is built (stages 1 and 2 of 3)
- Desktop player with eight slides (Japanese is left out for now). Until Notion is connected it shows **invented data**, labelled "Sample".
- Controls: tap the right 65% for next, the left 35% for back. Arrow keys, Space and Esc. Swipe up, the chevron or ↑ opens the sheet; swipe down, a tap outside, ×, Esc or ↓ closes it.
- Sheet: **Ask Claude** (three questions) opens a new chat with the text filled in and not sent. **Open in Notion** opens the page behind the slide (the news page for the two news slides, otherwise the day page).
- Dark and light follow the app. Motion stops with reduced motion.

## Not built yet
The Japanese slide: its module and date rotation are written but it is not in `registry.ts`, and its three sources have not been chosen. Stage 3: Android, the shared package and the reminder. Delivery of the daily illustration (the slide already accepts one).

## Connect Notion
1. In Notion, create an internal integration with **Read content** only, and add it to the daily database (the database's ⋯ menu, then Connections).
2. Open the deck, press **Connect Notion**, paste the token and the database link, and save. Nothing is stored unless Notion accepts both.

In the profile folder: `morning-deck-notion.key` (the token, protected by Windows DPAPI), `morning-deck.json` (data source id and date column) and `morning-deck-cache.json` (the last deck, not encrypted, only what the slides show). None is in SQLite, backups or the sync folder. **Disconnect** removes all three.

Each time the deck opens it asks for the page dated today (Europe/London), API version 2026-03-11. If Notion cannot be reached, the saved deck opens with a notice saying when it is from. If there is no page, it says so.

## How the page is read (`notion.ts`)
| Slide | Taken from |
| --- | --- |
| Cover theme | the bold words on the 🎯 line of **Daily summary** |
| Weather | the summary line with `In (08:00): 7°C, … rain 0%. Home (17:00): …` and `Lights on: sunset 16:10`. A ride without figures yet is shown as that; sunset and "Lights on" show only when the line has them |
| Your day | the summary's plain paragraphs, any `from 09:00 to 17:00`, and unticked **To-do list** items. Home and money matters are ordinary to-dos tagged `[Home]` or `[Bills]` |
| Needs you | unticked **To-do list** items tagged `[Needs you]`, only. With none there is no slide. They are not repeated on Your day |
| AEC-tech, AI | **AEC & AI news** lines starting with a bold `AEC-tech:` or `AI:`; other bold labels go under AEC-tech |
| Teaching 1 to 5 | each item under **Teaching of the day**, up to five, one slide each. Open in Notion goes to that line; Claude is told about that teaching only |

Section names come from `daily/section-registry.json`. The journal is never read. Headings nobody knows are listed on the last slide. If a bot changes how it writes a line, that slide drops out or shows less.

## Where it lives
`apps/desktop/src/deck/`. Only `MorningDeck.tsx` uses Tauri on the page side; `src-tauri/src/deck_notion.rs` holds the token and calls Notion. the rest is meant to move to a shared package for Android. `src-tauri/src/deck.rs` opens links and allows only Claude's new-chat address and Notion pages. If Windows has no program for `claude:` it opens `https://claude.ai/new` instead.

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
