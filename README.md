# Roster Mania — Developer Guide & Documentation

**Roster Mania** is a free, ad-free, offline fan-made roguelike for League of Legends esports fans.

| | |
|---|---|
| **Website** | **https://jharvey-kcgs.github.io/Roster-Mania/** |
| Privacy Policy | https://jharvey-kcgs.github.io/Roster-Mania/privacy.html |
| Terms of Use | https://jharvey-kcgs.github.io/Roster-Mania/terms.html |
| Contact | JHarvey.appdeveloper@gmail.com |

*Unofficial fan project. Not endorsed by or affiliated with Riot Games. The app makes no network requests and does not use the Riot Games API.*

*A solo-built project — this doc serves as both working documentation for
myself (commands, gotchas, decisions, what's still open) and an
overview for anyone else looking at the repo.*

> **Where this stands right now (December 2026):** the game is playable end
> to end: roster draft (3 rerolls, a team you tap is locked in, the draft is
> saved), regional season, champion draft with search and Fearless rules, an
> animated match minimap, Game and Series Recaps, regional double-elimination
> playoffs and Worlds (Play-Ins, Swiss, Knockout). A TestFlight build is in
> Beta App Review, and a Riot Developer Portal application is pending with a
> landing site on GitHub Pages (see [Section 11](#11-testflight--release-readiness)).
> Benched until Riot answers: a Season Recap with a shareable image. The full
> spec and decision log live in `Roster-Mania-Roadmap.md` (kept local, not in
> the repo; see `.gitignore`).

## Table of Contents

1. [Prerequisites](#1-prerequisites)
2. [Install](#2-install)
3. [Running the dev server](#3-running-the-dev-server)
4. [What's here — project structure](#4-whats-here--project-structure)
5. [Icons](#5-icons)
6. [Fonts](#6-fonts)
7. [Game data & the JSON files](#7-game-data--the-json-files)
8. [The game engine](#8-the-game-engine)
9. [Ratings](#9-ratings)
10. [Known setup gotchas](#10-known-setup-gotchas)
11. [TestFlight / Release readiness](#11-testflight--release-readiness)
12. [Roadmap (genuinely open, not yet built)](#12-roadmap-genuinely-open-not-yet-built)

Roster Mania is a free fan-made roguelike for League of Legends esports
fans. Pick a region, draft a five-player roster from past Worlds teams
(2014 to 2026), play a regional season with a full interactive champion
draft before every game, and try to win Worlds. Every run ends somewhere
— missed playoffs, a Swiss exit, a finals loss, or the trophy — and then
you start again. No account, no backend, no ads, no purchases, no
tracking, and no network access at all.

Built with React Native + Expo, developed on Windows. Everything ships in
the app itself — there's no server this project depends on, and nothing
it collects or transmits about you.

**What's in the game, for anyone skimming this for the first time:**
- Six selectable regions on a world map (NA, EU, KR, CN, LCP, BR)
- A roster draft: five draws, three random Worlds teams per draw, pick one
  player per role. You get 3 rerolls for the whole draft, tapping a team locks
  you into it, and the draft is saved if you close the app
- A regional season of best-of-3 series against random teams, then a
  best-of-5 double-elimination playoff bracket
- A mandatory champion draft before every game (pro order, 10 bans and
  10 picks) — bans are automatic, your picks are yours; search by name, filter by role, and optional Fearless rules lock champions for the rest of a series
- An animated minimap in the match viewer: the ten champion icons hold lanes, siege and defend towers (what the text says is what the map shows, and tapping any event in the recap timeline shows that moment on the map), fall back to the base when it is sieged, contest dragon, Baron, Herald, grubs and Elder (with their icons on the map) and run to every fight, turrets fade as they fall, champions recall to base to spend gold, and banners show Aces, Pentakills, Baron and Elder; the recap shows the end-of-game map and keeps the full timeline behind a tap
- A skippable match viewer and a recap screen, with objective spawns on the real timers, drake counts shown as element icons, objectives that change the game (Grubs, Herald, drakes, Baron and Elder give real buffs that snowball a lead and give a team behind a comeback chance), a live scoreboard (kills, gold lead, towers, inhibitors, Void Grubs, drakes, Herald, Baron, Elder per side); the recap shows a stat strip (time, kills, gold, towers, drakes, Baron, Elder), Player of the Game, and per-player K/D/A, CS and gold that add up to the team total with a gold-sources breakdown
- Worlds: 19 teams (3 each from LCS, LEC and LCP, 4 each from LCK and LPL, 2 from CBLOL), random squads for every team but yours. Play-Ins (4 teams, Bo3 double elimination, 1 advances), Swiss (16 teams, Bo1, Bo3 at a win or a loss from the end, 3 wins advance, 3 losses out), Knockout (8 teams, Bo5 double elimination). Worlds is played match by match from the very first Play-In game (the Worlds hub always shows the next match, yours or not): see both rosters, watch the bans, picks and game, skip a game, or skip the rest of the current stage; Standings shows Play-Ins and Knockout brackets and a Swiss table, and reopens finished series recaps
- Every series is optional: play game 1, then SIM REST OF SERIES, or sim the whole series from the draft screen or the hub
- Relative player ratings computed from stats, so every era is on a fair
  footing (see [Ratings](#9-ratings))
- Run history on the Home screen (last 5 runs and where each ended, duplicates removed)
- Home is three buttons: Start Another Run, Continue Run (a nested screen with a card and recap per saved run), How To Play; Settings and About & FAQ are footer links

**Disclaimer:** Roster Mania isn't endorsed by Riot Games and doesn't
reflect the views or opinions of Riot Games or anyone officially involved
in producing or managing Riot Games properties. Riot Games and all
associated properties are trademarks or registered trademarks of Riot
Games, Inc.

---

## 1. Prerequisites

- **Node.js** at the version Expo SDK 58 requires — check the Expo SDK 58
  release notes rather than trusting an old number here. Check with
  `node -v`.
- [VS Code](https://code.visualstudio.com) (or any editor)
- The **Expo Go** app on your phone for early development. Anything that
  needs native code (a custom build) won't run in Expo Go — see
  [Gotcha #3](#gotcha-3-expo-go-sdk-mismatches).
- An **Apple Developer account** (already enrolled for League Base) once
  you're moving toward TestFlight — see
  [Section 11](#11-testflight--release-readiness).

---

## 2. Install

Roster Mania uses **Expo Router** (`src/app/`), like Cooking Base, not
League Base's hand-written `App.tsx` setup. The config files are
hand-written (not the default `create-expo-app` template, which ships demo
screens), and every dependency is already pinned in `package.json` to the
Expo SDK 58 versions.

```powershell
cd Roster-Mania
npm install
```

That's the whole install. Copy nothing else: the Rajdhani font files are
in `assets/fonts/`. When a new native package is needed, add it the
Expo-aware way (see
[Gotcha #2](#gotcha-2-use-npx-expo-install-not-npm-install-for-new-native-packages)):

```powershell
npx expo install react-native-svg    # needed: the region map screen uses it
```

### What's installed, and why

| Package | What it's for |
|---|---|
| `expo`, `react`, `react-native` | Core framework (SDK 58, React 19, RN 0.88) |
| `expo-router` (+ `expo-linking`, `expo-constants`) | File-based navigation for the game flow |
| `react-native-screens`, `react-native-safe-area-context`, `react-native-gesture-handler` | Navigation peers |
| `react-native-reanimated`, `react-native-worklets` | Map zoom and match-viewer animation (not used yet). See [Gotcha #7](#gotcha-7-reanimated-4-needs-react-native-worklets-not-just-react-native-reanimatedplugin) |
| `@react-native-async-storage/async-storage` | Run history and settings — the entire app's persisted state |
| `expo-font`, `expo-splash-screen` | Rajdhani and the native launch splash |
| `expo-status-bar`, `expo-system-ui` | Status bar and the dark `userInterfaceStyle` on Android |
| `react-dom` | Pinned only to resolve a peer-dependency conflict — see [Gotcha #10](#gotcha-10-react-dom-is-pinned-on-purpose) |

`react-native-svg` draws the region map. The match minimap is an image with animated icons on top (`components/MatchMap.tsx`), driven by `engine/mapTimeline.ts`.

There is deliberately **no HTTP client** and no network code: every team,
player, rating and champion image is bundled at build time.

---

## 3. Running the dev server

```powershell
npx expo start
```

Scan the QR code with Expo Go (same Wi-Fi network as your computer).
Saving a code change reflects on the phone in about a second.

---

## 4. What's here — project structure

Items marked *(planned)* don't exist yet.

```
src/
  app/                             Expo Router routes
    _layout.tsx                      Loads Rajdhani, holds the splash until
                                      fonts are ready, root Stack + header
                                      styling
    index.tsx                        Home: Start Another Run, Continue Run,
                                      How To Play, last 5 runs, footer links
    continue.tsx                     Continue Run: a card + recap per saved run
    howto.tsx                        How to Play: step-by-step walkthrough;
                                      a step that isn't built yet is flagged
                                      COMING SOON (flip `ready` as it's built)
    settings.tsx                     Viewer speed, always-skip-viewer, draft
                                      hints (default on), Fearless draft
                                      (default on), rating hints (default off),
                                      About link, clear run history, delete
                                      all saved runs
    about.tsx                        About + FAQ + version/variant + the
                                      fan-project disclaimer
    play/
      map.tsx                        Navy / white / grey world map: tap a
                                      region (or its button), see its season
                                      rules, then start the draft
      roster.tsx                     Roster draft: five draws, three team
                                      cards each, one player per role, 3
                                      rerolls, locked team pick, autosaved.
                                      Teams come from data/teams.ts
      season.tsx                     Season hub: next opponent, PLAY / SIM
                                      buttons, SAVE RUN (back to Home) / ABANDON
                                      RUN, standings with playoff line
      draft.tsx                      Champion draft: auto bans, AI picks,
                                      you tap a champion then its player
      match.tsx                      Match viewer (1x/2x, skip, banners), stays on
                                      the map at game end; recap has the full timeline
      worlds.tsx, specdraft.tsx, standings.tsx   (Worlds hub, draft replay, results)
      series-recap.tsx               Series Recap: every game, Player of the Series
      season-recap.tsx               (benched: Season Recap with a shareable image)

  components/
    AppText.tsx                      Drop-in replacement for RN's <Text> —
                                      applies Rajdhani. Every screen imports
                                      Text from here.
    AppButton.tsx                    Primary / secondary button
    TeamLogo.tsx                     Small logo or monogram for lists
    ChampionIcon.tsx                 Champion portrait (monogram until icons are fetched)
    MatchMap.tsx                     Animated minimap: bundled map image
                                      (`assets/images/minimap.png`, Riot
                                      art, in-game only), turret marks and
                                      the ten champion icons
    BracketView.tsx                  Playoff / Play-Ins / Knockout brackets
                                      (inline on the Season Hub) and the Swiss table
    DrakeIcon.tsx                    The six drake element icons
    LaneIcon.tsx                     Role icon for Top / Jungle / Mid / ADC /
                                      Support (optional `dimmed` for an
                                      unfilled roster slot)
    TeamCard.tsx                     A team-year card: logo (or monogram),
                                      name, year, the five starters with lane
                                      icons. Optional `onPress` (whole
                                      card) or `onSelectPlayer`; filled
                                      roles dim (`openRoles`)

  data/
    regions.ts                       The six regions: league size, series per
                                      season, playoff teams, Worlds slots,
                                      direct-to-Swiss vs Play-Ins
    teams.ts                         Loads the bundled Worlds JSON into
                                      TeamEntry[]; getTeamsForRegion()
    teamLogos.ts                     GENERATED by scripts/fetch-logos.js

  state/
    runHistory.ts                    AsyncStorage: last 5 runs, newest first, deduped
    settings.ts                      AsyncStorage: viewer speed, skip viewer,
                                      draft hints, Fearless draft, rating hints
    draftSave.ts                     The roster draft in progress (picks, teams
                                      on offer, locked team, rerolls left),
                                      `rosterMania.draft.<REGION>`
    recapView.ts, spectate.ts        Hand-off state for the recap and Worlds
                                      watch screens

  theme/
    colors.ts                        Dark-only palette (original)
    fonts.ts                         Rajdhani files + headerTitleStyle

  types/run.ts                       Role, RunStage + labels, RunRecord
  types/team.ts                      TeamEntry (a Worlds team-year + starters)
  types/season.ts                    Season, SeasonTeam, SeasonPlayer, Side

  state/currentRun.ts                The run in progress: season, series, game,
                                      playoffs. Autosaved to AsyncStorage on every
                                      change, one slot per region
                                      (`rosterMania.run.<REGION>`, versioned), so
                                      several regions can be in progress at once;
                                      The Continue Run screen lists a card per slot. Ended runs
                                      are dropped; qualified runs are kept
  data/champions.ts                  Champion list + per-player champion history
                                      (from data-src/champion-stats.json)

  engine/
    rosterDraw.ts                    drawTeams: N distinct random team-years
                                      per draw (pure, takes an rng)
    rng.ts                           Seedable rng, shuffle, weighted pick
    ratings.ts                       Tiers, roster overall, chemistry
    champComfort.ts                  Champion comfort (0-1) and its rating effect
    draft.ts                         Pro draft order, auto bans, AI picks
    matchSim.ts                      Win probability (WIN_K), the time-ordered
                                      game sim (kills, objectives, towers, gold)
    mapTimeline.ts                   Map presentation layer: icon tracks, pathing
                                      around turrets, recalls, inhibitors
    recap.ts                         Game and series summaries, Player of the
                                      Game / Series
    swiss.ts, worlds.ts, spectate.ts Swiss stage, Worlds state machine, watch/skip
    season.ts                        Schedule (round robin), standings, sims
    playoffs.ts                      Double-elimination bracket (6 or 8 teams)
    (planned) compBonus

assets/
  icon.png, adaptive-icon.png       App icon (gold shield with five player
                                     cards on navy #0B1F4B). Apple version
                                     is opaque RGB; Android version is
                                     scaled to 86% to fit the circular mask
  fonts/                            Rajdhani-Regular.ttf, Rajdhani-Bold.ttf
  images/lanes/                     top, jungle, mid, adc, support (256 px
                                     transparent PNGs, gold/brown)

index.html, privacy.html, terms.html, style.css   Landing site served by GitHub Pages
riot.txt                             Riot Developer Portal verification code (keep it)
scripts/bump-version.js              Same as League Base / Cooking Base
scripts/data-build/build-champions.py  Rebuilds data-src/champion-stats.json from the
                                      Oracle's Elixir CSVs (`python scripts/data-build/build-champions.py <csv-folder>`)
scripts/fetch-champion-icons.js      Downloads champion icons (run on your PC) and writes
                                      src/data/championIcons.ts
scripts/simulate-game.ts             Calibration: in-game results vs the draft win chance
scripts/calibrate-game.ts            Calibration: win rates by gold lead, first objectives, Soul, towers and inhibitors
scripts/simulate-season.ts           Balance check: bot drafters play seasons
                                      (`npx tsx scripts/simulate-season.ts 300`)
scripts/validate-teams.js            Checks data-src/worlds-teams.json
scripts/fetch-logos.js               Downloads each team's logoUrl into
                                      assets/images/teams/ and regenerates
                                      src/data/teamLogos.ts (run on your PC)
scripts/data-build/                  build-map.mjs regenerates src/data/worldMap.ts (Natural Earth
                                      110m shapes; run only to change the map). One-time: build-worlds-from-oe.py made the
                                      first draft of the JSON from Oracle's
                                      Elixir CSVs; region-overrides.json
data-src/worlds-teams.json           THE team data (hand-maintained)
data-src/champion-stats.json         Champions and each player-year's champion
                                      history (generated; bundled)
assets/images/teams/<year>/<id>.png  Downloaded logos (bundled)
```

Project root also has `app.config.js`, `eas.json`, `version.json`
(the user-facing app version, read by `app.config.js`) and
`scripts/bump-version.js` — same pattern as League Base; see
[Versioning](#versioning-and-build-commands) in Section 11.

### Where to make common changes

- **Change a screen** → the matching file in `src/app/`
- **Change game rules** (slots, series counts, formats) → `src/engine/` and
  the constants at the top of each file, never inside a screen
- **Change player, team or logo data** → `data-src/worlds-teams.json`, then
  `node scripts/validate-teams.js` (and `node scripts/fetch-logos.js` if you
  added a `logoUrl`)
- **Tune difficulty** → rating-to-win-probability constants in
  `matchSim.ts` (`WIN_K`) and `engine/ratings.ts`, then re-run `npx tsx scripts/simulate-season.ts` to see the effect

### Docs to update when something changes

- **A feature becomes playable** → flip its `ready` flag in
  `src/app/howto.tsx`, add or edit its entry in the FAQ in
  `src/app/about.tsx`, and update this README's structure and status.
- **Anything that touches the network, data sources or permissions** →
  `PRIVACY.md`, `privacy.html` (the Pages site) and the App Store privacy
  answers in `Roster-Mania-Store-Info.md`.
- **A feature or number that's in the store description** (years covered,
  regions, formats) → `Roster-Mania-Store-Info.md`.
- **Decisions, scope, open questions** → `Roster-Mania-Roadmap.md` (and its
  copy in the Claude Project).

---

## 5. Icons

The app icon is original artwork: a gold shield with five fanned player
cards and "RM" on navy (`#0B1F4B`). No Riot logos, champion art or
Summoner's Rift art appear in the app icon, splash or store assets.

- `assets/icon.png` — 1024 px, **opaque RGB** (the App Store rejects icons
  with an alpha channel). iOS rounds the corners itself.
- `assets/adaptive-icon.png` — the same artwork scaled to 86% on the same
  navy. Android's circular mask only guarantees about 61% of the canvas, and
  at full size the shield's upper corners were clipped; at 86% the farthest
  point sits at 30.4% from center, inside the safe zone. `app.config.js` uses
  `#0B1F4B` as the adaptive background and as the splash background so the
  icon square blends in.
- The in-app screens use the darker `colors.bg` (`#0B0F1A`), so there is a
  small navy-to-near-black shift from the splash to the first screen.
- Single-color in-app icons (if any are added) are tinted at render time
  with `tintColor` rather than baked-in colors (see League Base's icon
  section for why). The lane icons below are the exception.

The five **lane icons** (`assets/images/lanes/`) came from League Base's
`assets/images/lanes/`. The originals were different sizes (500 to 1920 px)
with different padding, so each was cropped to its artwork and centered in a
256 px transparent square: every role renders at the same visual size, and
the files are small. Draw them in their original colors (don't `tintColor`
them, unlike the single-color coach icon in League Base): they read well on
the dark theme. They're Riot's role icons, so keep them in-app only, never
in the app icon or store artwork.

## 6. Fonts

`AppText` uses **Rajdhani** (Google Fonts, SIL Open Font License) for every
piece of text, the same family as League Base: Bold for headers/titles,
Regular for body text. The two files (`Rajdhani-Regular.ttf`,
`Rajdhani-Bold.ttf`) are in `assets/fonts/` and wired up in
`src/theme/fonts.ts`; `_layout.tsx` holds the splash screen until they've
loaded. Font changes need a full restart (`npx expo start --clear`), not
fast refresh.

Native headers don't go through `AppText`, so `theme/fonts.ts` exports a
`headerTitleStyle` that `_layout.tsx` applies in `screenOptions`. Any new
navigator needs that same line, or its headers will silently stay on the
system font.

---

## 7. Game data & the JSON files

All data ships inside the app. The single source is
**`data-src/worlds-teams.json`**, laid out as year, then region, then team:

```json
{ "schemaVersion": 1, "lastUpdated": "2026-12-08",
  "years": { "2021": { "EU": { "mad": {
      "name": "MAD Lions", "league": "LEC", "worldsFinish": "Quarterfinals",
      "logo": "2021/mad.png", "logoUrl": "https://liquipedia.net/...png",
      "logoOnLight": false,
      "players": [ { "username": "Armut", "role": "Top", "rating": 80 } ] } } } } }
```

- **Regions:** `NA` (LCS), `EU` (LEC), `KR` (LCK), `CN` (LPL), `LCP`, `BR`
  (CBLOL). LMS, PCS, VCS, LJL and Southeast Asia are folded into LCP; TCL,
  CIS, LLA and OCE teams are left out.
- **Teams:** one entry per team that attended Worlds, **2014 to 2026**
  (239 team-years). 2011 to 2013 are not included: there is no stats data
  for them.
- **Players:** exactly one per role (`Top`, `Jungle`, `Mid`, `ADC`,
  `Support`) with a `rating` of 60 to 99. The same `username` on two teams is
  the same player (that is how synergy will work). Optional `note` fields are
  reminders (low sample, a sub who played at Worlds) and are not read by the app.
- **Gotcha: don't repeat a region key in one year.** Two `"LCP"` blocks in the
  same year are legal JSON but the second silently replaces the first, so the
  first block's teams vanish. Run `node scripts/validate-teams.js` (it
  reads the file strictly) after every edit.
- **Champions:** names and each player's champion history come from Oracle's
  Elixir (`scripts/data-build/build-champions.py` -> `data-src/champion-stats.json`).
  Icons come from Riot's Data Dragon: run `node scripts/fetch-champion-icons.js`
  on your PC (the sandbox can't reach Data Dragon). It downloads each icon to
  `assets/images/champions/`, and regenerates `src/data/championIcons.ts`. Until
  then (or for any champion it can't match) the game shows a two-letter
  monogram. Icons are Riot assets, shown only inside the game.
- **Opponents** are built like your roster: one random player per role from
  random Worlds team-years in the region, named after their best player
  ("Faker's Squad"). Chemistry only counts where two of their players really
  were teammates, exactly as for you.
- **Fearless draft** (Settings, on by default): every champion picked in a game
  of a series is locked for both sides for the rest of that series. The draft
  screen shows them in a compact gold "Fearless Bans" box above the normal bans,
  one row per game, yours and theirs in lane order (Top to Support).
- **`src/data/teams.ts`** turns the JSON into the `TeamEntry[]` the game uses,
  and **skips any region that isn't one of the six** (e.g. a leftover
  `UNKNOWN`) and any team without five players.

Schema notes and open questions live in `Roster-Mania-Roadmap.md`.

**Team logos ship inside the app.** The app makes no network requests (that's
what keeps the privacy policy and `ITSAppUsesNonExemptEncryption: false`
honest), so unlike League Base, which loads Liquipedia logo URLs at runtime,
every team-year's logo is a bundled image:

1. Put a Liquipedia **direct image link** (a `commons/images/...png` link, not
   a `File:` page) in the entry's `logoUrl`. Prefer the `darkmode` or
   `allmode` version: the card background is dark.
2. Run `node scripts/fetch-logos.js` on your PC. It saves
   `assets/images/teams/<year>/<id>.png`, skips files it already has
   (`--force` re-downloads), never deletes, and regenerates
   `src/data/teamLogos.ts`.
3. A logo that can't be downloaded (Liquipedia sometimes blocks a link): save
   it by hand to the same path and run the script again.
4. A logo drawn for a light background (`lightmode`) can't be seen on the
   dark card: set `"logoOnLight": true` and the card puts a light disc
   behind it.

Teams without a logo show their initials in a gold circle.

---

## 8. The game engine

All rules live in `src/engine/` as pure functions so they can
be unit-tested and simulated tens of thousands of times without a screen.

- **Roster draft:** five draws, three random distinct Worlds teams per draw. Free choice of role: tap a team, a screen opens with its five starters, tap one for any open role to draft him, then three new teams appear. 3 rerolls for the whole draft; a tapped team is locked in (no back); autosaved (`state/draftSave.ts`).
- **Season:** Bo3 series using the real lolesports counts (NA 7, EU 9, KR 26,
  CN 14, LCP 7, BR 7), standings by series wins, then game differential,
  then head-to-head.
- **Playoffs:** double elimination, every series Bo5 (`engine/playoffs.ts`):
  6 teams in the 8-team leagues, 8 elsewhere, single Bo5 grand final (no reset). Placement
  decides Worlds: top 3 for LCS/LEC/LCP, top 4 for LCK/LPL, top 2 for CBLOL.
- **Champion draft:** pro order — 3 bans each, 3 picks each, 2 bans each,
  2 picks each (10 and 10). Bans are automatic; picks are manual for the
  player and weighted-random for the AI.
- **Win probability:** logistic on the strength gap between teams, where
  strength comes from player ratings, champion comfort, team comp, and
  synergy.
- **Worlds:** Play-Ins (4 teams, Bo3 double elimination, 1 advances), Swiss
  (16 teams, Bo1, Bo3 on a team's third win or third loss), Knockout (8
  teams, Bo5 double elimination). Slots: NA, EU and LCP send 2 to Swiss and 1
  to Play-Ins; LCK and LPL send 4 to Swiss; CBLOL sends 1 to Swiss and 1 to
  Play-Ins. Other teams are random squads; their series are decided on ratings
  up front, and WATCH rebuilds a game (drafts and all) that agrees with the
  recorded result. Nothing is played ahead: `WorldsState.next` is the next match and `live` holds an other-teams series being watched or skipped game by game (decided when first touched). Skip Stage plays the other teams' matches of the current stage and stops at your own series or the stage's end. Code: `engine/worlds.ts`, `swiss.ts`, `spectate.ts`; screens `play/worlds.tsx`, `play/specdraft.tsx` and `play/standings.tsx`.
- **Game sim:** `generateMatch` plays a game out in time order: kills, towers,
  objectives (real timers), gold, respawns, Nexus; the draft gap is damped so
  the win rate tracks the draft odds. The map (`mapTimeline.ts`) only
  presents what the sim decided and never changes the result. Viewer pacing is
  120 s at 1x and 60 s at 2x for any game length.
- **Series options:** `finishGame(simRest)` and `simRestOfSeries()` sim the
  rest of any series on rating alone.

---

## 9. Ratings

Ratings are **computed from stats**, not hand-entered, and are **relative
to the player's own year and role** — a 2016 Faker can rate above a 2026
Faker while both are elite. The composite of role-weighted stat z-scores
becomes a percentile within (year, role), then maps to 60–99. The first draft of every rating in
`worlds-teams.json` was computed this way from Oracle's Elixir match data by
`scripts/data-build/build-worlds-from-oe.py` (2014 to 2026); after that the
ratings are plain numbers in the JSON that you can edit by hand. Players with
under 10 games are pulled toward the middle and noted `low sample`.

**Ratings are hidden during the roster draft** so players choose with their
own knowledge instead of reading numbers. The roster summary reveals every
rating, the team rating (average of the five) and a chemistry bonus (+1 per
pair of former teammates, capped at +3, starting values). An optional
Settings switch, *Rating hints* (off by default), shows a coarse tier next to
each player on the team screen: S 94+, A 87+, B 79+, C 71+, D below. The
helpers are in `src/engine/ratings.ts`. In-game win rates are calibrated against the draft odds
(`scripts/simulate-game.ts`); further difficulty tuning (`WIN_K`,
`GAP_DAMPING`) is done by simulation, not by feel.

As in League Base, don't trust a guess about data quality: spot-check the
computed ratings against known greats after every rebuild, and bump the
data's `lastUpdated` field when you do (League Base's Gotcha #11 is the
same mistake waiting to happen).

---

## 10. Known setup gotchas

*(Carried over from League Base — these apply to any new Expo project on
this machine.)*

### Gotcha #1: Pick one navigation system and stick with it

League Base uses a hand-written `App.tsx` with React Navigation; Cooking
Base uses Expo Router. Mixing them in one project causes conflicts. Roster
Mania is proposed as Expo Router. If you run `create-expo-app` and get an
`app/` folder you didn't want, start the folder over rather than merge two
navigation systems.

### Gotcha #2: Use `npx expo install`, not `npm install`, for new native packages

`npx expo install <package>` resolves the exact version compatible with
the installed Expo SDK; plain `npm install <package>` grabs whatever's
newest on npm, which can silently mismatch and cause native-module errors.
Reserve plain `npm install` for the initial `npm install` with no
arguments.

### Gotcha #3: Expo Go SDK mismatches

Expo Go's store version sometimes lags the newest Expo SDK. If the phone
refuses to load the project with an "incompatible" error, check the
published Expo Go's supported SDK against `package.json`.

### Gotcha #4: ERESOLVE peer dependency errors

If `npm install` refuses to resolve the tree, create a `.npmrc` in the
project root containing `legacy-peer-deps=true`. Safe here because
`npx expo install` validates the real version set independently.

### Gotcha #5: Windows path length / OneDrive

Keep the project somewhere plain (not inside a OneDrive-synced folder):
OneDrive syncing `node_modules` while npm writes to it causes random
"file not found" errors. If you hit path-length errors, enable long paths
once from an Administrator PowerShell, then restart the terminal.

### Gotcha #6: TypeScript files with JSX need `.tsx`, not `.ts`

Any file containing JSX must use `.tsx`. Pure engine files stay `.ts`.

### Gotcha #7: Reanimated 4 needs `react-native-worklets`, not just `react-native-reanimated/plugin`

Reanimated 4 (New Architecture) moved its Babel plugin into
`react-native-worklets`. Symptom: `Cannot find module
'react-native-worklets/plugin'`. Fix: `npx expo install
react-native-worklets`, point `babel.config.js` at
`'react-native-worklets/plugin'`, then `npx expo start --clear` — Babel
config changes don't take effect on a plain reload.

Roster Mania note: there is deliberately **no `babel.config.js`**.
`babel-preset-expo` in SDK 58 picks up the worklets plugin on its own (the
Metro bundle was verified). Only add one if something actually needs it.

### Gotcha #8: Diagnostic-log-then-ask is the fastest way to fix an unknown

Guessing rarely worked on the first try in League Base. What worked every
time: add a `console.log` at the exact point of uncertainty (gated behind
`__DEV__`), read the real Metro output, fix against what it shows. For
Roster Mania this applies most to the simulation: log the strength gap,
win probability and draft modifiers for a single game before tuning any
constant.

### Gotcha #9: Don't tune by feel — simulate

Balance constants (the win-probability scale, comfort weight, comp bonus)
should be tuned with `scripts/simulate-season.ts` and `scripts/simulate-game.ts` over
thousands of games, not by playing a few games. Check that an average roster rarely wins
Worlds, an elite roster wins it often, and no region is wildly easier to
qualify from.

### Gotcha #10: `react-dom` is pinned on purpose

Adding one more package after the first `npm install` failed with an
`ERESOLVE` error: Expo Router's dependencies want a `react-dom` peer, npm
picked `react-dom@19.3.1`, and that wants `react@^19.3.1`, but SDK 58 pins
`react@19.3.0`. League Base's fix was a `.npmrc` with
`legacy-peer-deps=true`; here `react-dom` is pinned to exactly `19.3.0`
(same as `react`) in `package.json` instead, so no `.npmrc` is needed.
Don't bump either one on its own.

---

## 11. TestFlight / Release readiness

Current status (December 2026): **a UAT build is on TestFlight, in Beta App
Review.** `app.config.js` validates for both variants (UAT:
`com.JHarvey.RosterMania`, Store: `com.JHarvey.RosterManiaStore`). Still to
do: `eas init` (paste the projectId into `app.config.js` by hand), the App
Store listing, and iPad screenshots.

Setup, following League Base's:

- **Two real, separate App Store Connect apps, one codebase** — same
  `app.config.js` pattern, branching on `APP_VARIANT`:
  - Default / UAT: name "Roster Mania (UAT)", bundle identifier
    `com.JHarvey.RosterMania`. All regular TestFlight builds go here.
  - `eas build --profile store` (`APP_VARIANT=production`): **Store**, name
    "Roster Mania" (fall back to "My Roster Mania" if the name is taken
    in App Store Connect), bundle identifier
    `com.JHarvey.RosterManiaStore`. Only for a real App Store submission.
  - Both bundle identifiers are permanent once Apple registers them.
  - `extra.eas.projectId` comes from `eas init` and is set by hand in
    `app.config.js` (a dynamic config can't be written to by eas-cli).
  - `ios.infoPlist.ITSAppUsesNonExemptEncryption: false` is accurate here:
    the app makes no network requests at all.
- **Splash screen, icon, crash safety net (`ErrorBoundary`)** — same
  patterns as League Base.
- **App Store Connect metadata** — drafted separately in
  `Roster-Mania-Store-Info.md`, not checked into this repo.
- **Riot Developer Portal and the landing site.** Riot's Legal Jibber Jabber
  does not allow app-store projects without a written license or a valid API
  key, and prohibits Riot IP in games and apps, so a production key
  application is pending (the app itself calls no Riot API). The site in the
  repo root (`index.html`, `privacy.html`, `terms.html`, `style.css`) is
  served by GitHub Pages from `main` at
  `https://jharvey-kcgs.github.io/Roster-Mania/`, and `riot.txt` is the
  portal's verification file (it must hold only the product's code). Every
  push to `main` triggers a harmless Pages deploy. The public TestFlight link
  goes to Riot only. The Riot-owned art in the game (champion and lane icons,
  minimap, objective and drake art, recall icon) is used only inside the
  game, with no Riot logos. See the roadmap, decision 22.

### Versioning and build commands

Same as League Base: `eas.json` uses `appVersionSource: "remote"` with
`autoIncrement` on the `production` and `store` profiles, so EAS increments
the build number itself. The user-facing `version` lives in `version.json`
and is bumped by `scripts/bump-version.js`; `app.config.js` reads it.

```
npm run build:uat            # bump patch + UAT build, iOS and Android
npm run build:store          # bump patch + Store build
npm run bump | bump:minor | bump:major
```

App Privacy: **this app collects no user data and makes no network
requests.** The only things stored are run history and settings, saved
locally on-device via AsyncStorage, never transmitted anywhere.

---

## 12. Roadmap (what's open)

- **Waiting on Riot:** the production key application and App Note (decision
  22 in the roadmap). The answer decides whether the Riot art stays and
  whether a store release is allowed.
- **Benched: Season Recap** with a shareable PNG (team, Player of the Game /
  Series per player, best champion, rerolls used, Fearless and hint settings).
  Fully planned in the roadmap; it waits on Riot's answer because a share
  image is public.
- **Not built:** champion composition bonus (`compBonus`), the slow zoom into
  a region on the world map, an "Are you sure?" confirm on ABANDON RUN.
- **Release chores:** `eas init`, App Store listing, iPad screenshots.
- **Open design question:** how to keep the 26-series LCK season from feeling
  endless (the SIM buttons are the stopgap).
- **Parked ideas:** direct champion-vs-champion counters, a double-stage
  Play-Ins.
