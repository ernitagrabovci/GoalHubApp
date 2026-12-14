# GoalHub — Market Research

Status: working market-research document, 2026-12-14. Prepared for the MINTI
TIK grant deliverables and GoalHub's commercial planning. Figures marked
**(estimate)** are working assumptions to validate with primary research;
third-party figures are cited in §12.

---

## 1. Executive summary

GoalHub is a mobile-first club management platform for amateur and youth
football clubs, combining role-based operations (administration, training,
matches, medical, finance, parent portal) with an AI tactical/drill assistant
and a computer-vision (CV) video module.

- The adjacent **sports management software** market is large and growing
  double-digit: one 2025 estimate puts overall spending at **USD 10.5B
  (2025) → USD 37.9B (2035), 13.7% CAGR**, with sports clubs the largest buyer
  group (~36% of 2025 value) (Strategic Revenue Insights). Narrower
  "sports club management software" estimates are much smaller
  (~CNY 1.7–5.3B / ≈USD 0.25–0.75B in 2025) with ~5–6% CAGR
  (QYResearch / YH Research).
- The **youth/parent team-app segment** is freemium-dominated and
  moderately consolidated: TeamSnap, SportsEngine, Stack Sports, LeagueApps,
  Heja, Spond and SportEasy lead, with 200+ regional players and a long tail
  in non-English markets.
- **Whitespace for GoalHub**: full club back-office + roles + Albanian
  language + AI tactical board/drill generator + CV video analysis in one
  app, aimed at Kosovo, Albanian-speaking Balkans and diaspora clubs — a
  region underserved by English/French/Nordic-first incumbents.
- Grant-relevant commercial target: **MRR €5,000**. At an assumed blended
  ARPU of €30–€40/club/month, that is roughly **125–170 paying clubs**, which
  is a realistic early share of Kosovo's and Albania's amateur/youth club
  base **(estimate — validate club counts with FFK/FSHF registers)**.

---

## 2. Problem

Amateur and youth clubs run on WhatsApp/Viber groups, paper attendance,
Excel fee sheets and free image editors for tactical talk. Coaches lack
affordable video/tactical tooling (incumbents target professional clubs or
English-speaking markets), parents lack visibility (attendance, fees,
injuries, ratings), and administrators juggle users/roles, licences and
payments manually. The result: lost fees, injury risk without load tracking,
low parent engagement, and coaches spending unpaid time on admin.

---

## 3. Market sizing

### 3.1 Top-down context

| Scope | 2025 size | Forecast | Source note |
| --- | --- | --- | --- |
| Sports management software (broad) | USD 10.50B | USD 37.91B by 2035, 13.7% CAGR | Strategic Revenue Insights; clubs = 36% of 2025 value (~USD 3.78B) |
| Sports club management software (narrow) | CNY 1.7–1.8B (~USD 0.24–0.25B) | ~CNY 2.6–2.7B by 2032, ~5.6–5.9% CAGR | QYResearch / YH Research |
| Sports club management software (broad definition) | CNY 5.3B (~USD 0.75B) | CNY 7.8B by 2032, 5.3% CAGR | YH Research separate report |
| Sports parent management app | USD 1.8B | 11.2% CAGR (US) through 2034 | Dataintelo (single vendor report) |
| Sports coaching platforms (adjacent) | USD 4.2B | USD 9.8B by 2034, 9.8% CAGR | secondary citation in search results |

Definitions differ widely; treat these as directional. A soccer-specific
figure is not isolated by these sources.

### 3.2 Bottom-up for GoalHub (working model)

Assumptions **(estimate — verify with federations and direct outreach)**:

- Kosovo: ~200–400 amateur/youth clubs and academies; Albania: ~500–900;
  North Macedonia and diaspora clubs (Germany, Switzerland, Austria) add
  several hundred Albanian-speaking clubs.
- Serviceable initial region (Kosovo + Albanian clubs + diaspora):
  **~800–1,500 clubs**.
- Digital-ready early adopters (smartphone, willingness to pay a small
  monthly fee): **10–20%** → 80–300 clubs.
- Pricing assumption: €19–€49/club/month depending on plan and seats.

| Scenario | Paying clubs | ARPU | MRR |
| --- | --- | --- | --- |
| Conservative (Kosovo + early Albanian clubs) | 60 | €25 | €1,500 |
| Grant target | 125–170 | €30–€40 | **€5,000** |
| Expanded (regional + diaspora) | 400 | €30 | €12,000 |

This gives a concrete path to the €5k MRR grant KPI without assuming rapid
international expansion.

---

## 4. Target customers and segments

| Segment | Buyer / user | Pain | GoalHub value |
| --- | --- | --- | --- |
| Youth academies & amateur clubs | Club president / administrator | Fees, licences, attendance, communication, multiple roles | Club admin + roles, payments, notifications |
| Coaches / technical staff | Trainer / assistant | Session planning, lineups, ratings, drills | Tactical board, AI drill generation, match/lineup, ratings |
| Players | Player | Visibility of stats, schedule, feedback | Player app: attendance, stats, ratings, injuries |
| Parents | Parent/guardian | Child safety, fees, schedule | Parent portal: child summary, attendance, fees, medical |
| Financiers / treasurers | Financier | Collection tracking, monthly reporting | Fee management, reports |
| Federations / leagues (future) | Association staff | Club digitisation, standard reporting | Licensing, aggregated analytics (post-Series A scope) |

Priority for 2027: **Kosovo youth academies and amateur clubs**, then
Albania, North Macedonia and Albanian diaspora clubs; English language
already supported for wider Balkans/Europe.

---

## 5. Competitive landscape

| Competitor | Base / focus | Strengths | Gaps GoalHub exploits |
| --- | --- | --- | --- |
| **TeamSnap** (US) | Market leader, 25M+ users, 195 countries | Scheduling, RSVP, payments, messaging; TeamSnap ONE for clubs/leagues | English-first, light on football-specific tactical/medical/finance depth; no Albanian |
| **SportsEngine** (US, NBC Sports) | Leagues/federations, registration & payments | Deep governing-body integrations | US-centric; heavy club/league admin, less coach/player tools |
| **Stack Sports** (US) | Enterprise NGB/league portfolio | Scale, enterprise sales | Not aimed at small Balkan clubs |
| **LeagueApps** (US) | League admin, registration/finance | Finance and brackets | US rec-league focus |
| **Heja** (SE) | Parent communication, mobile-first, GDPR-native | Simple, multilingual | Communication-first; limited ops/AI/tactical |
| **Spond** (NO) | Free core, European adoption | Strong freemium, community-led | Light feature depth, no AI tactical/CV, not Albanian-localised |
| **SportEasy** (FR) | Amateur football/basketball/rugby | Free up to 30 members; Club tier ~€9.99/mo (~€5.75/mo annual) | French/European-first; limited AI, no role-based finance/medical suite |
| **360Player / Sportlyzer / Teamer / etc.** | Regional team/club apps | Niche features | Fragmented; no integrated AI CV + tactical board |
| **Hudl / Veo / Pixellot / Wyscout** | Video analysis & scouting | Best-in-class video/CV, data | Expensive hardware/subscriptions, professional/semi-pro focus; not club admin |
| **Coachbetter** (CH, raised $8.2M seed per TAMradar) | Grassroots football coaching platform | Coaching content/planning | Another funded coaching-first player — validates football niche; opportunity for integrated club ops + CV in local language |
| **Pen-and-paper, WhatsApp/Viber, Excel** | Status quo | Free, familiar | Where most local clubs start — GoalHub must be mobile-simple and cheap |

**Implication**: GoalHub should not compete head-on with global scheduling
apps on breadth, nor with Hudl/Veo on professional video hardware. It wins
where football-specific club operations + AI coaching + local language meet.

---

## 6. Positioning and differentiation

1. **All-in-one role-based suite** — admin, trainer, player, parent,
   financier views over one club database (see `SYSTEM_ARCHITECTURE.md`).
2. **Football-native AI** — tactical board + AI drill/scene generation
   grounded in a football knowledge base; planned AI CV module (video →
   events/tracking) at grassroots-friendly pricing.
3. **Local-first** — Albanian/Sqip UI with English, Kosovo/regional club
   workflows and currency/copy conventions.
4. **Mobile-first with real operations depth** — not just chat/scheduling:
   fees, medical/injuries, lineups, attendance, ratings.
5. **Privacy and parent trust** — role-scoped access, club isolation,
   GDPR-aligned data handling.

---

## 7. Pricing benchmark and model

Observed market patterns (see §12 sources):

- Freemium is the norm, often capped by member count (SportEasy free up to
  30 members; premium ~€9.99/mo or ~€5.75/mo annual; Heja Pro from ~$8.33/mo,
  Pro Max ~$18.99/mo; TeamSnap tiers roughly €5–20/team/month).
- Club/league platforms increasingly charge setup + percentage of payments.
- GoalHub already runs **Paddle** for checkout, which supports global
  billing, tax and webhooks.

Proposed model for Kosovo/Balkans **(estimate)**:

| Plan | Price (indicative) | Target | Includes |
| --- | --- | --- | --- |
| Starter / Trial | Free limited trial or club-size cap | Small clubs evaluating | Core admin, limited teams |
| Club | €19–€29/mo per club | Small amateur/youth club | Roles, teams, attendance, matches, basic finance |
| Pro | €49–€79/mo per club | Academies with multiple teams/coaches | Tactical board, AI drill generation, CV credits, reports |
| Academy/Federation | Quote | Large academies/associations | Multi-team, API/reporting, onboarding |

Blended €30–€40 ARPU keeps the €5k MRR target reachable with 125–170 clubs.

---

## 8. Go-to-market plan

1. **Beachhead**: Kosovo youth academies and amateur clubs (founder network,
   FFK youth leagues, football camps).
2. **Proof**: 10–20 pilot clubs — measure parent engagement, fee collection
   improvement, coach usage of tactical/AI features; produce case studies
   and grant reporting evidence.
3. **Expansion**: Albanian clubs and North Macedonian clubs; Albanian
   diaspora clubs in DACH (payment capability and German-speaking parents).
4. **Channels**: direct founder-led sales, club president referrals,
   federation/youth-league partnerships, coach-community content (AI drill
   tips, tactical board demos), social proof in local football media.
5. **Product-led hook**: free trial via Google sign-in + in-app checkout
   (already implemented with Paddle), parent invitations drive user growth
   inside a club.

---

## 9. Grant alignment (MINTI TIK)

| Commitment | 2027 target | Market/product lever |
| --- | --- | --- |
| Revenue / traction | **MRR €5,000** | 125–170 paying clubs at blended €30–€40 ARPU |
| Funding | **€120k raise** | Traction evidence from pilots + regional expansion story |
| AI CV module | Shipped MVP | Video analysis pipeline (`AI_DATA_PIPELINES.md`) |
| Tactical board / drills | Built and used | Existing web board in app + AI generator + drill library |
| Users / clubs | Growth KPI | Parent/player invitations per club; regional expansion |
| Jobs | **2 jobs** | Coaching/sales + engineering/data roles |
| Market research | This document | Validated with primary interviews (§10) |

---

## 10. Validation plan (next 60–90 days)

- **Club register count**: obtain club/youth-team counts from FFK and FSHF
  (or football association public registers).
- **20–30 structured interviews** (club presidents, coaches, treasurers,
  parents) covering current tools, willingness to pay, must-have features,
  and language.
- **Pricing test**: present 3 pricing options (€19/€29/€49) and measure
  intent; validate with 5–10 paid pilots rather than stated intent alone.
- **Competitive teardown**: trial SportEasy/Spond/Heja for one club; note
  onboarding friction and missing football ops.
- **Win/loss log**: track why clubs adopt or decline, feeding positioning.

---

## 11. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Low willingness to pay in Kosovo | Keep entry tier low, emphasise fee-collection ROI, annual discounts |
| Incumbents add localisation | Compete on football-specific depth + AI CV + local support |
| AI CV cost/hardware | Start with uploaded video batches on cloud GPU; pricing credits per plan |
| Data privacy for minors | GDPR/COPPA-aligned consent flows, pseudonymous ML datasets, role-scoped access |
| Grant timeline slippage | Ship incremental deliverables each quarter; keep traction independent of grant milestones |
| Single-language scale ceiling | English already supported; expand to Albania/N. Macedonia/diaspora first |

---

## 12. Sources

- [Sports Management Software: Payments Are the Moat](https://strategicrevenueinsights.com/thought-leadership/sports-management-software-market) — broad sports management software market size/segments (USD 10.5B 2025 → 37.91B 2035, 13.7% CAGR; clubs 36%).
- [QYResearch — Sports Club Management System](https://www.qyresearch.co.jp/reports/1442715/sports-club-management-system) and [Sports Club Management Software](https://www.qyresearch.co.jp/reports/1442649/sports-club-management-software) — narrower sports club management software estimates (~CNY 1.7B 2025, 5.9% CAGR).
- [YH Research — Sports Club Management Software reports](https://dxpress.gelonghui.com/p/7504575) and [2026–2032 outlook](https://dxpress.gelonghui.com/p/7468611) — alternate definitions (~CNY 5.3B 2025, 5.3% CAGR).
- [Dataintelo — Sports Parent Management App Market](https://dataintelo.com/report/sports-parent-management-app-market) — parent-management app sizing and competitive overview.
- [Koach — Team app cost comparison: Spond, TeamSnap, Heja, SportEasy](https://www.koachvolleyball.com/guides/team-app-cost-comparison) — pricing benchmarks.
- [CB Insights — SportEasy competitors](https://www.cbinsights.com/company/sporteasy/alternatives-competitors) — competitive set.
- [Lilach Bullock — Spond alternatives](https://www.lilachbullock.com/spond-alternatives/) — team/club app comparison.
- [TAMradar — Coachbetter raises $8.2M seed](https://www.tamradar.com/funding-rounds/coachbetter-seed-8-2m) — grassroots football platform funding signal.
- [Stringers — 体育俱乐部管理](https://stringers.io/dir/d427.html) — third-party app revenue/download estimates (rough, directional).

Note: several market-size figures come from commercial research summaries and
conflict by definition; they are included for directional context, not as
audited facts. Claim-level validation is scheduled in §10.
