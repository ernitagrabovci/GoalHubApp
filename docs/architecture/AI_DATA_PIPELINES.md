# GoalHub — Data Pipelines for the Future AI Model

Status: design document, 2026-12-14. Companion to
`docs/architecture/SYSTEM_ARCHITECTURE.md` and
`docs/architecture/DATABASE_OPTIMIZATION.md`. Scope: GoalHub Laravel API
(`C:\Users\PC\GoalHub`), mobile app (`C:\Users\PC\GoalHubApp`), and the Python
vision tools under `tools/vision/`.

---

## 1. Goal and grant alignment

GoalHub already uses an LLM (`DeepSeekService`) for tactical/drill generation
and has a Python computer-vision prototype for video. The next step is a
**repeatable data pipeline** that turns day-to-day club data and coach/player
uploads into versioned datasets and features for:

1. **AI CV module** — video → player/ball tracking, drill recognition, match
   event extraction.
2. **Performance / injury-risk models** — player load, attendance, rating
   trends, injury history.
3. **Tactical assistant** — retrieval + LLM grounded on the club's own drills,
   scenes and knowledge base.
4. **Club operations predictions** — fee collection risk, churn, attendance
   forecasting.

These map directly to the MINTI TIK grant commitments for 2027 (AI CV module,
tactical board/drills, MRR and user KPIs).

---

## 2. Existing building blocks (verified in repo)

| Component | Location | What it does |
| --- | --- | --- |
| LLM client | `app/Services/DeepSeekService.php` | OpenAI-compatible chat, JSON repair, truncation handling; usage only logged to `laravel.log` |
| Drill assistant | `app/Services/DrillPromptAssistant.php`, `EventSchemaService`, `EventBuilderService`, `DrillBoardCheckService` | builds prompts, validates LLM drill events, converts to board data |
| Knowledge retrieval | `app/Services/KnowledgeBase.php` | keyword/normalised retrieval over `knowledge_units` + `knowledge_unit_terms` (RAG-lite) |
| Drill/tactical persistence | `drills`, `tactical_scenes` tables; `Trainer\DrillController`, `Trainer\TacticalController`, `Api\TacticalApiController` | stores board JSON (`data`), `ai_analysis`, `vulnerability_scan`, `is_shared` |
| Vision prototype | `tools/vision/*.py` | ball detection/training, video → drill import (`DrillController::importVideo`) |
| Queue / scheduler | `routes/console.php` (`fees:update-statuses` daily), `tactical:generate` command; `QUEUE_CONNECTION=database` configured, **no jobs/listeners/observers yet** | infrastructure exists but is largely unused |
| Payments webhook | `PaddleWebhookController` (HMAC verified) | updates `clubs.subscription_*`; events logged, not persisted |
| Reporting API | `/api/v1/reports/players|matches|finance|activity`, `/dashboard/stats`, `/players/stats`, `/trainings/stats`, `/teams/stats` | aggregated JSON for dashboards (no exports yet) |
| Mobile models | `lib/tactical/*` (`BoardDoc`, phases, movements, serialization), `lib/api/*` | client-side board document model and typed API adapters |

What is missing for AI: no persisted LLM call/prompt log, no dataset
snapshots, no feature store, no event/queue ingestion, no model registry or
evaluation loop, and no external data store for CV artefacts.

---

## 3. Source datasets

| Dataset | Tables | Key fields | Cadence | AI use |
| --- | --- | --- | --- | --- |
| Match results | `matches` | `team_id`, `scheduled_at`, `competition`, `venue`, `goals_for/against`, `status` | per match | team strength, schedule features |
| Player match stats | `match_player_stats` | `match_id`, `player_id`, goals, assists, minutes, cards, rating | per match | performance trends, CV validation labels |
| Lineups | `match_lineups` | `match_id`, `player_id`, `type`, `position`, `order` | per match | position history, tactical context |
| Coach ratings | `player_ratings` | `player_id`, `trainer_id`, five category scores, `average`, `rated_at`, `context_type/id` | per session/period | supervised performance target |
| Attendance | `training_attendance` + `trainings` | player status, reason, confirmation; training type/field/duration/`scheduled_at` | per session | load, dropout/churn, injury context |
| Injuries | `injuries` | type, `occurred_during`, dates, `expected_return`, `recovered_at`, `status`, treatment | on event | injury-risk model, return-to-play |
| Fees | `membership_fees` | `month`, `amount`, `discount`, `due_date`, `paid_at`, `status`, method | monthly | payment risk / club finance forecasting |
| Tactical boards | `tactical_scenes`, `drills` | Fabric/board `data` JSON, category/duration/repetitions, rules, coaching points, `ai_analysis`, `vulnerability_scan`, `is_shared` | per save | tactical retrieval, drill recommendation |
| Video / CV | uploaded videos + `tools/vision` outputs | frames, detections, tracks | per upload | CV module training/inference |
| Messages / notifications | `messages`, `notifications` | sender/receiver/group, `is_read`, type | event-driven | engagement features only (privacy-sensitive) |
| Knowledge base | `knowledge_units`, `knowledge_unit_terms` | football concepts/terms | seeded/edited | RAG grounding for generation |

---

## 4. Target pipeline architecture

```
Sources (Laravel DB, video uploads, Paddle webhooks, app events)
        │
        ▼
Ingestion (Laravel queued jobs + scheduler + webhooks)
  - domain events / model observers emit outbox rows
  - nightly snapshot + incremental change capture
  - video uploads queued to vision workers
        │
        ▼
Raw / bronze layer  (append-only, immutable)
  - analytics.* tables or object storage Parquet:
    fact_match_player_stat, fact_attendance, fact_rating, fact_injury,
    fact_fee, dim_player, dim_team, dim_match, dim_date
  - llm_calls (prompt, model, tokens, cost, latency, outcome)
  - video_jobs (source, status, detector/version, output ref)
        │
        ▼
Transformation (dbt / Python workers, scheduled)
  - cleaning: dedupe, type casts, club/role scoping, PII separation
  - feature engineering → feature tables (SQL or feature store)
  - dataset versioning (snapshot_id, as-of date, model version)
        │
        ▼
Serving layer
  - feature store / materialised tables for online inference (Laravel API)
  - offline dataset export for training (object storage)
  - model registry + evaluation reports
        │
        ▼
Models & applications
  - CV: player/ball detection, tracking, event extraction, drill recognition
  - tabular: injury-risk, performance trend, attendance/churn, fee collection
  - LLM/RAG: tactical and drill generation grounded on club data
```

The Laravel app stays the system of record. Pipelines read from it (or a
replica) and write predictions back through explicit tables/endpoints; they
never write business tables directly.

---

## 5. Ingestion design

### 5.1 Event capture without refactoring everything at once

- Add an `outbox_events` table (`id`, `club_id`, `aggregate_type`,
  `aggregate_id`, `event_type`, `payload` JSON, `occurred_at`, `processed_at`).
- Start with model observers on the high-value aggregates: `Match`,
  `MatchPlayerStat`, `TrainingAttendance`, `PlayerRating`, `Injury`,
  `MembershipFee`, `Drill`, `TacticalScene`.
- A scheduled job (`pipeline:dispatch-outbox`, every minute or via queue)
  turns outbox rows into queued transformation jobs. This avoids tight
  coupling and gives replayability.

### 5.2 Batch snapshots

- Nightly job per club takes an as-of snapshot of current state (players,
  teams, contracts) and appends changed facts since the last watermark.
- Watermarks stored in a `pipeline_checkpoints` table (`pipeline`,
  `club_id`, `last_processed_at/id`).

### 5.3 Video/CV ingestion

- Mobile/web upload creates a `video_analysis_jobs` row
  (`club_id`, `match_id?`, `drill_id?`, `upload_path`, `status`,
  `pipeline_version`).
- Python workers (`tools/vision`) pull queued jobs, run detection/tracking,
  write artefacts (JSON tracks, thumbnails, clips) to object storage and
  result metadata to DB. A `pipeline_version` field versions the detector
  and allows reprocessing.
- Do not stream raw video through Laravel; store in object storage and pass
  signed URLs.

### 5.4 LLM telemetry

- Persist every `DeepSeekService` call into `llm_calls` (`club_id`, `user_id`,
  `feature`, `model`, `prompt_version`, `prompt_tokens`, `completion_tokens`,
  `latency_ms`, `status`, `error`, `created_at`). Needed for cost control,
  quality evaluation and fine-tuning eligibility.
- Version prompt templates (`prompt_key`, `prompt_version`) so output changes
  can be attributed.

---

## 6. Feature and dataset design

### 6.1 Core features (player-week grain)

| Feature group | Example features | Source |
| --- | --- | --- |
| Availability | trainings scheduled/attended, attendance %, absences with reason, days since last absence | trainings, training_attendance |
| Load | minutes played (7/28-day rolling), sessions per week, minutes per session, matches per 7 days | match_player_stats, trainings |
| Performance | rolling avg rating, goals+assists per 90, coach category averages, trend slope | match_player_stats, player_ratings |
| Medical | open injury flag, days injured (last 90/365), injury count by type, days since return | injuries |
| Context | age, position, team, competition level, season phase | players, teams, matches |
| Club / finance | fee overdue flag, days overdue, payment streak | membership_fees |
| Tactical | #drills/scenes shared, categories covered, board complexity | drills, tactical_scenes |

### 6.2 Dataset rules

- **As-of correctness**: every feature row is computed only from data with
  timestamp ≤ prediction time (`as_of` date) to avoid leakage.
- **Club partitioning**: datasets are partitioned by `club_id`; cross-club
  training is only allowed on anonymised/aggregated data under the grant
  privacy terms.
- **PII separation**: names/emails/phones stay in the operational DB; ML
  datasets use pseudonymous IDs (`player_uuid`), and parent/child data is
  excluded unless explicitly consented.
- **Versioning**: `dataset_version` = `{snapshot_date, pipeline_git_sha,
  feature_schema_version}` stored with each training run.
- **Labels**:
  - injury: next injury within 14/28 days (from `injuries`),
  - performance: next-period average rating (from `player_ratings`),
  - attendance/churn: missed ≥N sessions or inactive player,
  - CV: manual/coach annotations + existing `match_player_stats` as weak labels.

---

## 7. Infrastructure

### 7.1 Near term (grant year 1)

- Use the existing Laravel queue (`database` driver → move to Redis when
  volume grows) for outbox processing and export jobs.
- Add `app/Jobs/` for pipeline triggers and `routes/console.php` schedules:
  `pipeline:dispatch-outbox`, `pipeline:snapshot-nightly`,
  `fees:update-statuses` (already exists), `models:evaluate-weekly`.
- Store analytics tables in the same PostgreSQL/MySQL instance initially
  (separate schema/database), export Parquet to S3-compatible object storage
  for training.
- Python workers under `tools/vision` + a small `tools/pipelines` package
  (pandas/Polars + scikit-learn/LightGBM). Containerise with Docker; deploy to
  a single GPU-capable cloud instance (grant cloud/GPU budget) and scale later.

### 7.2 Medium term

- Feature store: start with materialised SQL views/tables refreshed nightly;
  adopt Feast or a lightweight custom store only when both online (API) and
  offline (training) consumers need the same definitions.
- Experiment tracking (MLflow or Weights & Biases) and a model registry with
  promoted versions per feature.
- API endpoints for inference: `/api/v1/ai/player-insights/{player}`,
  `/api/v1/ai/team-insights/{team}`, `/api/v1/ai/video-analysis` — gated by
  `subscription` middleware and role capability map.

---

## 8. Model lifecycle and evaluation

1. **Experiment** offline on versioned datasets; log metrics and dataset
   version.
2. **Evaluate** with time-based splits (train on past, validate on future
   season/weeks), not random splits.
3. **Shadow**: compute predictions into `prediction_log` without showing them.
4. **Promote** after review; expose via API/feature flags.
5. **Monitor** drift (feature distributions, prediction rates, feedback from
   coaches) and retrain on a schedule or when drift exceeds thresholds.

Success metrics per feature: injury model — precision/recall and calibration
at a usable alert rate; performance model — MAE vs baseline; CV — detection
mAP, tracking MOTA/ID switches, event extraction F1 against annotated clips;
LLM — coach acceptance rate and edit distance on generated drills.

---

## 9. Privacy, consent and security

- GDPR (EU/Kosovo) and child-data care: player and parent/child records are
  sensitive. Collect explicit data-processing consent at club/player
  onboarding; store consent version and timestamp.
- Data minimisation: pipelines exclude names, contact details, free-text
  medical notes from training datasets unless required and approved.
- Access control: service accounts for pipelines with read-only DB replicas;
  encrypted object storage with signed URLs; audit log for dataset exports.
- Club isolation: every pipeline query and artefact path includes `club_id`;
  cross-club aggregate studies require explicit contractual agreement.
- LLM data handling: log prompts/completions with retention policy, redact
  personal data before sending to external providers where possible, and keep
  the provider abstraction in `DeepSeekService` so models can be swapped.

---

## 10. Roadmap (2027 grant year)

| Quarter | Deliverable |
| --- | --- |
| Q1 | Outbox + observers for core aggregates, `llm_calls` logging, nightly snapshots for matches/attendance/ratings/injuries; first as-of dataset |
| Q2 | Feature tables + injury-risk and performance-trend baselines; CV video-job queue wired to `tools/vision`; annotated clip set started |
| Q3 | CV module MVP in app (upload match/drill video → events/tracks summary); tactical RAG over club drills/scenes; inference API endpoints behind subscription gate |
| Q4 | Evaluation report, model registry, retraining cadence, privacy/DLP review, GDPR consent flows; scale GPU jobs as data volume grows |

---

## 11. Open questions to verify in the backend repo

- Whether the production database is MySQL or PostgreSQL (drives JSON/column
  query strategy and analytic exports).
- Where uploaded videos are currently stored and how `DrillController::importVideo`
  hands files to `tools/vision`.
- Whether `knowledge_units` is seeded per club or global (affects RAG
  isolation).
- Real `llm_calls` volume/cost once logging is added, to size provider quotas.
