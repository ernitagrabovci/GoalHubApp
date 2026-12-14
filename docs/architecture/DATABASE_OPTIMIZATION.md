# GoalHub — Role-Based Database Optimization

Status: design document, 2026-12-14. Companion to
`docs/architecture/SYSTEM_ARCHITECTURE.md`. Scope: the GoalHub Laravel API
database (`C:\Users\PC\GoalHub`).

All findings below come from the migrations, models and controllers in the
repository. Query plans were not run against production data, so each
recommendation names the exact table and code path so it can be verified
with `EXPLAIN` before applying.

---

## 1. Goals

1. Every list/dashboard query for a role (admin, trainer, player, parent,
   financier) is served by an index-supported, club-scoped query with no N+1
   loops.
2. Multi-tenant isolation (`club_id`) is enforced in one place, not by joining
   through `teams` on every query.
3. Read-heavy dashboards are cached with explicit invalidation on writes.
4. Growth tables (attendance, fees, stats, messages, notifications) stay fast
   at 100k–1M rows per club-season.

---

## 2. Current schema map

| Table | Key columns / FKs | Growth | Indexes today |
| --- | --- | --- | --- |
| `clubs` | `user_id`, `subscription_*`, `seats_extra`, fee settings | slow | PK |
| `users` | `role`, `club_id`, `team_id`, `is_active`, `email` uniq, `google_id` uniq | medium | FK, unique |
| `teams` | `club_id`, `trainer_id`, `assistant_trainer_id` | slow | FK |
| `players` | `user_id`, `team_id`, `health_status`, `position` | medium | `[team_id, health_status]`, `team_id` |
| `trainings` | `team_id`, `trainer_id`, `scheduled_at`, `attendance_finalized` | high | `[team_id, scheduled_at]` |
| `training_attendance` | `training_id`, `player_id`, `status` | very high | uniq `[training_id, player_id]`, `[player_id, status]` |
| `matches` | `team_id`, `status`, `scheduled_at`, `competition`, `goals_for/against` | medium | **no composite** |
| `match_player_stats` | `match_id`, `player_id`, goals/assists/minutes/cards/rating | high | uniq `[match_id, player_id]` |
| `match_lineups` | `match_id`, `player_id`, `type`, `position`, `order` | medium | uniq `[match_id, player_id]` |
| `player_ratings` | `player_id`, `trainer_id`, five category scores, `average`, `rated_at`, `context_type/id` | high | **no composite** |
| `membership_fees` | `player_id`, `status`, `month`, `due_date`, `paid_at`, `amount` | very high | `[player_id, status, due_date]` |
| `injuries` | `player_id`, `status`, `injury_date`, `expected_return`, `recovered_at` | medium | **no composite** |
| `messages` | `sender_id`, `receiver_id`, `team_id`, `group_id`, `is_read` | very high | `[sender_id, receiver_id, id]`, `[receiver_id, sender_id, id]`, `[receiver_id, is_read]` |
| `notifications` | `user_id`, `is_read`, `type` | very high | `[user_id, is_read]` |
| `message_groups` / `group_members` | `trainer_id`, `team_id`, `created_by` | low | FK |
| `parent_player` | `parent_id`, `player_id` | low | FK/unique |
| `drills` | `trainer_id`, category/duration/petitions, Fabric `data` JSON, `is_shared` | medium | FK |
| `tactical_scenes` | `trainer_id`, `data` JSON, `ai_analysis`, `vulnerability_scan`, `is_shared` | medium | FK |
| `knowledge_units` / `knowledge_unit_terms` | football knowledge base for prompt RAG | seeded | — |

The latest index migrations are `2026_03_28_173759_add_performance_indexes.php`
and `2026_08_04_000001_add_conversation_indexes_to_messages_table.php`.

---

## 3. Access patterns by role (what must be fast)

| Role | Primary reads | Filters / ordering | Tables hit |
| --- | --- | --- | --- |
| `administrator` | club dashboard counters, players, teams, users, matches, fees, injuries, reports | `club_id` (via team), status, upcoming/recent date | players, matches, trainings, membership_fees, injuries, users |
| `trainer` / `assistant_trainer` | squad of own teams, trainings, attendance, matches, lineup, ratings, drills, tactical scenes | `team_id`, `trainer_id`, date/status | trainings, training_attendance, matches, match_lineups, player_ratings, drills |
| `player` | own profile, own stats, own attendance, own fees, own injuries, own matches | `player_id = me` | match_player_stats, training_attendance, membership_fees, injuries |
| `parent` | child summary + child attendance/matches/ratings/fees/injuries/medical | `parent_player` → `player_id` | same as player, plus parent_player |
| `financier` | fee lists, monthly/annual finance reports, payments | `club_id`, `status`, `month`/`due_date` | membership_fees, clubs, expenses/invoices |
| `technical_staff` | read-heavy club/team views | `club_id` | teams, players, matches, trainings |

All role-scoped list queries should resolve `club_id` from the authenticated
user once and then filter directly by indexed `club_id` columns.

---

## 4. Optimization opportunities (prioritized)

### P1 — High impact, low risk

1. **Denormalize `club_id` onto club-owned child tables.**
   `players`, `trainings`, `matches`, `injuries`, `membership_fees` are
   currently scoped with `whereHas('team')` (`scopeForClub` in the models),
   which forces a join through `teams` on every list query and blocks
   composite indexes on `club_id`.
   Add nullable `club_id` (FK) to those tables, backfill from `teams.club_id`,
   keep it in sync on team reassignment. Then live indexes can be:
   - `players(club_id, team_id)`
   - `trainings(club_id, scheduled_at)`
   - `matches(club_id, status, scheduled_at)`
   - `injuries(club_id, status, injury_date)`
   - `membership_fees(club_id, status, due_date)`

2. **Add missing composite indexes** (verify with `EXPLAIN` first):
   - `matches(team_id, status, scheduled_at)` — `Api\MatchApiController::index`,
     `Trainer\DashboardController`.
   - `injuries(player_id, status)` — trainer dashboard open-problem queries.
   - `player_ratings(player_id, rated_at)` — "latest rating" lookups.
   - `training_attendance(player_id, status, training_id)` — attendance-rate
     aggregates for player/parent dashboards.
   - Optional: `membership_fees(player_id, status, month)` if monthly fee
     lookups dominate.

3. **Remove N+1 aggregate loops in reports.**
   `Api\ReportApiController::players` loops over every player and runs two
   aggregate queries plus loads full rating history; `Admin\ReportController`
   repeats the pattern for players and team attendance. Replace with grouped
   aggregates (`GROUP BY player_id`) or correlated subselects, following the
   `Admin\DashboardController` approach.

4. **Paginate unbounded lists.**
   `ReportApiController::players/matches/finance`, `Admin\ReportController::matches`,
   `Api\TeamApiController::index` use `->get()`. Move to `->paginate()` (or a
   hard cap) so response size and query time stay bounded. The mobile app
   already consumes `Paginated<T>` from other endpoints.

### P2 — Caching and counters

5. **Cache `Club::memberIds()` per club.**
   It runs six queries and is called by `User::scopeForClub`,
   `UserApiController::index`, `MessageService::allowedContacts` and seat
   checks. Cache with a short TTL and invalidate on membership writes.

6. **Collapse finance report queries.**
   `FinanceApiController::reports` executes 36+ fee aggregate queries
   (12 months × 3 metrics) plus season totals. Replace with one
   `GROUP BY YEAR(due_date), MONTH(due_date)` query and compute in PHP.

7. **Consistent cache invalidation.**
   `finance_dashboard` is invalidated from fee writes, but
   `api_v1_club_stats:{id}`, `admin_stats_{id}`, `player_dashboard_{id}` and
   `parent_dashboard_{id}` (300 s `Cache::remember`) are not. Add a single
   `DashboardCache::forgetClub($clubId)` / `forgetPlayer($playerId)` helper
   called from a model observer on attendance, fee, match, injury and rating
   writes.

8. **Keep denormalized counters in sync.**
   `players.health_status` already acts as a cached medical counter and is
   updated by injury writes. Extend the same pattern only where it pays off —
   e.g. cached season aggregates per player/team rebuilt by a queued job —
   rather than computing `withCount` live on every dashboard load.

### P3 — Multi-tenant and security hardening

9. **Enforce club scoping in one trait/policy.**
   Replace ad-hoc `whereHas('team')` and controller checks with a
   `BelongsToClub` trait + `ClubScope` global scope where appropriate, and a
   `ClubPolicy` for writes. This matches the backend rules in
   `SYSTEM_ARCHITECTURE.md §2.2`.

10. **Role-filtered queries at the Resource layer.**
    A player or parent request must never fetch medical or salary columns of
    other players. Enforce column selection in the query/Resource, not only in
    the view.

11. **Verify `expenses` / `invoices` club scoping.**
    Both tables currently lack `club_id`; confirm how the admin finance
    controller scopes them and add `club_id` if the join chain is fragile.

---

## 5. Example migration sketch

```php
// database/migrations/xxxx_add_club_scope_and_composites.php
Schema::table('players', function (Blueprint $t) {
    $t->foreignId('club_id')->nullable()->after('team_id')->constrained()->nullOnDelete();
});

// after backfilling club_id from teams.club_id:
Schema::table('players', function (Blueprint $t) {
    $t->index(['club_id', 'team_id']);
});
Schema::table('matches', function (Blueprint $t) {
    $t->index(['club_id', 'status', 'scheduled_at']);
    $t->index(['team_id', 'status', 'scheduled_at']);
});
Schema::table('injuries', function (Blueprint $t) {
    $t->index(['club_id', 'status', 'injury_date']);
    $t->index(['player_id', 'status']);
});
Schema::table('player_ratings', function (Blueprint $t) {
    $t->index(['player_id', 'rated_at']);
});
Schema::table('membership_fees', function (Blueprint $t) {
    $t->index(['club_id', 'status', 'due_date']);
});
```

Backfill in a queued command (`players:backfill-club`, `matches:backfill-club`,
etc.) so large tables are updated in chunks and indexes are added after.

---

## 6. Suggested measurement

Before/after each phase, on a staging copy of production data:

- `EXPLAIN ANALYZE` on the top 10 dashboard/list queries.
- Query count per screen load (Laravel Debugbar or a temporary middleware
  counting DB queries for the v1 endpoints).
- `p95` response time for `GET /api/v1/dashboard/stats`,
  `/players`, `/matches`, `/trainings`, `/finance/reports`, `/injuries`,
  `/reports/players`.
- Row counts of growth tables so the review is repeated each season.

Acceptance for the phase: no screen exceeds ~10 queries on first load, all
list endpoints paginate, and the composite indexes appear in the query plans.
