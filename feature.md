# Lymbr — Features and Tech Stack

**Version**: 1.0
**Created**: 2026-12-05
**Related**: `specs.md` (full user stories and requirements), `architecture.md` (stack reasons and design), `rules.md` (rules that win over everything)

A one-page view of what Lymbr does and what it is built with. This file summarises; it does not add anything. If it disagrees with `specs.md` or `architecture.md`, those files are right and this one needs updating.

---

## 1. What Lymbr is

Lymbr is a mobile workout tracker for a small group of friends. Most trackers expect the same exercises every session. Lymbr expects the opposite: **the plan is a guide, the gym decides the day.** Every exercise has variations (Smith press, machine press, dumbbell press…), each with its own weight history, and any session can change from its plan without changing the plan.

Guiding principles (`rules.md` §1):

1. **Flexibility over rigidity**: swaps, skips and unscheduled sessions are normal, never errors.
2. **Variation-level truth**: weights, PRs and progression belong to a variation.
3. **Private by default**: nothing is shared until the user chooses to share it.
4. **Supportive, not competitive**: no leaderboards or rankings.
5. **Gym-proof**: everything except the social feed works offline.
6. **Fast logging**: logging a set takes seconds.

---

## 2. Features (v1)

Priority comes from `specs.md`: **P1** is the core loop, **P2** completes the product, **P3** is nice to have.

### 2.1 Core logging — P1

| Feature | What it does | Spec |
|---|---|---|
| Flexible session logging | Start a session from a plan, from a past session ("Repeat"), or empty. | US1, FR-030 |
| Today's Swap | Swap a variation, skip, add, remove or reorder exercises for this session only. The plan stays unchanged. | US1, FR-031 |
| Save to plan on finish | If the session differed from its plan, ask "Save these changes to the plan?" (default **No**). | US1, FR-032 |
| Detailed sets | Each set records weight, unit, reps, set type (warm-up, working, drop set, failure), optional RPE/RIR and an optional note. | FR-033 |
| Mixed units | Units are chosen per set: kg, lb, or machine "stack level". A variation remembers its last unit. | FR-034 |
| Tracking types | Weight × reps, reps only, duration, distance, or duration + distance. Covers bodyweight, assisted, unilateral, plank and cardio. | FR-013 |
| Back-dating | Log and edit sessions for past dates. | FR-037 |
| Session photos | Up to 5 photos per session, one marked as cover, each with its own visibility (default private). | FR-036 |
| No rest timer | Left out on purpose. | FR-038 |

### 2.2 Exercise library and variations — P1

| Feature | What it does | Spec |
|---|---|---|
| wger library | Exercises with muscles, equipment, categories and images, imported from the free wger database and cached on the phone. | US2, FR-010–012 |
| Search | By name, muscle and equipment, also offline. | FR-015 |
| Variations | Each exercise has many variations, each with its own equipment, tracking type and history. | FR-013 |
| Custom exercises and variations | Users add their own. A custom exercise needs at least one primary muscle. | FR-014 |

### 2.3 Plans — P1

| Feature | What it does | Spec |
|---|---|---|
| Plan editor | Create, edit, duplicate, reorder, archive and delete plans. | US3, FR-020 |
| Plan entries | Preferred variation, alternative variations, target sets, target rep range and notes. | FR-021 |
| Optional schedule | Assign a plan to days of the week. The home screen suggests it, and the calendar shows faint upcoming markers. | FR-023–024 |
| No "missed" days | Skipping a scheduled day is never marked or penalised. | FR-025 |
| Optional reminders | Notification on scheduled days, off by default. | FR-026 |
| Muscles trained | Each plan shows which muscles it trains. | US3 |
| History is safe | Editing or deleting a plan never changes past sessions. | FR-022 |

### 2.4 Onboarding and body metrics — P1

| Feature | What it does | Spec |
|---|---|---|
| Onboarding | Height, weight, default unit, weekly session goal and week start day. Every step can be skipped. | US4, FR-003 |
| Body-weight log | Log weight (and optionally height) on any date, with a trend chart by week, month, year or all time. Always private. | FR-110 |
| Accounts | Email sign-in, optional Google/Apple, unique username, full account deletion. | FR-001–004 |

### 2.5 Progress and insight — P2

| Feature | What it does | Spec |
|---|---|---|
| "Last time" | While logging, shows the previous session's sets for that exact variation, with date and gym. | US5, FR-040 |
| PR celebration | Detects heaviest weight, best reps at a weight, and best session volume. Warm-ups are excluded and mixed units are compared correctly. | US5, FR-041–042 |
| Progression charts | Top weight, total volume and PR list per variation. The exercise view shows each variation as its own line that can be turned on and off. | US7, FR-060–061 |
| "Change since" summary | For example "+7.5 kg top weight, +12% volume" over week, month, 3 months, year, all time or a custom range. | FR-062 |
| Display unit | Charts show in the user's chosen unit. | FR-063 |
| Templates from history | "Repeat" a past session or "Save as plan". | US13 |

### 2.6 Calendar — P2

| Feature | What it does | Spec |
|---|---|---|
| Month view | Cover photo thumbnails on training days, and a marker on days without photos. | US6, FR-050 |
| Day details | Sessions, sets, PRs, notes, photos, body weight and nutrition for the day. | FR-051 |

### 2.7 Gyms and swap suggestions — P2

| Feature | What it does | Spec |
|---|---|---|
| Gym profiles | Name plus the equipment available (standard list and custom items). | US8, FR-080 |
| Gym-aware sessions | Starting a plan at a gym flags variations that need missing equipment. The last-used gym is the default. | FR-081–082 |
| Ranked swap suggestions | Plan alternatives first, then other variations of the same exercise at this gym, then exercises for the same primary muscles. Variations with history rank higher. | FR-083 |
| Learns the gym | Using a variation at a gym marks its equipment as available there. | FR-084 |

### 2.8 Muscles and recovery — P2

| Feature | What it does | Spec |
|---|---|---|
| Session body map | Front/back map with primary muscles strong and secondary muscles light. | US9, FR-070 |
| Weekly heatmap | Working sets per muscle group (primary = 1, secondary = 0.5) across 18 muscle groups. | FR-071 |
| Weekly volume guide | Sets per muscle compared to a guide range (default 10–20, editable). | FR-072 |
| Recovery estimate | About 48 h by default, about 72 h after high volume or sets to failure. Adjusted by soreness (0–3) and readiness (1–5), with the reasons shown. | FR-073–074 |
| Manual override | Users mark a muscle "recovered" or "not recovered". Recovery is labelled as guidance, not medical advice. | US9 |

### 2.9 Streaks and goals — P2

| Feature | What it does | Spec |
|---|---|---|
| Weekly goal | The home screen shows progress, for example "2 / 4 sessions this week". | US10, FR-090–091 |
| Week-based streaks | Counts consecutive weeks that meet the goal, so rest days never break a streak. | FR-092 |
| Streak visibility | Private by default. If shared, friends see it on the profile and get milestone posts (4, 12, 26, 52 weeks). | FR-093–094 |

### 2.10 Social (friends only) — P2 / P3

| Feature | What it does | Spec | Priority |
|---|---|---|---|
| Friends | Search by username or invite link. Friendship is mutual. Users can block. | US11, FR-100 | P2 |
| Friends' feed | Chronological feed of sessions friends chose to share. Needs a connection. | FR-103, FR-124 | P2 |
| Likes and comments | With notifications to the owner. The owner can delete any comment on their session. | FR-104 | P2 |
| Per-item privacy | Sessions, plans and each photo are private until shared. The gym name can be hidden. | FR-101, FR-108 | P2 |
| Share and copy plans | Friends copy a plan as their own independent copy, credited "Copied from @friend". | US12, FR-105 | P2 |
| Gym buddies | Tag friends in a session. When they accept, they get the same exercises with empty sets to fill in. | US14, FR-106 | P3 |
| No leaderboards | No rankings or comparisons between users anywhere. | FR-107 | — |

### 2.11 Other — P3

| Feature | What it does | Spec |
|---|---|---|
| Daily nutrition | Optional calories, protein, carbs, fat and a note, typed by hand. Always private. | US15, FR-111 |
| Data export | All data as CSV (one row per set) and JSON, through the system share sheet. | US16, FR-130 |

### 2.12 Offline and sync (applies to everything)

| Feature | What it does | Spec |
|---|---|---|
| Offline-first | Logging, plans, calendar, progression and library search all work with no connection. | FR-120 |
| Automatic sync | Changes sync when online, with a visible sync status. | FR-121 |
| Photo queue | Photos taken offline upload later, with retries. | FR-122 |
| Safe conflicts | Last write wins per row, and deletes are soft, so a set is never lost silently. | FR-123 |

### 2.13 Not in v1

Public community or profiles, leaderboards and challenges, a rest timer, food database or barcode scanning, AI coaching, Apple Health / Google Fit, and a web app.

---

## 3. Tech stack

The reasons behind each choice are in `architecture.md` §2 and §9. Versions are the ones in the repo's `package.json` files today. Rows marked *planned* are chosen but not installed yet.

### 3.1 Mobile app (`apps/mobile`)

| Layer | Choice | Version |
|---|---|---|
| Framework | React Native + Expo (development builds), TypeScript | RN 0.88, Expo SDK 58, React 19.3 |
| Navigation | Expo Router (file-based routes, deep links) | 58 |
| Local database and sync | PowerSync (SQLite on the phone) | *planned* |
| Online-only data (feed, comments) | TanStack Query | *planned* |
| UI state | Zustand | *planned* |
| Forms and validation | React Hook Form + Zod | *planned* |
| Charts | Victory Native or another Skia-based library (final pick during design) | *planned* |
| Body heatmap | `react-native-svg` with a custom front/back body SVG | *planned* |
| Images | `expo-image-picker`, `expo-image-manipulator`, `expo-image` | *planned* |
| Builds and updates | EAS Build and EAS Update. Android first, through Google Play internal testing. | — |

### 3.2 Backend

| Layer | Choice | Version |
|---|---|---|
| Database | Supabase Postgres with row-level security on every table | Supabase CLI 2.122 |
| Auth | Supabase Auth (email, Google, Apple) | — |
| File storage | Supabase Storage, private buckets with signed URLs | — |
| Multi-step social actions | Postgres functions (RPCs) | — |
| Sync service | PowerSync Sync Streams, run locally in Docker | — |
| Server jobs | NestJS (wger import, push notifications, account cleanup) | NestJS 12 |
| Push notifications | Expo Push service | *planned* |
| Exercise data | wger, imported into our database rather than called live | — |

### 3.3 Shared code and tooling

| Area | Choice | Version |
|---|---|---|
| Language | TypeScript, `strict` mode | 6.0 |
| Shared logic | `packages/shared`: units, PRs, volume, recovery, streaks, Zod schemas | — |
| Monorepo | pnpm workspaces + Turborepo | pnpm 12, Turbo 2.11 |
| Runtime | Node.js | 22.13+ |
| Linting and formatting | ESLint 9 + Prettier 3 | — |
| Commits | Conventional Commits, checked by Husky + commitlint | — |
| Tests | Jest 30 and Supertest now. React Native Testing Library, Maestro (end-to-end) and pgTAP (RLS) are planned. | — |
| CI | GitHub Actions: typecheck, lint, test on every PR | — |

### 3.4 Environments

| Environment | Setup |
|---|---|
| Local | Supabase CLI stack and PowerSync in Docker |
| Dev | Its own Supabase project and PowerSync instance |
| Prod | Its own Supabase project and PowerSync instance, for Whi and friends |
