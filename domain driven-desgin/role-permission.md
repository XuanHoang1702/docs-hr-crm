# HRM – Vai trò và quyền (Role-Permission): phân tích và thiết kế DDD

Trạng thái: **đã code** ngày 2026-12-08 (backend nhánh `feature/role-permission`, frontend, tài liệu API). Mục 1 mô tả hệ thống trước thay đổi này, giữ lại làm lý do. Bổ sung cho [base-br.md](base-br.md); khi hai file khác nhau về phân quyền thì file này đúng.

---

## 1. Hiện trạng trước khi làm và vấn đề

| Hiện có | Ở đâu | Vấn đề |
|---|---|---|
| 4 vai trò viết cứng: `employee`, `branch_manager`, `hr`, `admin` | `CHECK` của `users.role`, `ROLES` trong `pkg/entities/user.rs`, `Role` ở FE | Thêm hay đổi vai trò phải sửa code, sửa schema và deploy lại |
| Mỗi module một luật cho cả xem lẫn ghi: `MANAGERS` (`hr`, `admin`), `ADMINS` (`admin`) | `src/middleware/role.rs`, `src/app.rs` | Không tách được "chỉ xem" với "được sửa". `employee` và `branch_manager` chưa gọi được gì ngoài `/auth/...` |
| Phạm vi chi nhánh mới có cột `users.branch_id`, chưa áp | `0001_init.sql` | `hr` có gán chi nhánh vẫn thấy mọi chi nhánh |
| Bước duyệt đơn trỏ tới tên vai trò viết cứng | `approval_flows.approver_role` | Vai trò mới không thể làm người duyệt |
| FE ẩn/hiện theo danh sách vai trò viết cứng | `lib/roles.ts`, `navigation.tsx`, `useCan` | Lệch với backend ngay khi quyền đổi |

Điều này trái mục 5 của `CLAUDE.md`: giá trị người dùng cần thay đổi phải nằm trong database và có CRUD.

**Mục tiêu:** admin tự tạo vai trò, chọn quyền và phạm vi dữ liệu cho vai trò, gán vai trò cho tài khoản, tất cả qua giao diện. Thay đổi có hiệu lực ở request kế tiếp, không cần đăng nhập lại.

**Không làm** (chưa ai cần): nhiều vai trò cho một tài khoản; quyền gán thẳng cho từng tài khoản; quyền theo từng trường; vai trò kế thừa nhau; phạm vi nhiều chi nhánh cho một tài khoản.

---

## 2. Ngôn ngữ chung

| Tiếng Việt | Trong code | Ý nghĩa |
|---|---|---|
| Vai trò | `Role` | Một nhóm quyền có tên, do admin tạo và sửa. Mỗi tài khoản có đúng một vai trò |
| Quyền | `Permission` | Một việc cụ thể hệ thống cho phép, mã dạng `<tài nguyên>.<hành động>`, ví dụ `employee.write`. Danh sách quyền do code định nghĩa vì mỗi quyền ứng với một chỗ kiểm tra trong code; người dùng **không** tạo quyền, chỉ chọn quyền cho vai trò |
| Danh mục quyền | `PERMISSIONS` | Toàn bộ quyền hệ thống đang có, chia nhóm theo ngữ cảnh |
| Phạm vi dữ liệu | `Scope` | Vai trò thấy dữ liệu của ai: `own` (chỉ nhân viên gắn với tài khoản), `branch` (chi nhánh của tài khoản), `all` (mọi chi nhánh) |
| Phạm vi hiệu lực | `DataScope` | Phạm vi thực tế của một tài khoản, tính từ phạm vi của vai trò và `users.branch_id` |
| Vai trò hệ thống | `is_system` | Vai trò `admin`: luôn có mọi quyền, không sửa quyền, không xoá. Giữ cho hệ thống không bao giờ mất người quản trị |
| Người gọi | `AuthUser` | Tài khoản đang gọi API, kèm tập quyền (`permissions`) và phạm vi hiệu lực (`scope`), do middleware dựng ở mỗi request |

Quyền trả lời câu hỏi **được làm gì**; phạm vi trả lời **trên dữ liệu của ai**. Hai thứ độc lập: quản lý chi nhánh và HR cùng có `attendance.read`, khác nhau ở phạm vi.

---

## 3. Bounded Context

Thêm ngữ cảnh **ACCESS** (Supporting Domain). `User` chuyển từ Organization sang đây; `Role` là aggregate mới.

```
┌──────────────────────────────────────────────┐
│                  ACCESS                      │
│  User, Role (gồm tập Permission, Scope)      │
│  Danh mục quyền (do code định nghĩa)         │
└───────────────────────┬──────────────────────┘
                        │ Upstream (Open Host: AuthUser
                        │  = ai gọi + tập quyền + phạm vi hiệu lực)
        ┌───────────────┼────────────────┐
        ▼               ▼                ▼
  ORGANIZATION      ATTENDANCE        REQUEST
  (Conformist)      (Conformist)      (Conformist; ApprovalFlow
                                       trỏ tới Role theo id)
```

- Ba ngữ cảnh kia **không đọc bảng `roles`**. Chúng chỉ nhận `AuthUser` và hỏi hai câu: "có quyền X không" (middleware đã hỏi trước khi vào handler) và "phạm vi là gì" (service áp vào câu truy vấn).
- Ngoại lệ duy nhất: `ApprovalFlow` của Request giữ id của `Role` làm người duyệt.
- ACCESS đọc `Branch` và `Employee` của Organization (chỉ để xác nhận id tồn tại khi gán cho tài khoản), như hiện nay.

---

## 4. Aggregate và bất biến

### `Role` (aggregate root; `Permission` và `Scope` là value object)

| # | Bất biến | Ai giữ |
|---|---|---|
| R1 | `code` không rỗng, duy nhất trong các vai trò chưa xoá; `name` không rỗng | service + unique index |
| R2 | Mọi quyền trong tập phải có trong danh mục; không trùng. Quyền lạ trả 400 | service |
| R3 | Có `x.write` thì phải có `x.read`; quyền hành động riêng (`period.close`, `request.approve`…) cũng cần `.read` của tài nguyên đó | service (hàm thuần `merged`) |
| R4 | `scope` là một trong `own`, `branch`, `all` | service + `CHECK` |
| R5 | Vai trò hệ thống (`admin`): không xoá, không đổi `code`, `scope`, tập quyền. Kiểm tra quyền của nó luôn trả "có", nên quyền mới thêm vào code tự động thuộc về admin | service |
| R6 | Không xoá vai trò còn tài khoản chưa xoá đang dùng, hoặc còn là người duyệt trong một bước duyệt (409) | service, trong transaction có `lock` |
| R7 | Vai trò đang là người duyệt của một bước duyệt thì không được bỏ `request.approve` và không được đổi sang phạm vi `own` (409) | service |
| R8 | Đổi phạm vi sang `branch` khi còn tài khoản dùng vai trò mà chưa có chi nhánh, hoặc sang `own` khi còn tài khoản chưa gắn nhân viên: từ chối (409) | service |
| R9 | **Không tự nâng quyền:** người tạo hoặc sửa vai trò chỉ thêm được những quyền chính mình đang có (403) | service |
| R10 | Xoá là xoá mềm; mỗi lần tạo, sửa, xoá ghi nhật ký trước/sau trong cùng transaction | service (`audit::record`) |

### `User` (đổi so với base-br.md)

| # | Bất biến | Ai giữ |
|---|---|---|
| U1 | Đúng một vai trò, vai trò phải tồn tại và chưa xoá (400 nếu không) | service + khoá ngoại |
| U2 | Vai trò phạm vi `branch` → bắt buộc có `branch_id`. Vai trò phạm vi `own` → bắt buộc có `employee_id`. Thay cho `CHECK (role <> 'branch_manager' OR …)` hiện tại | service (database không `CHECK` qua hai bảng được) |
| U3 | Không ai tự đổi vai trò hay tự khoá chính mình (giữ nguyên) | service |
| U4 | **Không tự nâng quyền:** tạo, sửa hay xoá một tài khoản đòi vai trò hiện tại và vai trò mới của tài khoản đó đều có tập quyền nằm trong tập quyền của người gọi (403). Áp cho mọi thao tác ghi chứ không riêng lúc đổi vai trò: nếu không, người có `user.write` đặt lại mật khẩu của admin là chiếm được tài khoản. Vì admin có mọi quyền nên chỉ người có mọi quyền mới đụng được tài khoản admin | service |
| U5 | Luôn còn ít nhất một tài khoản `admin` đang hoạt động: gỡ vai trò, khoá hay xoá tài khoản admin cuối cùng bị từ chối (409) | service, trong transaction |

### `ApprovalFlow` (đổi)

Mỗi bước giữ `approver_role_id` trỏ tới một `Role` chưa xoá, có `request.approve` và phạm vi khác `own`. Người duyệt hợp lệ của một bước = tài khoản có đúng vai trò đó **và** đơn nằm trong phạm vi hiệu lực của tài khoản.

### Phạm vi hiệu lực (hàm thuần, không I/O)

```
scope của vai trò = own                       → Own(employee_id của tài khoản)
scope = branch, hoặc tài khoản có branch_id   → Branch(branch_id của tài khoản)
còn lại                                       → All
```

Trong code: `DataScope` ở `pkg/entities/auth.rs`, tính bằng `effective_scope` ở `pkg/entities/role.rs`. Tài khoản thiếu chi nhánh hoặc nhân viên mà vai trò cần (U2 vốn không cho xảy ra) thì không thấy gì.

Giữ đúng quyết định đã chốt: HR có gán chi nhánh chỉ thấy chi nhánh đó.

- Phạm vi chỉ áp cho **dữ liệu của nhân viên**: nhân viên (đã áp), lượt chấm, ngày công, bảng công, đơn (áp khi các endpoint đó được làm). Danh mục chung (chi nhánh, phòng ban, chức danh, ngày lễ, kỳ công, vai trò) chỉ cần quyền.
- Danh sách: server tự thêm điều kiện lọc; `?branch_id=` hay `?employee_id=` ngoài phạm vi trả 403.
- Một bản ghi ngoài phạm vi: trả 404, không cho biết nó có tồn tại.
- Ghi: phạm vi `branch` chỉ tạo, sửa trong chi nhánh của mình và không điều chuyển người ra ngoài (403); phạm vi `own` không ghi được dữ liệu nhân viên (403).

---

## 5. Danh mục quyền

Hai mức cho mỗi tài nguyên: `read` (xem danh sách, xem một) và `write` (tạo, sửa, xoá); việc đặc biệt có quyền riêng. Khai báo một chỗ trong `pkg/entities/permission.rs`. Cột bên phải là quyền mặc định của 4 vai trò có sẵn (NV `own`, QL `branch`, HR `all`, AD luôn có tất cả).

| Nhóm | Quyền | Việc | NV | QL | HR |
|---|---|---|:-:|:-:|:-:|
| Organization | `branch.read` / `branch.write` | Chi nhánh và giờ làm việc | | | ✓ / ✓ |
| | `department.read` / `.write` | Phòng ban | | | ✓ / ✓ |
| | `position.read` / `.write` | Chức danh | | | ✓ / ✓ |
| | `employee.read` / `.write` | Nhân viên; `write` gồm điều chuyển và cho nghỉ việc | | ✓ / – | ✓ / ✓ |
| | `device.read` / `.write` | Máy chấm công và gán mã máy (cùng aggregate `Device`) | | | ✓ / ✓ |
| Attendance | `holiday.read` / `.write` | Ngày lễ | | | ✓ / ✓ |
| | `period.read` / `.write` | Kỳ công | ✓ / – | ✓ / – | ✓ / ✓ |
| | `period.close` | Chuyển xác nhận, chốt kỳ | | | ✓ |
| | `period.reopen` | Mở lại kỳ đã chốt | | | |
| | `punch.read` | Lượt chấm thô | ✓ | ✓ | ✓ |
| | `punch.import` | Tải file lượt chấm | | | ✓ |
| | `attendance.read` | Ngày công | ✓ | ✓ | ✓ |
| | `attendance.confirm` | Xác nhận ngày bất thường | | ✓ | |
| | `attendance.recalculate` | Tính lại ngày công | | | ✓ |
| | `timesheet.read` | Bảng công | ✓ | ✓ | ✓ |
| | `timesheet.generate` | Tổng hợp bảng công | | | ✓ |
| | `timesheet.confirm` | Xác nhận bảng công | | ✓ | |
| Request | `approval_flow.read` / `.write` | Các bước duyệt | | | ✓ / ✓ |
| | `request.read` | Xem đơn | ✓ | ✓ | ✓ |
| | `request.create` | Tạo đơn cho chính mình (huỷ đơn: chỉ người tạo, không cần quyền riêng) | ✓ | ✓ | ✓ |
| | `request.approve` | Duyệt, từ chối bước mình là người duyệt | | ✓ | ✓ |
| Access | `user.read` / `.write` | Tài khoản | | | |
| | `role.read` / `.write` | Vai trò và quyền | | | ✓ / – |
| | `audit_log.read` | Nhật ký thao tác | | | ✓ |

34 quyền. `/auth/logout` và `/auth/me` không cần quyền, chỉ cần đăng nhập. HR có `role.read` vì màn hình luồng duyệt cần danh sách vai trò để chọn người duyệt.

---

## 6. Mô hình dữ liệu

Hệ thống còn ở giai đoạn nền nên sửa thẳng `0001_init.sql`.

```sql
CREATE TABLE roles (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    uuid        uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    code        text NOT NULL,
    name        text NOT NULL,
    description text,
    scope       text NOT NULL CHECK (scope IN ('own','branch','all')),
    permissions text[] NOT NULL DEFAULT '{}',     -- mã quyền; code kiểm tra theo danh mục
    is_system   boolean NOT NULL DEFAULT false,   -- admin: mọi quyền, không sửa quyền, không xoá
    created_at  timestamptz NOT NULL DEFAULT now(),
    deleted_at  timestamptz
);
CREATE UNIQUE INDEX uq_roles_code ON roles (code) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX uq_roles_system ON roles (is_system) WHERE is_system;   -- chỉ một vai trò hệ thống

-- users:          role text CHECK (...)            →  role_id bigint NOT NULL REFERENCES roles(id)
--                 bỏ CHECK (role <> 'branch_manager' OR branch_id IS NOT NULL)  (thành U2 trong service)
-- approval_flows: approver_role text CHECK (...)   →  approver_role_id bigint NOT NULL REFERENCES roles(id)
```

Migration chèn sẵn 4 vai trò mặc định với quyền ở mục 5; chỉ `admin` có `is_system = true`. Ba vai trò còn lại là dữ liệu thường: sửa, xoá được qua API.

**Vì sao `permissions text[]` mà không phải hai bảng `permissions` + `role_permissions`:** quyền không phải dữ liệu người dùng quản lý, nó là hằng số của code. Một bảng `permissions` sẽ phải luôn được giữ khớp với code bằng migration, và chưa có truy vấn nào cần join theo quyền. Mảng cho: một aggregate nằm trọn một dòng, một lần khoá, nhật ký trước/sau ghi luôn cả tập quyền. Mã quyền bị xoá khỏi code còn sót trong mảng thì bị bỏ qua khi kiểm tra. Đổi sang bảng nối khi cần gắn dữ liệu cho từng cặp vai trò–quyền (ví dụ phạm vi riêng cho từng quyền).

---

## 7. API

| Method | Đường dẫn | Quyền | Việc |
|---|---|---|---|
| GET | `/permissions` | `role.read` | Danh mục quyền, chia nhóm, để FE vẽ bảng chọn. Chỉ đọc |
| GET | `/roles` | `role.read` | Danh sách; lọc `?q=&scope=`, phân trang |
| GET | `/roles/:id` | `role.read` | Một vai trò kèm tập quyền |
| POST | `/roles` | `role.write` | Tạo: `code`, `name`, `description`, `scope`, `permissions` |
| PATCH | `/roles/:id` | `role.write` | Sửa trường được gửi; `permissions` gửi lên là thay cả tập |
| DELETE | `/roles/:id` | `role.write` | Xoá mềm; đang được dùng trả 409 |

Đổi ở endpoint đã có:

| Endpoint | Đổi |
|---|---|
| `POST`/`PATCH /users` | `role` (chuỗi) → `role_id` (uuid, phải tồn tại) |
| `GET /users`, `/users/:id` | `role` thành `{ id, code, name }`; lọc `?role_id=` |
| `GET /auth/me` | Thêm `role: { id, code, name }`, `scope` (phạm vi hiệu lực), `permissions: [...]` |
| `/employees` | Thu hẹp theo phạm vi của người gọi (mục 4) |
| `/approval-flows` | `approver_role` → `approver_role_id` (uuid); trả `approver_role: { id, code, name }` |

Không thêm mã lỗi mới: các trường hợp 409 (trùng mã, đang được dùng, vai trò hệ thống, admin cuối cùng) dùng `COMMON_CONFLICT` với `message` nói rõ; thiếu quyền và tự nâng quyền (R9, U4) dùng 403 `COMMON_FORBIDDEN`. FE chưa cần rẽ nhánh theo từng trường hợp.

---

## 8. Luồng chính trong code

**Mỗi request**
```
rate limit → protect: kiểm tra token và phiên (như cũ)
→ đọc tài khoản JOIN vai trò trong CÙNG một câu SQL đang có (không thêm truy vấn, không cache)
→ AuthUser { user_id, session_id, permissions, scope: DataScope }   (vai trò hệ thống: permissions = cả danh mục)
→ allow(module, "employee"): GET cần employee.read, method khác cần employee.write;
   route hành động riêng khai quyền riêng (ví dụ /attendance-periods/:id/close → period.close)
→ handler → service áp DataScope vào câu truy vấn
```
Vì tài khoản vốn đã được đọc lại ở mỗi request, đổi quyền của vai trò có hiệu lực ngay ở request kế tiếp và không cần xoá phiên.

**Sửa vai trò** (`src/service/role.rs`, chép khung từ `position`)
```
validate (code, name, scope, từng mã quyền có trong danh mục)
→ transaction: lock vai trò → đọc bản hiện tại
→ merged (hàm thuần): ghép trường gửi lên, kiểm tra R2–R5, R9
→ nếu bỏ request.approve / đổi scope: kiểm tra R7, R8
→ ghi → audit::record (trước/sau)
```

**Gán vai trò cho tài khoản** (`src/service/user.rs`, sửa `merged` hiện có)
```
khoá tài khoản → khoá vai trò hiện tại và vai trò mới (theo thứ tự cố định, để vai trò không đổi giữa chừng)
→ role_id tồn tại → U2 (chi nhánh / nhân viên theo scope) → U3 → U4 → U5 → ghi → audit
```

**Frontend**
```
/auth/me trả permissions → useCan('employee.write') thay cho useCan(HR)
→ navigation.tsx: mỗi mục khai một quyền thay cho danh sách vai trò
→ trang mới /roles: bảng vai trò + form có bảng tick quyền theo nhóm (lấy từ GET /permissions),
   tick write tự tick read
```
FE chỉ ẩn thứ người dùng không làm được; backend mới là nơi chặn.

---

## 9. Domain Events

Chưa có event bus; như các event khác trong base-br.md, hiện tại "xử lý" nghĩa là ghi nhật ký trong cùng transaction.

| Event | Phát ra bởi | Kết quả |
|---|---|---|
| `RoleCreated`, `RoleDeleted` | Role | Nhật ký |
| `RolePermissionsChanged` | Role | Nhật ký trước/sau; có hiệu lực ở request kế tiếp của mọi tài khoản dùng vai trò |
| `UserRoleChanged` | User | Nhật ký; có hiệu lực ở request kế tiếp của tài khoản đó |

---

## 10. Những chỗ đã sửa

| Tầng | File |
|---|---|
| Schema, SQL | `0001_init.sql` (bảng `roles`, đổi `users`, `approval_flows`, 4 vai trò mặc định); `queries/roles.sql`; sửa `queries/users.sql`, `approval_flows.sql`; thêm `roles` vào `RecordAudit`; `seeds/dev_sample.sql`; chạy `sqlc generate` |
| `pkg` | `entities/permission.rs` (danh mục), `entities/role.rs`; sửa `entities/user.rs` (bỏ `ROLES`), `entities/auth.rs` (`AuthUser`), `entities/approval_flow.rs` (bỏ `APPROVER_ROLES`); `validation.rs` thêm kiểm tra danh sách mã quyền |
| `src` | `role` ở 5 tầng + `module/role.rs`; `middleware/role.rs` (`allow` theo quyền, bỏ `MANAGERS`/`ADMINS`); `app.rs`; `service/auth.rs` (`authenticate`, `ensure_admin` tìm vai trò `is_system`); `service/user.rs`; `service/approval_flow.rs`; `service/employee.rs` và `handler/employee.rs` (áp phạm vi) |
| Test (`src/tests`) | `role.rs`: R2, R3, R5, R7, R8, R9, phạm vi hiệu lực, `DataScope`, bộ lọc theo phạm vi, `allow` (GET cần `read`, method khác cần `write`); `user.rs`: U2; `validation.rs`: tập quyền. R6, U4, U5 cần database nên không có unit test: đã thử trên API thật với một database tạm |
| FE | `api/types.ts`, `api/roles.ts`, `auth/RequireAuth.tsx` (`useCan('employee.write')`), `app/navigation.tsx`, mọi trang từng gọi `useCan(HR)`, trang mới `pages/system/RolesPage.tsx`, trang Tài khoản và Luồng duyệt, `lib/permissions.ts`, `lib/labels.ts` (nhãn quyền); bỏ `lib/roles.ts` |
| Tài liệu | `docs/api/auth.md` (thay bảng phân quyền), `organization.md`, `requests.md`, `api-contract.md` (16 → 17 bảng, dòng `/roles`, `/permissions`), `openapi/build.mjs`, `base-br.md` |

Còn lại: áp phạm vi dữ liệu vào lượt chấm, ngày công, bảng công, đơn, cùng lúc với endpoint của chúng; và các route hành động riêng (`period.close`, `request.approve`…) khai quyền riêng khi được làm.

`0001_init.sql` đã đổi, nên database dev đang chạy phải được tạo lại (migration cũ không còn khớp).

---

## 11. Quyết định đã chốt

Bạn đã đồng ý làm theo đề xuất ở cả sáu mục (2026-12-08).

1. **Độ mịn của quyền.** Đề xuất: hai mức `read`/`write` + quyền hành động riêng (34 quyền). Phương án khác: tách `create`/`update`/`delete` (khoảng 55 quyền), bảng tick dài gấp rưỡi mà chưa có vai trò nào cần "được tạo nhưng không được sửa".
2. **Lưu quyền.** Đề xuất: cột `permissions text[]` trên `roles`. Phương án khác: bảng `permissions` + `role_permissions` (lý do ở mục 6).
3. **Phạm vi theo vai trò hay theo từng quyền.** Đề xuất: theo vai trò. Theo từng quyền (ví dụ xem ngày công toàn công ty nhưng chỉ duyệt đơn của chi nhánh mình) linh hoạt hơn nhưng nhân đôi độ phức tạp của form và của mọi câu truy vấn.
4. **Một hay nhiều vai trò mỗi tài khoản.** Đề xuất: một, như bất biến hiện có. Cần tổ hợp thì tạo vai trò mới.
5. **Ba vai trò mặc định `employee`, `branch_manager`, `hr` có được sửa/xoá không.** Đề xuất: có, chỉ `admin` là vai trò hệ thống.
6. **Quyền mặc định của QL với danh mục** (chi nhánh, phòng ban, chức danh, ngày lễ): bảng ở mục 5 để trống như hiện tại. Nếu màn hình của QL cần ô chọn phòng ban thì thêm `department.read` cho vai trò đó, không cần sửa code.
