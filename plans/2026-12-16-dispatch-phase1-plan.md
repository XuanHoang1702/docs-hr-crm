# Điều phối nhân viên — Kế hoạch triển khai giai đoạn 1 (Team và mức tối thiểu)

> **Cho người/agent thực thi:** dùng superpowers:subagent-driven-development hoặc superpowers:executing-plans, làm lần lượt từng task. Mỗi bước có checkbox `- [ ]`.

**Goal:** Thêm team theo chuyên môn trong từng chi nhánh, Team Lead, thành viên team và một mức nhân sự tối thiểu cố định cho mỗi team, kèm phạm vi dữ liệu `team` trong RBAC.

**Architecture:** Module mới nằm trong `rc_crm_be` theo đúng kiến trúc tầng hiện có (`routes → handler → service → repository → db`, ráp ở `src/module` và `src/app.rs`). Mỗi tài nguyên mới chép khuôn từ `department` (có `status`) hoặc `position` (không có `status`). FE thêm trang trong `cr_crm_fe/src/pages`.

**Tech Stack:** Rust, Loco 1.4, axum 0.8, sqlx 0.9 + sqlc, PostgreSQL, Redis; React 19, Vite, antd 6, react-query.

**Spec:** `docs/superpowers/specs/2026-12-16-dispatch-design.md` (bản gốc: https://claude.ai/artifact/UpVMykEFThom8ZzwvdAc2q). Đọc cùng `CLAUDE.md` và `docs/api/roadmap.md` của repo.

## Global Constraints

- Làm trên nhánh `feature/dispatch-teams` rẽ từ `develop`, không code vào `main`.
- Mọi bảng người dùng quản lý: `id bigint` nội bộ, `uuid` công khai, `deleted_at` (xoá mềm). Không câu SQL nào `DELETE` dữ liệu; mọi câu đọc/sửa có `deleted_at IS NULL`; `UNIQUE`/`EXCLUDE` kèm `WHERE deleted_at IS NULL`.
- Mỗi tài nguyên đủ 5 thao tác: `GET /x` (lọc + phân trang `Params<PageQuery>` → `validation::page` → `res::paged`), `GET /x/{id}` (404 nếu không có), `POST`, `PATCH` (chỉ trường gửi lên, `validation::has_changes`), `DELETE` (xoá mềm, 409 nếu đang được tham chiếu).
- Validate ở service bằng `pkg/validation.rs`; lỗi qua `AppError`, không lộ lỗi DB.
- Sửa/xoá trong một transaction: `repo.lock` → `merged` (hàm thuần) → ghi → `service::audit::record`. Thêm tên bảng mới vào `RecordAudit` trong `src/db/queries/audit_logs.sql`.
- Test nằm trong `src/tests/<tên>.rs`, đăng ký trong `src/tests/mod.rs`. Không `unwrap()` ngoài test.
- Trước mỗi commit: `cargo fmt` và `cargo clippy -- -D warnings`.
- Mỗi endpoint ghi vào `docs/api/dispatch.md` (file mới), một dòng trong bảng "Tất cả endpoint" của `docs/api/api-contract.md`, một dòng trong `src/service/assistant_prompt.md`.
- Không viết cứng giá trị nghiệp vụ; mọi con số do người dùng nhập qua CRUD.

## Review Focus

1. Thêm nhân viên vào team thứ hai trong khoảng ngày chồng nhau → 409, không được âm thầm có hai team (Task 4).
2. Team Lead là tài khoản thuộc chi nhánh khác team, hoặc vai trò không phải phạm vi `team` → 400 (Task 3).
3. Xoá mềm team còn thành viên đang hiệu lực hoặc còn mức tối thiểu → 409; tạo lại team cùng `code` sau khi xoá → được (Task 3).
4. Tài khoản phạm vi `team` gọi `/team-members?team_id=` của team không phải mình lead → 403; đọc một thành viên ngoài phạm vi → 404 (Task 4).
5. Team chưa đặt mức tối thiểu → coi là 0, không cảnh báo; đặt mức tối thiểu thứ hai cho cùng team → 409 (Task 2, Task 5).

---

### Task 1: Migration, phạm vi `team`, vai trò `team_lead`, danh mục quyền

**Files:**
- Create: `rc_crm_be/src/db/migrations/0002_dispatch_teams.sql`
- Modify: `rc_crm_be/pkg/entities/permission.rs`, `rc_crm_be/pkg/entities/auth.rs`, `rc_crm_be/src/service/auth.rs` (chỗ dựng `DataScope` từ vai trò), `rc_crm_be/src/db/queries/audit_logs.sql`, `cr_crm_fe/src/lib/labels.ts`
- Test: `rc_crm_be/src/tests/scope.rs` (mới), `rc_crm_be/src/tests/role.rs`

**Interfaces:**
- Produces: `DataScope::Team { branch: Uuid, user: Uuid }`; `DataScope::name()` trả `"team"`; nhóm quyền `"dispatch"` trong `CATALOG`.

Quyết định thiết kế (Claude): phạm vi `team` **đọc** được dữ liệu nhân viên trong chi nhánh của tài khoản (Team Lead cần thấy cả chi nhánh để xếp lịch, điều người), còn **ghi** chỉ trên team mình lead; kiểm tra ghi nằm ở service dispatch bằng `TeamRepository::is_lead(user, team)`. Lý do: `DataScope` là `Copy` và các hàm `sees`/`may_write_in` là thuần, không đụng DB.

- [ ] **Step 1: Viết test thất bại** trong `src/tests/scope.rs`:

```rust
#[test]
fn team_scope_sees_its_branch_only() {
    let (branch, other) = (Uuid::new_v4(), Uuid::new_v4());
    let scope = DataScope::Team { branch, user: Uuid::new_v4() };
    assert!(scope.sees(branch, Uuid::new_v4()));
    assert!(!scope.sees(other, Uuid::new_v4()));
    assert_eq!(scope.name(), "team");
}

#[test]
fn team_scope_never_writes_employee_records() {
    let branch = Uuid::new_v4();
    assert!(!DataScope::Team { branch, user: Uuid::new_v4() }.may_write_in(branch));
}

#[test]
fn dispatch_permissions_are_in_the_catalog() {
    for code in ["team.read", "team.write", "staffing_rule.read", "staffing_rule.write"] {
        assert!(permission::exists(code), "{code}");
    }
}
```

- [ ] **Step 2: Chạy, xác nhận fail** — `docker compose run --rm cargo test scope` → lỗi biên dịch `no variant Team`.

- [ ] **Step 3: Cài đặt**
  - `DataScope::Team { branch, user }`: `sees` = cùng chi nhánh; `may_write_in` = `false`.
  - `CATALOG` thêm `PermissionGroup { group: "dispatch", permissions: &["team.read","team.write","staffing_rule.read","staffing_rule.write"] }` (đổi kích thước mảng thành 5). Quyền của giai đoạn sau thêm ở giai đoạn đó, không thêm trước.
  - Trong `service/auth.rs`, vai trò có `scope = 'team'` dựng `DataScope::Team { branch: user.branch_id, user: user.id }`; tài khoản phạm vi `team` bắt buộc có `branch_id` (giống `branch`), thêm kiểm tra này ở `service/user.rs` và `service/role.rs` theo đúng chỗ đang kiểm tra `branch`.
  - Migration `0002_dispatch_teams.sql`:
    - `ALTER TABLE roles DROP CONSTRAINT <tên check scope>, ADD CONSTRAINT roles_scope_check CHECK (scope IN ('own','branch','team','all'));` (lấy tên constraint thật bằng `\d roles`).
    - `INSERT INTO roles (code, name, scope, permissions) VALUES ('team_lead','Trưởng nhóm','team','{employee.read,team.read,team.write,staffing_rule.read,staffing_rule.write,period.read,punch.read,attendance.read,timesheet.read,request.read,request.create,request.approve}');`
    - `UPDATE roles SET permissions = permissions || '{team.read,team.write,staffing_rule.read,staffing_rule.write}' WHERE code = 'hr';`
    - `UPDATE roles SET permissions = permissions || '{team.read,staffing_rule.read}' WHERE code = 'branch_manager';`
    - Bảng của Task 3–5 (xem các task đó).
  - `labels.ts`: nhãn tiếng Việt cho 4 quyền mới và phạm vi `team` ("Team của mình").

- [ ] **Step 4: Chạy lại** `docker compose run --rm cargo test scope` và `cargo test role` → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat(dispatch): team scope, team_lead role and dispatch permissions"`

### Task 2: Hàm thuần tra mức tối thiểu

**Files:**
- Create: `rc_crm_be/src/service/staffing.rs` (chỉ hàm thuần, không I/O)
- Test: `rc_crm_be/src/tests/staffing.rs`

**Interfaces:**
- Produces: `pub fn required_staff(rules: &[StaffingRule], team: Uuid) -> i32`. Giai đoạn 2 (gợi ý lịch, cảnh báo thiếu người) và giai đoạn 3 (gợi ý người hỗ trợ) dùng hàm này.

Mức tối thiểu là một con số cố định cho mỗi team, áp cho mọi ngày làm việc; không theo thứ, không theo ngày cụ thể (người dùng chốt 2026-12-16).

- [ ] **Step 1: Test thất bại**

```rust
#[test] fn team_rule_applies()            // rule team A = 3 → 3
#[test] fn no_rule_means_zero()           // không rule cho team A → 0
#[test] fn other_teams_rules_are_ignored()// rule team B = 9 → team A vẫn 0
```

- [ ] **Step 2:** `docker compose run --rm cargo test staffing` → FAIL.
- [ ] **Step 3:** Cài `required_staff`: rule cùng team, không có thì 0.
- [ ] **Step 4:** chạy lại → PASS.
- [ ] **Step 5:** Commit `feat(dispatch): required_staff pure function`.

### Task 3: Tài nguyên `teams`

**Files:**
- Create: `pkg/entities/team.rs`, `src/db/queries/teams.sql`, `src/repository/team.rs`, `src/service/team.rs`, `src/handler/team.rs`, `src/routes/team.rs`, `src/module/team.rs`, `src/tests/team.rs`
- Modify: `0002_dispatch_teams.sql`, `src/app.rs` (một dòng `store.insert`, một dòng `(routes::team::routes(), "team")`), các `mod.rs`, `audit_logs.sql` (`UNION ALL SELECT 'teams', id, uuid FROM teams`), `docs/api/dispatch.md`, `docs/api/api-contract.md`, `src/service/assistant_prompt.md`

**Interfaces:**
- Produces: `Team { id, code, name, branch: BranchRef, position: PositionRef, lead: Option<UserRef>, status, created_at, updated_at }`; `TeamRepository::is_lead(&self, user: Uuid, team: Uuid) -> Result<bool, AppError>`; `TeamService` với `list/get/create/update/delete` cùng chữ ký như `DepartmentService`.

Bảng:

```sql
CREATE TABLE teams (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  uuid uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  branch_id bigint NOT NULL REFERENCES branches(id),
  position_id bigint NOT NULL REFERENCES positions(id),
  lead_user_id bigint REFERENCES users(id),
  code text NOT NULL, name text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX uq_teams_code ON teams (branch_id, code) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX uq_teams_branch_position ON teams (branch_id, position_id) WHERE deleted_at IS NULL;
```

Quy tắc (service): `code`, `name` qua `validation::required`; `branch_id`, `position_id` tồn tại và chi nhánh `active` (400); `lead_user_id` nếu có phải là tài khoản `active`, vai trò phạm vi `team`, cùng `branch_id` với team (400). Lọc danh sách: `branch_id`, `position_id`, `status`, `q`; tài khoản phạm vi `branch`/`team` bị thu hẹp về chi nhánh mình (lọc chi nhánh khác → 403). Tài khoản phạm vi `team` không tạo, sửa, xoá team (403); `team.write` của nó chỉ dùng cho `/team-members` của team mình lead. Xoá hoặc `status: inactive` khi còn thành viên hiệu lực hoặc còn `staffing_rules` → 409.

- [ ] **Step 1: Test thất bại** cho hàm thuần `new_values(&CreateTeamRequest)` và `merged(&Team, &UpdateTeamRequest)`: cắt khoảng trắng `code`; `code` rỗng → 400; `status` lạ → 400; `PATCH` không trường nào → 400.
- [ ] **Step 2:** `cargo test team` → FAIL.
- [ ] **Step 3:** SQL `List/Count/Create/Update/Delete/Lock/InUse/IsLead` trong `teams.sql` (chỉ `uuid` ra ngoài, `Delete` là `UPDATE … SET deleted_at = now()`), `docker compose run --rm sqlc generate`, rồi các tầng chép từ `department`.
- [ ] **Step 4:** `cargo test team` → PASS; chạy app, gọi thử: tạo team, tạo lại trùng `code` → 409, xoá rồi tạo lại → 201.
- [ ] **Step 5:** Ghi docs, commit `feat(dispatch): teams CRUD`.

### Task 4: Tài nguyên `team_members`

**Files:** như Task 3 với tên `team_member` / `team_members`, đường dẫn `/team-members`, quyền `team`.

**Interfaces:**
- Consumes: `TeamRepository::is_lead`.
- Produces: `TeamMember { id, team: TeamRef, employee: EmployeeRef, effective_from: NaiveDate, effective_to: Option<NaiveDate> }`; `TeamMemberRepository::active_on(team: Uuid, date: NaiveDate) -> Result<Vec<EmployeeRef>, AppError>` (giai đoạn 2 dùng).

```sql
CREATE TABLE team_members (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  uuid uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  team_id bigint NOT NULL REFERENCES teams(id),
  employee_id bigint NOT NULL REFERENCES employees(id),
  effective_from date NOT NULL DEFAULT CURRENT_DATE,
  effective_to date CHECK (effective_to IS NULL OR effective_to >= effective_from),
  deleted_at timestamptz,
  EXCLUDE USING gist (employee_id WITH =, daterange(effective_from, effective_to, '[]') WITH &&) WHERE (deleted_at IS NULL)
);
```

(Cần `CREATE EXTENSION IF NOT EXISTS btree_gist;` — kiểm tra `0001_init.sql` đã có chưa, `device_user_mappings` có thể đã dùng.)

Quy tắc: nhân viên `active` và cùng chi nhánh với team (400); chồng khoảng ngày → 409 `COMMON_CONFLICT` "nhân viên đã thuộc một team khác trong khoảng ngày này"; tài khoản phạm vi `team` chỉ ghi khi `is_lead` (403), đọc trong chi nhánh mình. Lọc: `team_id`, `employee_id`, `active_on`, `q`.

- [ ] **Step 1: Test thất bại** cho `merged`: `effective_to` trước `effective_from` → 400; `PATCH` chỉ `effective_to` giữ nguyên `effective_from`.
- [ ] **Step 2–4:** như Task 3; thử tay: thêm cùng nhân viên vào team thứ hai trùng ngày → 409.
- [ ] **Step 5:** Docs, commit `feat(dispatch): team members CRUD`.

### Task 5: Mức tối thiểu `staffing_rules`

**Files:** như Task 3 cho tài nguyên `staffing_rule` (`/staffing-rules`), quyền `staffing_rule`.

**Interfaces:**
- Produces: `StaffingRule { id, team: TeamRef, min_staff: i32 }` — kiểu đầu vào của `required_staff` ở Task 2.

```sql
CREATE TABLE staffing_rules (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, uuid uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  team_id bigint NOT NULL REFERENCES teams(id),
  min_staff integer NOT NULL CHECK (min_staff >= 0),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX uq_staffing_rules_team ON staffing_rules (team_id) WHERE deleted_at IS NULL;
```

Mỗi team nhiều nhất một dòng: muốn đổi con số thì `PATCH`, không tạo dòng mới (trùng → 409). Quy tắc: `min_staff` 0–999 kiểm tra trong service (400) dù DB có `CHECK`; team phải tồn tại và `active` (400); phạm vi `team` chỉ ghi team mình lead (403). Lọc: `team_id`, `branch_id`.

- [ ] **Step 1: Test thất bại:** `min_staff = -1` → 400; `min_staff = 1000` → 400; `PATCH` không trường nào → 400.
- [ ] **Step 2–4:** như Task 3; thử tay: tạo mức tối thiểu thứ hai cho cùng team → 409.
- [ ] **Step 5:** Docs, commit `feat(dispatch): staffing rules CRUD`.

### Task 6: Màn hình FE

**Files:**
- Create: `cr_crm_fe/src/pages/teams/` (danh sách + form team, tab thành viên, ô số người tối thiểu trên trang chi tiết team), `cr_crm_fe/src/api/teams.ts`, `cr_crm_fe/src/api/staffing.ts`
- Modify: router và menu trong `cr_crm_fe/src/layout` (menu "Điều phối → Team" hiện khi có `team.read`)
- Test: `cr_crm_fe/src/tests/teams.test.tsx`

- [ ] **Step 1: Test thất bại** (vitest): ô số người tối thiểu hiện giá trị đã lưu và chỉ sửa được khi có `staffing_rule.write`; người không có `team.write` không thấy nút "Thêm team".
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Cài trang, chép khuôn trang danh mục có sẵn trong `src/pages/catalog`.
- [ ] **Step 4:** `npm test` và `npm run typecheck` → PASS; chạy `npm run dev`, kiểm tra tay bằng tài khoản HR và tài khoản `team_lead`.
- [ ] **Step 5:** Commit `feat(dispatch): teams and staffing screens`.

Xong giai đoạn 1 khi: HR tạo được team cho mỗi chuyên môn ở mỗi chi nhánh, gán Team Lead, thêm thành viên, đặt số người tối thiểu cho mỗi team; Team Lead đăng nhập chỉ sửa được team mình; Quản lý chỉ xem; mọi thao tác có trong nhật ký; tài liệu API đã cập nhật.

---

## Các giai đoạn sau (lập kế hoạch chi tiết khi bắt đầu từng giai đoạn)

| Giai đoạn | Nội dung | Phụ thuộc | Xong khi |
|---|---|---|---|
| 2. Lịch tuần | `day_off_requests`, `schedule_weeks`, `schedule_entries`; hàm thuần `suggest_week(members, requests, rules, week) -> Draft`; `generate`, `publish`; cảnh báo thiếu người và trùng | GĐ 1 (`required_staff`, `active_on`) | Team Lead tạo, chỉnh, chốt lịch tuần không cần Excel; ngày dưới mức tối thiểu hiện đỏ |
| 3. Yêu cầu hỗ trợ | `support_requests`, `support_assignments`; `suggestions`; nhận yêu cầu; xác nhận đến bằng lượt chấm hoặc bấm tay; hết hạn chờ | GĐ 2 (lịch), GĐ 1 | Luồng A thiếu → B nhận → người đến được xác nhận chạy trọn; chi nhánh cho người không rơi dưới mức tối thiểu |
| 4. Đơn đi trễ, về sớm | Hai `request_type` mới vào `requests` + `approval_flows` mặc định `team_lead` | Phần tạo đơn và duyệt của roadmap gốc (giai đoạn 6) | Nhân viên tạo đơn, Team Lead duyệt |
| 5. Thông báo, cảnh báo trễ | `notifications`, `notification_settings`, `zalo_links`, trait `Notifier`, scheduler Loco | Loại máy chấm công, Zalo OA | Cảnh báo trễ chạy ở chi nhánh có máy `push`/`pull` |

Ghi chú: giai đoạn 4 dựa vào phần "tạo đơn, duyệt" chưa làm xong trong roadmap hiện có của RC_CRM; nên làm phần đó trước hoặc gộp vào giai đoạn 4.
