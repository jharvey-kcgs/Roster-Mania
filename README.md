# Roster Mania — Developer Guide & Documentation

*A solo-built project — this doc serves as both working documentation for
myself (commands, gotchas, decisions, what's still open) and an
overview for anyone else looking at the repo.*

> **Where this stands right now:** design phase. Nothing is built yet.
> Everything below marked *(proposed)* is the plan, not the repo. Sections
> 1, 2, 3 and 10 carry over real, hard-won lessons from League Base and
> apply as-is; the rest gets filled in as pieces are actually built. The
> full spec lives in `Roster-Mania-Roadmap.md` (kept local, not in the
> repo — see `.gitignore`).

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
(2011 to 2026), play a regional season with a full interactive champion
draft before every game, and try to win Worlds. Every run ends somewhere
— missed playoffs, a Swiss exit, a finals loss, or the trophy — and then
you start again. No account, no backend, no ads, no purchases, no
tracking, and no network access at all.

Built with React Native + Expo, developed on Windows. Everything ships in
the app itself — there's no server this project depends on, and nothing
it collects or transmits about you.

**What's planned for v1, for anyone skimming this for the first time:**
- Six selectable regions on a world map (NA, EU, KR, CN, LCP, BR)
- A roster draft: five draws, three random Worlds teams per draw, pick one
  player per role
- A regional season of best-of-3 series against random teams, then a
  best-of-5 playoff bracket
- A mandatory champion draft before every game (pro order, 10 bans and
  10 picks) — bans are automatic, your picks are yours
- A skippable match viewer and a recap screen
- Worlds: Play-Ins, Swiss and Knockouts, with real qualification slots by
  region
- Relative player ratings computed from stats, so every era is on a fair
  footing (see [Ratings](#9-ratings))
- Run history on the Home screen (last 3 runs and where each ended)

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

*(Proposed — repeat League Base's lessons, adjust once the scaffold is
chosen.)* Decide up front between the two setups already used in this
lineup: League Base's hand-written `App.tsx` + React Navigation, or Cooking
Base's Expo Router (`src/app/`). The proposed layout in
[Section 4](#4-whats-here--project-structure) assumes **Expo Router**. See
[Gotcha #1](#gotcha-1-pick-one-navigation-system-and-stick-with-it).

```powershell
cd Roster-Mania
npm install
```

Then bring in packages the Expo-aware way (matters — see
[Gotcha #2](#gotcha-2-use-npx-expo-install-not-npm-install-for-new-native-packages)):

```powershell
npx expo install react-native-reanimated react-native-worklets `
  react-native-svg react-native-gesture-handler react-native-screens `
  react-native-safe-area-context @react-native-async-storage/async-storage `
  expo-font expo-splash-screen
```

### What will be installed, and why *(proposed)*

| Package | What it's for |
|---|---|
| `expo`, `react`, `react-native` | Core framework |
| `expo-router` | File-based navigation for the game flow (Home → Map → Draft → Season → Worlds) |
| `react-native-reanimated`, `react-native-worklets` | Map zoom and match-viewer animation. See [Gotcha #7](#gotcha-7-reanimated-4-needs-react-native-worklets-not-just-react-native-reanimatedplugin) |
| `react-native-svg` | World map, lane map, bracket lines |
| `react-native-gesture-handler`, `react-native-screens`, `react-native-safe-area-context` | Navigation peers |
| `@react-native-async-storage/async-storage` | Run history, settings, optional autosaved in-progress run — the entire app's persisted state |
| `expo-font`, `expo-splash-screen` | Typeface and native launch splash |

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

*(Proposed — nothing below exists yet.)*

```
src/
  app/                             Expo Router routes
    _layout.tsx                      Providers + root Stack
    index.tsx                        Home: Play, Settings, last 3 runs
    settings.tsx                     Viewer speed, always-skip-viewer, draft
                                      hints, clear history, links
    about.tsx                        About + FAQ + fan-project disclaimer
    play/
      map.tsx                        World map, region pick, zoom
      roster.tsx                     5 draws, 3 teams each, pick a player
      season.tsx                     Season hub: record, standings, next match
      draft.tsx                      Champion draft (bans auto, picks manual)
      match.tsx                      Match viewer (skippable)
      recap.tsx                      Players, champions, K/D/A, MVP
      worlds.tsx                     Play-Ins, Swiss table, Knockouts bracket
      summary.tsx                    Run summary + Play Again

  engine/                          Pure TypeScript, no UI, fully unit-tested
    ratings.ts, comfort.ts           Player rating and champion comfort lookups
    compBonus.ts                     Team-comp bonus (damage mix, frontline, CC)
    draftAI.ts                       Auto bans, AI picks
    matchSim.ts, timeline.ts         Win probability, game events, K/D/A
    season.ts, playoffs.ts           Round robin, standings, bracket
    swiss.ts, worlds.ts              Play-Ins, Swiss pairing, Knockouts

  data/                            Loaders over the bundled JSON
  state/                           Current run + run history (AsyncStorage)
  components/                      Shared UI (lane map, champion card, ...)
  theme/                           Colors, fonts
  types/                           Shared TypeScript types

data-src/                          Raw stat exports (not bundled)
scripts/
  bump-version.js                  Same as League Base / Cooking Base
  build-ratings.ts                 Stats -> ratings + comfort tables
  build-champions.ts               Data Dragon -> champions.json + icons
  simulate-runs.ts                 Monte Carlo balance testing
assets/                            icon, splash, bundled champion icons, art
```

Project root also has `version.json` (the user-facing app version, read by
`app.config.js`) and `scripts/bump-version.js` — same pattern as League
Base; see [Versioning](#versioning-and-build-commands) in Section 11.

### Where to make common changes *(proposed)*

- **Change a screen** → the matching file in `src/app/`
- **Change game rules** (slots, series counts, formats) → `src/engine/` and
  the constants at the top of each file, never inside a screen
- **Change player or team data** → the JSON in `data-src/`, then re-run
  `npm run build:ratings`
- **Tune difficulty** → rating-to-win-probability constants in
  `matchSim.ts`, then re-run `scripts/simulate-runs.ts` to see the effect

---

## 5. Icons

*(Not built yet.)* Original artwork only — no Riot logos, no champion art,
no Summoner's Rift map art in the app icon, splash or store assets. Same
asset pipeline as the other apps in this lineup: a 1024 px opaque
`icon.png`, an Android adaptive icon foreground with a transparent
background, and single-color in-app icons tinted at render time with
`tintColor` rather than baked-in colors (see League Base's icon section
for why).

## 6. Fonts

*(Undecided.)* League Base uses Rajdhani (Google Fonts, SIL Open Font
License) via `AppText`. Reusing it would keep the family consistent; a
different face is fine if the game wants its own feel. Whatever is chosen
needs the same two things League Base learned: font changes need a full
restart (`npx expo start --clear`), and native navigation headers need the
font set explicitly in every navigator's `screenOptions`.

---

## 7. Game data & the JSON files

*(Proposed.)* One JSON file per region, plus champions and computed
ratings. All of it ships inside the app.

- **Regions:** NA (LCS), EU (LEC), KR (LCK), CN (LPL), LCP, BR (CBLOL).
  Historical regions (LMS, PCS, VCS, LJL, and so on) are folded into LCP.
- **Teams:** one entry per team-year that attended Worlds, 2011 to 2026,
  with its five starters.
- **Player seasons:** per player, per year: role, games, stats, and a
  champion pool (champion, games, wins).
- **Champions:** names, tags and icons from Riot's Data Dragon, pulled once
  at build time by `scripts/build-champions.ts` and bundled.

Schema sketch and open questions (which regions TCL, CIS, LLA and OCE fall
into) live in `Roster-Mania-Roadmap.md`. As with League Base's
`teams.json`, there is no code change needed to fix a data entry — edit
the JSON and rebuild.

---

## 8. The game engine

*(Proposed.)* All rules live in `src/engine/` as pure functions so they can
be unit-tested and simulated tens of thousands of times without a screen.

- **Roster draft:** five draws, three random distinct team-years per draw.
- **Season:** one Bo3 per opponent (capped at 10), standings by series
  wins, then game differential, then head-to-head.
- **Playoffs:** single-elimination Bo5; top finishers take the region's
  Worlds slots.
- **Champion draft:** pro order — 3 bans each, 3 picks each, 2 bans each,
  2 picks each (10 and 10). Bans are automatic; picks are manual for the
  player and weighted-random for the AI.
- **Win probability:** logistic on the strength gap between teams, where
  strength comes from player ratings, champion comfort, team comp, and
  synergy.
- **Worlds:** Play-Ins (Bo3), Swiss (Bo1, Bo3 on a team's third win or
  third loss), Knockouts (Bo5).

---

## 9. Ratings

Ratings are **computed from stats**, not hand-entered, and are **relative
to the player's own year and role** — a 2016 Faker can rate above a 2026
Faker while both are elite. The composite of role-weighted stat z-scores
becomes a percentile within (year, role), then maps to 60–99. Early years
(2011 to 2013) have thin stats, so the JSON supports a `ratingOverride`
for gaps.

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

### Gotcha #8: Diagnostic-log-then-ask is the fastest way to fix an unknown

Guessing rarely worked on the first try in League Base. What worked every
time: add a `console.log` at the exact point of uncertainty (gated behind
`__DEV__`), read the real Metro output, fix against what it shows. For
Roster Mania this applies most to the simulation: log the strength gap,
win probability and draft modifiers for a single game before tuning any
constant.

### Gotcha #9: Don't tune by feel — simulate

Balance constants (the win-probability scale, comfort weight, comp bonus)
should be tuned with `scripts/simulate-runs.ts` over tens of thousands of
runs, not by playing a few games. Check that an average roster rarely wins
Worlds, an elite roster wins it often, and no region is wildly easier to
qualify from.

---

## 11. TestFlight / Release readiness

Current status, as of this writing: **not started** (design phase).

Plan, following League Base's setup *(proposed)*:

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

## 12. Roadmap (genuinely open, not yet built)

- **Data pipeline first:** JSON schema, `build-ratings.ts`, spot-check
  ratings against known greats.
- **Headless engine** with unit tests and a Monte Carlo balance script,
  before any real UI.
- Open decisions, tracked in `Roster-Mania-Roadmap.md`: season length for
  small leagues, where TCL / CIS / LLA / OCE teams map, whether Play-Ins
  get the faithful two-stage format, draft hints default, typeface, and
  whether `supportsTablet` stays true (it means a separate iPad
  screenshot set).
- Parked ideas: a "Fearless" draft mode (no repeat champions across a
  series), direct champion-vs-champion counters, a double-stage Play-Ins.
