# Election and contest management

Backend Phase 4: draft/open/close lifecycle, hierarchical geography coverage, contests with explicit contest coverage and participating parties. Candidates, result submissions, public publication, and Super Admin live UI wiring are out of scope.

## Status vocabulary

Election statuses are only:

| Status | Meaning |
| --- | --- |
| `DRAFT` | Structure editable (coverage, contests, parties) |
| `OPEN` | Live for later submission phases; structure locked |
| `CLOSED` | Closed; reopen requires a reason |

There is no `ACTIVE` election status. Party registry status remains `ACTIVE` / `INACTIVE` separately.

## Lifecycle

| Action | Transition | Rules |
| --- | --- | --- |
| Create | → `DRAFT` | Coverage + ≥1 contest + ACTIVE parties validated in one create |
| Structural edits | while `DRAFT` | Coverage replace, contest CRUD, party replace |
| Metadata PATCH | any status | Name / description / election date only |
| Open | `DRAFT` → `OPEN` | Preflight (see below); conditional `UPDATE … WHERE status='DRAFT'` |
| Close | `OPEN` → `CLOSED` | Conditional update; does **not** publish or delete |
| Reopen | `CLOSED` → `OPEN` | Body `{ reason }` min 8 chars; reason stored in audit detail |
| Hard delete | `DRAFT` only | `DELETE … WHERE id=? AND status='DRAFT'`; children cascade |

Concurrent open/close/reopen/delete: if zero rows affected → `409 CONFLICT`.

### Open preflight

1. Valid `election_date` and hierarchical coverage
2. ≥1 contest
3. Every contest has ≥1 participating party, all still `ACTIVE`
4. Every contest’s coverage ⊆ election coverage
5. `constituency_label` contests have non-empty constituency text
6. Contest position/scope rules remain valid against election coverage

## Coverage hierarchy

Election `coverage_level`: `national | regional | state | lga | ward | polling_unit`.

- **national**: zero `election_coverage_items`; stray items rejected
- **regional**: ≥1 known region slug; each must resolve to ≥1 state via `geo_states.region_id`
- **state / lga / ward / polling_unit**: ≥1 item of that geo type only; ids must exist; ancestors must be consistent
- No mixed geo types stored for one election

Contest coverage (`contest_coverage_items`) is **never implicit**. Every contest geo must sit inside the parent election’s resolved set (after expanding regions → states, etc.). Empty contest coverage is allowed when scope does not need extra geos (e.g. national contest under national election).

## Contests and constituency limitation

`election_contests.constituency` is **TEXT nullable** — a display/label only.

There is **no `constituency_id` and no constituency registry** in this phase. For Senate / HoR / State Assembly–style races use `scope_level = constituency_label` plus non-empty `constituency` text. Geographic contest items, when present, must still ⊆ election coverage. A future registry can introduce typed constituency ids without changing stable election/contest UUIDs.

**Enforced** position → `scope_level` mapping (contradictory combinations rejected):

| Position | Required `scope_level` |
| --- | --- |
| President | `national` |
| Governor | `state` |
| Senator | `constituency_label` |
| House of Representatives | `constituency_label` |
| State House of Assembly | `constituency_label` |
| Area Council Chairperson | `lga` |
| Local Government Chairperson | `lga` |
| Councillor | `ward` |

Custom/unmapped positions may use primary scopes (`national|state|lga|ward|constituency_label`). `regional` and `polling_unit` remain schema-compatible intentional exceptions for unmapped positions only.

Contest scope must not be **broader** than the parent election’s `coverage_level` (e.g. a national-scoped contest under a state-level election is rejected).

## Parties

- Assign/replace via `PUT …/contests/:contestId/parties` only while election is `DRAFT`
- New links require `assertPartyAssignable` (`ACTIVE` only)
- `contest_parties` FKs prevent orphaning; parties are soft-deactivated, never hard-deleted
- `GET /parties/:id/participations` joins `contest_parties` → contests → elections (`available: true`)

## API (`/api/v1/elections`)

Auth: mutations `SUPER_ADMIN`; reads any authenticated role.

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/elections` | search, type, status, year, pagination |
| `POST` | `/elections` | Create DRAFT + coverage + contests + parties |
| `GET` | `/elections/:id` | Full detail |
| `PATCH` | `/elections/:id` | Metadata (any status) |
| `PUT` | `/elections/:id/coverage` | DRAFT only |
| `POST` | `/elections/:id/contests` | DRAFT only |
| `PATCH` | `/elections/:id/contests/:contestId` | DRAFT only for structural fields |
| `PUT` | `/elections/:id/contests/:contestId/coverage` | DRAFT; ⊆ election |
| `PUT` | `/elections/:id/contests/:contestId/parties` | DRAFT; ACTIVE parties |
| `DELETE` | `/elections/:id/contests/:contestId` | DRAFT only |
| `POST` | `/elections/:id/open` | Preflight + conditional status |
| `POST` | `/elections/:id/close` | Conditional status |
| `POST` | `/elections/:id/reopen` | `{ reason }` required |
| `DELETE` | `/elections/:id` | Conditional DRAFT delete |

### Notable error codes

| Code | When |
| --- | --- |
| `INVALID_COVERAGE` | Hierarchy / subset / mixed-level failures |
| `ELECTION_NOT_DRAFT` | Structural change while OPEN/CLOSED |
| `ELECTION_NOT_READY` | Open preflight failed |
| `CONFLICT` | Conditional lifecycle/delete lost the race |
| `DUPLICATE_CONTEST_NAME` | Same normalized contest name in one election |
| `VALIDATION_ERROR` | Missing constituency label, Zod failures |

## Audit actions

`election.created` / `updated` / `deleted` / `opened` / `closed` / `reopened` (includes `reason`) / `coverage_replaced`  
`contest.created` / `updated` / `deleted` / `coverage_replaced` / `parties_replaced`

## Atomicity and concurrency

- **Create** and structural child replacements use D1 `batch()` so coverage/contests/parties commit all-or-nothing.
- Lifecycle transitions use conditional `UPDATE … WHERE status = …`; zero rows → `409 CONFLICT`.

## Deletion safety and future submissions

Draft delete uses status-gated SQL plus `ON DELETE CASCADE` from election → coverage/contests → contest coverage/parties (configuration owned by the election).

`contest_parties.party_id` references `political_parties` **without** `ON DELETE CASCADE` so party hard-delete cannot orphan or silently drop contest links (parties are soft-deactivated only).

**Future result-submission tables** must reference election, contest, party, and geography with `ON DELETE RESTRICT` (or equivalent) so historical attribution survives. Result submissions are not implemented in this phase.

## Module layout

`backend/src/modules/elections/`: `coverage.ts`, `contest-scope.ts`, `validation.ts`, `service.ts`, `routes.ts`  
Migration: `0007_elections.sql`
