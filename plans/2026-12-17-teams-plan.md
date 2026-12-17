# Teams, team leads and branch managers: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add teams (one department serving one or more branches), team-lead accounts with a new
`team` data scope, and one read-only manager account per branch.

**Architecture:** A new `teams` resource is copied from `department` through every layer
(routes → handler → service → repository → sqlc). Membership is `employees.team_id`, and the
lead is `users.team_id`. `DataScope` gains `Team(Uuid)`, which narrows employee and team reads.
The rule of one manager per branch is a service check, serialized by an advisory lock on the
branch uuid.

**Tech Stack:**
- Backend: Rust, Loco, axum 0.8, sqlx, and sqlc (`sqlc-gen-rust`), on Postgres 15.
- Frontend: React, antd 6, TanStack Query and vitest.

**Spec:** `docs/specs/2026-12-17-teams-design.md`

## Global Constraints

- Follow `RC_CRM/CLAUDE.md`. For every endpoint:
  - validate in the service via `pkg/validation.rs`;
  - use the `AppError` envelope;
  - soft delete only, with `deleted_at IS NULL` in every read;
  - write an audit row through `service::audit::record` in the same transaction;
  - apply the rate limit and the role guard;
  - put tests in `src/tests`;
  - update `docs/api/*.md`, `api-contract.md` and `assistant_prompt.md`.
- Migration `src/db/migrations/0004_teams.sql`, saved with LF line endings. Never edit 0001–0003.
- After editing SQL, regenerate with `docker compose run --rm sqlc generate`.
- Before committing, both of these must be clean:
  - `docker compose run --rm cargo fmt --check`;
  - `docker compose run --rm cargo clippy --all-targets -- -D warnings`.
- Error messages are English, like the other modules. Screen labels are Vietnamese.
- Branches: `feature/teams` from `develop` in `rc_crm_be` and in `rc_crm_fe`. Merge into
  `develop` with `--no-ff`. Docs are committed by path onto `main` of the docs repo.

## Review Focus

1. **Deleting a branch or department that a team still uses.** Expect 409, not a dangling
   `branch_ids` entry. Covered by Task 6's SQL; checked by a curl call in Task 8.
2. **Moving an employee to another branch outside their team's branches.** Expect 400 naming
   `team_id`. Covered by the test `transfer_out_of_the_teams_branches_needs_a_new_team` in
   Task 4.
3. **A second account with a branch-scope role on the same branch.** Expect 409. Checked by
   curl in Task 8; the pure rule is tested in Task 5.
4. **A team lead asking for `?team_id=<other>` or `GET /employees/:id` of a non-member.**
   Expect 403 or 404. Covered by the `scoped` and `sees` tests in Task 2.
5. **Changing a role that accounts use into or out of the `team` scope.** Expect 409. Covered
   by the `fits_usage` tests in Task 5.

---

### Task 1: Schema and queries

**Files:**
- Create: `src/db/migrations/0004_teams.sql`
- Create: `src/db/queries/teams.sql`
- Modify:
  - `src/db/queries/employees.sql`
  - `src/db/queries/users.sql`
  - `src/db/queries/roles.sql`
  - `src/db/queries/branches.sql`
  - `src/db/queries/departments.sql`
  - `src/db/queries/audit_logs.sql`
  - `src/db/sqlc.rs` (generated)

**Interfaces.** Produces these sqlc structs:
- `ListTeams` and `CountTeams`, with filters `uuid`, `department_uuid`, `branch_uuid`,
  `member_uuid`, `status`, `q`. Row columns:
  - `uuid`, `code`, `name`, `status`, `created_at`, `updated_at`;
  - `department_uuid/code/name`;
  - `branch_uuids uuid[]`, `branch_codes text[]`, `branch_names text[]`, ordered by
    `b.code, b.id`;
  - `lead_uuid/name/email`;
  - `member_count`.
- `CreateTeam :one` and `UpdateTeam :exec`. Both take `branch_uuids uuid[]`. They insert or
  change nothing when the department or any branch is missing, or is inactive and not already
  on the team.
- `DeleteTeam`.
- `TeamInUse(uuid) -> in_use`: a non-terminated member, or a live account with this `team_id`.
- `TeamMembersMisfit(uuid, department_uuid, branch_uuids) -> misfit`.
- Employees:
  - `ListEmployees` and `CountEmployees` gain `team_uuid` as a filter and as columns
    `team_uuid/code/name`;
  - `CreateEmployee` and `UpdateEmployee` take `narg team_uuid`.
- Users:
  - `ListUsers` gains `team_uuid/code/name`;
  - `CreateUser` and `UpdateUser` take `narg team_uuid`;
  - new `TeamLeadOther(team_uuid, narg uuid) -> found`;
  - new `OtherBranchManager(branch_uuid, narg uuid) -> found`.
- `GetRoleUsage` gains `users_without_team`, `users_with_team` and `crowded_branches`.
  `crowded_branches` counts the branches holding two or more live accounts whose role has
  scope `branch` or is this role.
- `ListBranches` gains `manager_uuid/name/email` (via LEFT JOIN LATERAL: the first live account
  of the branch whose live role has scope `branch`).
- `BranchInUse` and `DepartmentInUse` also count non-deleted teams.
- `RecordAudit` knows `teams`.

- [ ] Write the migration as the spec's Data section lists it. Include:
  - the `teams` table;
  - `uq_teams_code` with `WHERE deleted_at IS NULL`;
  - the `set_updated_at` trigger;
  - `employees.team_id` plus `ix_emp_team`;
  - `users.team_id` plus `uq_users_team ON users(team_id) WHERE deleted_at IS NULL AND team_id IS NOT NULL`;
  - `roles_scope_check` replaced by `scope IN ('own','team','branch','all')`;
  - the `team_lead` insert, the `branch_manager` rename guard and the `hr` permission
    additions from the spec.
- [ ] Write the queries, then run `docker compose run --rm sqlc generate`. Expected: exit 0,
  and `src/db/sqlc.rs` has `ListTeamsRow` with `branch_uuids: Vec<uuid::Uuid>`.

### Task 2: Scope and permissions

**Files:**
- Modify:
  - `pkg/entities/auth.rs`
  - `pkg/entities/role.rs`
  - `pkg/entities/permission.rs`
  - `pkg/entities/reference.rs`
- Test: `src/tests/role.rs`

**Interfaces.** Produces:
- `DataScope::Team(Uuid)`, with `name()` returning `"team"`.
- `sees(self, branch: Uuid, team: Option<Uuid>, employee: Uuid) -> bool`.
- `may_write_in(self, branch: Uuid, team: Option<Uuid>) -> bool`. For `Team(t)` this is
  `team == Some(t)`.
- `role::TEAM = "team"` and `SCOPES = [OWN, TEAM, BRANCH, ALL]`.
- `effective_scope(role_scope, branch, employee, team: Option<Uuid>)`. The `team` scope gives
  `Team(team.unwrap_or_default())`.
- Permission catalog: `"team.read"` and `"team.write"`, in the organization group after the
  employee permissions.
- `reference::Account { id: Uuid, name: String, email: String }`, with
  `Account::optional(id, name, email)`.

- [ ] Tests:
  - `effective_scope("team", None, None, Some(t)) == DataScope::Team(t)`;
  - `Team(t).sees(b, Some(t), e)` holds and `!Team(t).sees(b, Some(other), e)`;
  - `!Team(t).sees(b, None, e)`;
  - `Team(t).may_write_in(b, Some(t))` holds and `!…may_write_in(b, None)`;
  - existing calls updated to the new arity.
- [ ] Implement, then run `docker compose run --rm cargo test role`. Expected: pass.

### Task 3: Teams resource

**Files:**
- Create:
  - `pkg/entities/team.rs`
  - `src/repository/team.rs`
  - `src/service/team.rs`
  - `src/handler/team.rs`
  - `src/routes/team.rs`
  - `src/module/team.rs`
- Modify:
  - the `mod.rs` of each layer
  - `src/app.rs` (store plus `(routes::team::routes(), "team")`)
  - `pkg/validation.rs`
- Test: `src/tests/team.rs` and `src/tests/validation.rs`

**Interfaces.** Produces:
- `Team { id, code, name, department: Reference, branches: Vec<Reference>, lead: Option<Account>, member_count: i64, status, created_at, updated_at }`.
- `CreateTeamRequest { code, name, department_id: Uuid, branch_ids: Vec<Uuid> }`.
- `UpdateTeamRequest`: every field optional, plus `status`.
- `ListTeamsQuery { department_id, branch_id, status, q }`.
- `TeamFilter { id, department_id, branch_id, member_id, status, q }`.
- `TeamValues { code, name, department_id, branch_ids: Vec<Uuid>, status }`.
- `TeamRepository`, with:
  - `list`, `find`;
  - `lock(conn, id)` (advisory lock plus read);
  - `insert -> Option<Team>`, `update -> Option<Team>`;
  - `delete`, `in_use`, `members_misfit`.
- Pure functions in `service::team`:
  - `new_values`;
  - `merged(current, request)`;
  - `scoped(scope, asked_branch) -> Result<(Option<Uuid>, Option<Uuid>, Option<Uuid>), AppError>`,
    returning `(team id, branch, member)`. The cases:
    - `All` gives `(None, asked, None)`;
    - `Branch(b)` gives `(None, Some(b), None)`, or `Forbidden` when another branch is asked;
    - `Team(t)` gives `(Some(t), asked, None)`;
    - `Own(e)` gives `(None, asked, Some(e))`.
- `validation::ids(field, &[Uuid]) -> Result<Vec<Uuid>, AppError>`: at least one, none twice,
  sorted.

- [ ] Tests:
  - `validation::ids` refuses an empty list and duplicates;
  - `merged` keeps the untouched fields;
  - `merged` refuses a blank code and an unknown status;
  - each case of `scoped`;
  - `UpdateTeamRequest` refuses unknown fields.
- [ ] Implement the service as the spec's Teams rules state:
  - writes need `caller.scope == DataScope::All`, otherwise `Forbidden`;
  - closing or deleting a team that is in use gives 409;
  - a department or branch change that would strand members (`members_misfit`) gives 409;
  - a missing or inactive reference gives 400;
  - `get` reads through the scoped filter, so a team outside the scope gives 404.
- [ ] Run `docker compose run --rm cargo test team validation`. Expected: pass.

### Task 4: Employees join teams

**Files:**
- Modify:
  - `pkg/entities/employee.rs`
  - `src/repository/employee.rs`
  - `src/service/employee.rs`
  - `src/module/employee.rs`
- Test: `src/tests/employee.rs` and `src/tests/role.rs` (`scoped`)

**Interfaces.**
- Consumes `TeamRepository::lock` from Task 3.
- Produces:
  - `Employee.team: Option<Reference>`;
  - `team_id` on the create request (`Option<Uuid>`) and on the update request
    (`Option<Option<Uuid>>`, nullable);
  - `team_id` on the list query and the filter;
  - `EmployeeValues.team_id`;
  - `service::employee::fits_team(team: &Team, department: Uuid, branch: Uuid) -> Result<(), AppError>`
    (400 that names `team_id`);
  - `scoped(scope, asked_branch, asked_team) -> Result<Scoped, AppError>`, with
    `Scoped { id, branch_id, team_id }`. `Team(t)` forces `team_id = Some(t)` and refuses
    another team with `Forbidden`.
- `EmployeeService::new(repo, teams: TeamRepository)`.

- [ ] Tests:
  - `fits_team` accepts a matching department and branch;
  - `fits_team` refuses another department;
  - `transfer_out_of_the_teams_branches_needs_a_new_team`;
  - `merged` with `"team_id": null` clears the team;
  - `scoped(Team(t), None, Some(other))` is an error.
- [ ] Implement. When the resulting `team_id` is set, lock and read the team in the
  transaction, then:
  - give 400 if it is missing;
  - give 400 if it is inactive and newly joined;
  - otherwise apply `fits_team`.
  Then check the scope with `may_write_in(values.branch_id, values.team_id)`.
- [ ] Run `docker compose run --rm cargo test employee role`. Expected: pass.

### Task 5: Accounts: team leads and one manager per branch

**Files:**
- Modify:
  - `pkg/entities/user.rs`
  - `pkg/entities/role.rs` (`RoleUsage`)
  - `src/repository/user.rs`
  - `src/repository/role.rs`
  - `src/service/user.rs`
  - `src/service/role.rs`
- Test: `src/tests/user.rs` and `src/tests/role.rs`

**Interfaces.** Produces:
- `User.team: Option<Reference>`, plus `team_id` on the requests and on `UserValues`.
- `RoleUsage { …, users_without_team, users_with_team, crowded_branches }`.
- `UserRepository::team_lead_other(conn, team, id: Option<Uuid>) -> bool`.
- `UserRepository::other_branch_manager(conn, branch, id: Option<Uuid>) -> bool`.

- [ ] Tests:
  - `checked` refuses a team role without `team_id`;
  - `checked` refuses a team role with `branch_id`;
  - `checked` refuses a non-team role with `team_id`;
  - `fits_usage` refuses the team scope when `users_without_team > 0`;
  - `fits_usage` refuses a non-team scope when `users_with_team > 0`;
  - `fits_usage` refuses the branch scope when `crowded_branches > 0`.
- [ ] Implement in `create` and `change`, after the role checks:
  - team scope: `lock::record(team)`, and `team_lead_other` gives
    409 `"the team already has a lead"`;
  - branch scope: `lock::record(branch)`, and `other_branch_manager` gives
    409 `"the branch already has a manager (an account with the branch scope)"`.
- [ ] Run `docker compose run --rm cargo test user role`. Expected: pass.

### Task 6: Branches show their manager

**Files:**
- Modify:
  - `pkg/entities/branch.rs`
  - `src/repository/branch.rs`
  - `src/service/branch.rs`
  - `src/service/department.rs` (conflict wording)
- Test: `src/tests/branch.rs`

- [ ] Add `manager: Option<Account>` to `Branch` and to `BranchSummary`. Fix the test fixtures.
- [ ] Change the 409 wording to also name teams. Then run `docker compose run --rm cargo test`.
  Expected: everything passes.

### Task 7: Frontend

**Files:**
- Modify:
  - `src/api/types.ts`
  - `src/lib/labels.ts`
  - `src/app/navigation.tsx`
  - `src/pages/employees/*`
  - `src/pages/system/UsersPage.tsx`
  - `src/pages/system/RolesPage.tsx`
  - `src/pages/catalog/BranchesPage.tsx`
- Create:
  - `src/api/teams.ts`
  - `src/pages/catalog/TeamsPage.tsx`
- Test: `src/tests/*.test.ts`

- [ ] Build the spec's Screens section on the API from Tasks 3–6, following the existing
  `CrudPage` and `DepartmentsPage` pattern. The Teams nav entry goes under "Danh mục" with
  permission `team.read`.
- [ ] Run `npx vitest run`, `npx tsc -b` and `npm run build`. Expected: all pass.

### Task 8: Documents, check and merge

- [ ] Document `/teams` and the new fields in `docs/api/organization.md`, plus scope `team` in
  `auth.md`. Add rows to `api-contract.md` and lines to `assistant_prompt.md`. Update
  `api/openapi/build.mjs`, then run `node api/openapi/build.mjs`.
- [ ] Rebuild the dev API (`docker compose up -d --build api`). Then curl:
  - `/teams` CRUD;
  - a branch delete while a team uses the branch (409);
  - a second manager on a branch (409);
  - a team lead's `/employees` (only its team).
- [ ] Load the dev data:
  - teams EN (Q1, Q7, GV) and SKIN_Q1, SKIN_Q7, SKIN_GV;
  - members assigned;
  - lead accounts;
  - one manager account per branch.
- [ ] Commit both repos, then merge `feature/teams` into `develop` and push.
