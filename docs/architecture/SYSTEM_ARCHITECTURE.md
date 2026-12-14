# GoalHub — System Architecture (SOLID / Clean)

Status: design document, 2026-12-14. Scope: GoalHubApp (Expo/React Native)
and the GoalHub Laravel API (`C:\Users\PC\GoalHub`) that serves both the mobile
app and the web SPA.

This document describes the current system, the target Clean/SOLID layering,
and the incremental refactor path. It is the reference for the accompanying
database-optimization and AI data-pipeline designs.

---

## 1. Current-state map

### 1.1 Mobile app (GoalHubApp)

```
app/                 ~87 Expo Router route screens (role variants + shared)
  (tabs)/            home / explore / payments / profile tab shells
  _layout.tsx        root providers, auth + subscription gate
components/
  ui/                primitive kit (AppButton, AnimatedPressable, SurfaceCard)
  dashboard/         role home screens (admin/trainer/player/parent/financier)
  players/ matches/ medical/ finance/ trainings/ tactical-board/ filters/ legal/
lib/
  api/               23 typed endpoint modules + client.ts (fetch, timeout, 402)
  application/       shared use-case hooks (use-api-query: load/error/401/abort)
  domain/            pure rules (date formatting, match outcome) — no RN/fetch
  session.tsx        token + user + club + subscription state (React context)
  theme.tsx, app-theme.ts, responsive.ts, motion.ts, i18n.tsx
  tactical/          board document model, geometry, playback, serialization
```

Observations measured on the current tree:

| Signal | Value |
| --- | --- |
| Route screens | ~87 files under `app/` |
| Largest screens | `perdoruesit.tsx` 2,229 lines; `ndeshjet-trajner.tsx` 1,475; `teams.tsx` 1,442; `njoftimet.tsx` 1,425; `fushat.tsx` 1,402 |
| Largest components | `player-home.tsx` 1,153 lines; `player-form.tsx` 1,144; `admin-home.tsx` 1,082 |
| Data access | `lib/api/*` is already a clean typed adapter, but every screen also owns its own `useEffect` + `AbortController` + `401 → signOut` boilerplate |
| Presentation | Many screens mix domain state, API calls, formatting, and several sub-components in one file |
| Role variants | Separate route files per role (intentional product rule), often duplicating data/form logic of a sibling page |

What is already in good shape and must be preserved:

- `lib/api/client.ts` is a single transport boundary (timeout, JSON parsing,
  `ApiError`, 402 paywall hook, 403 copy).
- `lib/api/types.ts` + `mappers.ts` separate wire shapes from session models.
- `lib/session.tsx` centralizes auth/session; the root layout owns the
  subscription gate (`needsSubscription` / `needsPaymentSetup`).
- Domain-pure helpers exist (`lib/player-position.ts`, `lib/player-status.ts`,
  `lib/finance.ts`, `lib/tactical/*`) and should be the seed of a domain layer.
- Shared UI primitives and theme tokens already exist under `components/ui`
  and `constants/theme.ts`.

### 1.2 Backend (GoalHub Laravel API)

```
routes/api.php                     legacy SPA /api/* + versioned /api/v1/*
app/Http/Controllers/Api/          v1 JSON controllers (Auth 847 lines, Player 565,
                                   Training 331, Tactical 316, Match 287, ...)
app/Http/Controllers/{Admin,Trainer,Player,Finance,Guardian}/  web SPA controllers
app/Http/Controllers/Auth/         web auth controllers
app/Services/                      domain services (DeepSeek, EventBuilder,
                                   Message, Fee, Paddle, Drill*, ...)
app/Models/                        Eloquent models
app/Support/                       shared helpers
database/migrations/               ~60 migrations incl. performance indexes
```

Middleware `auth:sanctum`, `subscription` and `roles:<role>` gate the v1
surface; the web SPA uses session auth + its own role groups. Several v1
controllers are thin, others (`AuthController`, `PlayerApiController`) still
combine validation, business rules, persistence, and response shaping.

---

## 2. Target architecture

Clean Architecture dependency rule: **outer layers depend on inner layers;
inner layers know nothing about outer layers.** SOLID is enforced by keeping
each unit at one reason to change.

```
┌──────────────────────────────────────────────────────────────┐
│ Frameworks & drivers       Expo Router, React Native, fetch   │
├──────────────────────────────────────────────────────────────┤
│ Interface adapters         Screens/components (presentation)  │
│                            API controllers/routes (Laravel)   │
│                            Repositories (implement gateways)  │
├──────────────────────────────────────────────────────────────┤
│ Application / use cases    Feature hooks (mobile)             │
│                            Actions / Services (backend)       │
├──────────────────────────────────────────────────────────────┤
│ Domain                     Entities, value objects, rules     │
│                            (pure TypeScript / PHP, no I/O)    │
└──────────────────────────────────────────────────────────────┘
```

### 2.1 Mobile layering

```
src/
  domain/            pure models + rules, no React Native, no fetch
    player/ match/ training/ membership/ subscription/ role/
      entities.ts    types (Player, Match, Fee, RoleCapability)
      rules.ts       pure functions (resultOf, attendanceRate, canAccess)
  data/
    api/             existing lib/api/* (gateways; one module per aggregate)
    repositories/    interface + fetch implementation per aggregate
    session/         current lib/session.tsx (auth + club + subscription)
  application/       feature hooks / view-models
    players/usePlayers.ts, matches/useMatch(id).ts, ...
      one hook = one use case (load, mutate, expose loading/error/refetch)
  presentation/      screens (thin) + feature components + shared UI kit
    features/players/ components/ hooks-bound-to-view
    components/ui/   existing primitives
  shared/            theme, responsive, motion, i18n, formatting
```

Rules:

- Screens stay as Expo Router entry files under `app/` and only compose
  features. Target: no screen over ~300 lines; no `fetch`/`lib/api` import
  inside a screen that has a feature hook.
- One aggregate = one repository. A screen never calls `request()` directly.
- A feature hook owns an entire use case: `usePlayers()` returns
  `{ data, loading, error, reload, create, update, remove }`. The 401 →
  sign-out and subscription-expired handling move into a shared
  `withAuthHandler` used by the hook layer, not copy-pasted per screen.
- Role variants keep their own route files (product rule) but import the same
  feature hook/component; role differences are props/capability flags, not
  duplicated business logic.
- Domain functions are importable without React Native so they can be unit
  tested and reused by data pipelines.

### 2.2 Backend layering

Keep Laravel's HTTP layer as an adapter:

```
app/Domain/<Aggregate>/         entities/invariants (plain PHP where useful)
app/Actions/<UseCase>.php       single-purpose command/query classes
app/Services/                   orchestration that spans aggregates
app/Http/Controllers/Api/       validate (FormRequest) → action → Resource
app/Http/Requests/Api/          input validation
app/Http/Resources/Api/         response serialization (no DB in resources)
app/Policies/                   role/club ownership authorization
app/Models/                     persistence
```

Rules for v1 endpoints:

1. Authorization in policies/middleware (`roles:*`, `subscription`, club scope),
   never ad-hoc `if ($user->role === ...)` scattered in controllers.
2. Controller methods ≤ ~40 lines: validate, call one Action/Service, return a
   Resource.
3. Business rules (e.g. fee status transitions, match stat derivation, lineup
   validation) live in Actions/Domain, so the web SPA controllers and v1
   controllers can both call them.
4. Every query scoped by `club_id` (multi-tenant isolation) is enforced in a
   single trait/policy, not repeated in each controller.

---

## 3. Role architecture

Roles in the system: `administrator`, `trainer`, `assistant_trainer`,
`player`, `parent` (guardian), `financier`, `technical_staff`.

Shared concerns (every role): profile/account, notifications, messages,
subscription gate.

| Capability | admin | trainer | player | parent | financier |
| --- | --- | --- | --- | --- | --- |
| Club profile/settings | RW | – | – | – | – |
| Teams / seasons / fields | RW | R | – | – | – |
| Players / contracts | RW | R/RW (squad) | own profile R | child R | – |
| Trainings / attendance | RW | RW | own R | child R | – |
| Matches / lineup / results | RW | RW | own R | child R | – |
| Medical / injuries | RW | RW | own R | child R | – |
| Fees / payments / reports | RW | – | own R | child R | RW |
| Users / roles | RW | – | – | – | – |
| Tactical board / library | RW | RW | R | – | – |
| AI tactical generator | RW | RW (subscription) | – | – | – |

Decisions:

- A single `capability` map (domain) is the source of truth; API middleware
  `roles:*` and UI navigation both derive from it.
- Role route files remain, but their bodies delegate to shared features; a
  new role is added by adding a capability set + route shell, not by copying
  screens.
- API responses for a resource are filtered by role at the Resource layer
  (e.g. a player never receives other players' medical fields).

---

## 4. Cross-cutting concerns

- **Errors**: `ApiError` is the app-wide error type. Feature hooks translate
  it once (401 → sign-out, 402 → paywall handler, 403 → permission copy, 422
  → field errors, 0/network → offline copy). Screens render state, not errors.
- **Subscription gate**: owned by root navigator + `lib/subscription-access.ts`;
  no screen re-implements it.
- **Offline/loading**: every async view exposes `loading / empty / error /
  data`; empty states must not use fabricated defaults (enforced in the recent
  sloppiness pass).
- **Performance**: list screens use `FlatList`/pagination where the API is
  paginated (`Paginated<T>`); heavy tables should virtualize once ported to
  feature hooks.
- **Security**: token in `lib/api/token-store.ts`; no card data in app
  (Paddle hosted checkout in WebView); all writes go through v1 endpoints with
  sanctum auth; club scoping server-side.

---

## 5. Incremental refactor roadmap

Safe order — each phase compiles, passes `tsc` + `lint`, and is independently
committable.

### Phase 0 — Guardrails (done/ongoing)
- `npx tsc --noEmit`, `npm run lint` clean after every change.
- Record changes in `docs/ui-redesign/CHANGELOG.md` (or a future
  `docs/engineering/CHANGELOG.md`).

### Phase 1 — Mobile domain + shared utils (low risk, high leverage)
1. Create `lib/domain/` for pure rules currently embedded in screens
   (match verdict/result, attendance rate, date/month formatters, role/capability map).
2. Replace per-screen duplicate month tables and result logic with domain imports.
3. Add pure unit tests for domain functions.

### Phase 2 — Mobile data/application split (highest value)
1. Introduce `useResource` pattern: generic async state (data/loading/error/
   reload/abort) + `useAuthError` handler.
2. Migrate the top duplicated screens first into feature hooks:
   - `players` list + `lojtari`/profile variants (shared `usePlayer`),
   - `ndeshjet*` / `ndeshja*` (shared `useMatches`, `useMatch`),
   - `stervitjet*`, `pagesat*`.
3. Screens shrink to composition; role variants reuse the hooks with role props.
4. Move modal/forms (`match-modals`, `player-form`, `training-form`,
   `register-payment-modal`) into feature folders with explicit props/types.

### Phase 3 — Component decomposition of giant screens
For each screen >800 lines: extract table/list, header, modal, and form
sub-components into `components/<feature>/`; keep screen state minimal.
Start with `perdoruesit.tsx`, `ndeshjet-trajner.tsx`, `teams.tsx`,
`njoftimet.tsx`, `fushat.tsx`, `sezoni.tsx`.

### Phase 4 — Backend SOLID cleanup
1. Extract FormRequests for write endpoints currently validating inline.
2. Extract Actions for multi-step controller logic (match result save,
   lineup publish, fee lifecycle, user role update).
3. Introduce API Resources to stop hand-built arrays.
4. Centralize club-scoping and role checks in policies/traits.
5. Split the 847-line `AuthController` (web + API auth + 2FA + profile) into
   web auth controller, token auth controller, 2FA service adapter, profile
   controller.

### Phase 5 — Database & AI pipelines
See `docs/architecture/DATABASE_OPTIMIZATION.md` and
`docs/architecture/AI_DATA_PIPELINES.md` (same folder).

### Acceptance criteria per phase
- No behavior change on existing screens (manual smoke on admin/trainer/player
  roles in Expo Go).
- `npx tsc --noEmit` and `npm run lint` pass.
- No new duplicated data-fetch effects in route files.

---

## 6. Deliverable index (grant alignment)

| Commitment | Document |
| --- | --- |
| System architecture (SOLID/Clean) | this file |
| Role-based database optimization | `docs/architecture/DATABASE_OPTIMIZATION.md` |
| AI data-pipeline design | `docs/architecture/AI_DATA_PIPELINES.md` |
| Market research | `docs/architecture/MARKET_RESEARCH.md` |
