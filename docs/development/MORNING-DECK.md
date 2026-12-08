# Morning Deck

A story-style deck of about three minutes that ends. Open it from **Morning Deck** in the sidebar or on Home.

## What is built (stages 1 to 3)
- The deck in the NOU Android app (below), and a desktop player (Japanese is left out for now). Until Notion is connected it shows **invented data**, labelled "Sample".
- Controls: tap the right 65% for next, the left 35% for back. Arrow keys, Space and Esc. Swipe up, the chevron or ↑ opens the sheet; swipe down, a tap outside, ×, Esc or ↓ closes it.
- Sheet: **Ask Claude** (three questions) opens a new chat with the text filled in and not sent. **Open in Notion** opens the page behind the slide (the news page for the two news slides, otherwise the day page).
- Dark and light follow the app. Motion stops with reduced motion.

## Not built yet
The Japanese slide: its module and date rotation are written but it is not in `registry.ts`, and its three sources have not been chosen. Delivery of the daily illustration (the slide already accepts one).

## Connect Notion
1. In Notion, create an internal integration with **Read content** only, and add it to the daily database (the database's ⋯ menu, then Connections). Use the **original** database: Notion's API cannot read a linked view of one.
2. Open the deck, press **Connect Notion**, paste the token and the database link, and save. Nothing is stored unless Notion accepts both.

In the profile folder: `morning-deck-notion.key` (the token, protected by Windows DPAPI), `morning-deck.json` (data source id and date column) and `morning-deck-cache.json` (the last deck, not encrypted, only what the slides show). None is in SQLite, backups or the sync folder. **Disconnect** removes all three.

Each time the deck opens it asks for the page dated today (Europe/London), API version 2026-03-11. If Notion cannot be reached, the saved deck opens with a notice saying when it is from. If there is no page, it says so.

## Android (the `nou_android` app)
The deck is a screen inside the native NOU app (repository `nou_android`), not an app of its own. The app opens on **Today** with the timetable countdown; **Morning Deck** is beside **Focus** and on **Home**. It opens full screen.

The page is built here, from the same code as the desktop, into the app's files. With the two repositories side by side (JDK 21 and the Android SDK):

```powershell
npm install
npm run to-android -w @nou/phone-deck
cd ..\nou_android
.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug
```

**Install:** turn on USB debugging, plug the phone in, accept the prompt, then from `nou_android`:

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r app\build\outputs\apk\debug\app-debug.apk
```

Install over the app (`-r`). Uninstalling it deletes the phone's timetable, ticks and captures.

**Your day** on the phone lists the whole of today from the app's imported timetable (week A or B), under the page's summary, in place of the dial. With no timetable imported it is the same as on the desktop.

**Set up on the phone**
1. Notion: open the deck, press **Connect Notion**, then paste the token and database link.
2. Reminder: **Settings → Morning Deck**, turn on **Daily reminder** and choose the time. Tapping the notification opens the deck.

**What the phone allows.** The app now has the internet permission, used only by `deck/NotionHttp.java` (https to api.notion.com, no redirects). The deck page is a WebView that is served from the app's own files, is refused every other request, and can only send the messages listed in `deck/DeckBridge.kt`. The token is encrypted with an Android Keystore key; backups are off; the bridge and the page's console log nothing. Claude's Android app takes the question from `https://claude.ai/new?q=` and fills its box without sending.

## How the page is read (`notion.ts`)
| Slide | Taken from |
| --- | --- |
| Cover theme | the bold words on the 🎯 line of **Daily summary** |
| Weather | the summary line with `In (08:00): 7°C, … rain 0%. Home (17:00): …` and `Lights on: sunset 16:10`. A ride without figures yet is shown as that, and one ending `(day forecast)` is noted as such; sunset and "Lights on" show only when the line has them |
| Your day | the summary's plain paragraphs and any `from 09:00 to 17:00`. No to-dos are listed |
| Needs you | unticked **To-do list** items tagged `[Needs you]`, only, leaving out the one that just says to open the Needs Nick database. With none there is no slide |
| AEC-tech, AI | **AEC & AI news** lines starting with a bold `AEC-tech:` or `AI:`; other bold labels go under AEC-tech |
| Teaching 1 to 5 | each item under **Teaching of the day**, up to five, one slide each. Open in Notion goes to that line; Claude is told about that teaching only |

Section names come from `daily/section-registry.json`. The journal is never read. Headings nobody knows are listed on the last slide. If a bot changes how it writes a line, that slide drops out or shows less.

## Where it lives
- `packages/deck/`: the player, slides, page reading and settings screen, shared by both apps. Nothing in it knows the platform: each host gives it a `call` bridge and the way to open links.
- Desktop: `apps/desktop/src/deck/MorningDeck.tsx` (host and tests), `src-tauri/src/deck_notion.rs` (token and Notion) and `src-tauri/src/deck.rs` (links: only Claude's new-chat address and Notion pages; the web address if nothing handles `claude:`).
- Android: `apps/phone-deck/` (the page and its bridge) and, in `nou_android`, `deck/` (screen, bridge, Notion, token) and `platform/DeckReminder.kt`. The Notion rules are written twice, in Rust and Java: change both.

## Add a slide
1. In `packages/deck/`, write `slides/<name>.tsx` exporting a `SlideModule` (see `types.ts`):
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
