# Đăng nhập, phân quyền và nhật ký

[← Tổng quan API](api-contract.md)

Cột "Ai" ghi năm vai trò có sẵn: NV = `employee`, TP = `department_head` (Trưởng phòng), QL = `branch_manager` (Tổng quản lý), HR = `hr`, AD = `admin`. Đó là mặc định: endpoint đã có kiểm tra theo **quyền** của vai trò (`<tài nguyên>.read` để xem, `.write` để ghi), và admin đổi được quyền của từng vai trò, tạo vai trò mới. Chi tiết ở [auth.md](auth.md#xác-thực-và-phân-quyền).

## Endpoint

| Method | Đường dẫn | Ai | Ý nghĩa |
|---|---|---|---|
| GET | `/audit-logs`, `/audit-logs/:id` | `audit_log.read` (HR, AD) | **Đã có.** Nhật ký thao tác, mới nhất trước, chỉ đọc. Lọc `?entity=&entity_id=&actor_id=&via=&from=&to=`, phân trang như mọi danh sách. Xem [Nhật ký thao tác](#nhật-ký-thao-tác) |
| POST | `/auth/login` | công khai | **Đã có.** Gửi `email`, `password`; đúng thì 200, access token và cookie refresh. Xem [Đăng nhập](#đăng-nhập) |
| POST | `/auth/refresh` | công khai | **Đã có.** Không có body: server đọc refresh token từ cookie `__Host-hr_refresh`, trả access token mới và đặt cookie mới; token cũ hết hiệu lực ngay |
| POST | `/auth/logout` | đã đăng nhập | **Đã có.** Kết thúc phiên của thiết bị đang gọi và xoá cookie; các thiết bị khác không bị ảnh hưởng |
| GET | `/auth/me` | đã đăng nhập | **Đã có.** Tài khoản, vai trò, nhân viên gắn kèm, chi nhánh được xem, phòng ban đang làm trưởng phòng, phạm vi dữ liệu và danh sách quyền |
| GET | `/permissions` | `role.read` | **Đã có.** Danh mục quyền, chia nhóm; do code định nghĩa, chỉ đọc |
| CRUD | `/roles` | `role.read` / `role.write` | **Đã có.** Vai trò: `code`, `name`, `description`, `scope` (`own`, `department`, `branch`, `all`), `permissions`. Lọc `?scope=`, `?q=` |
| POST | `/auth/change-password` | đã đăng nhập | Đề xuất |

Mọi endpoint trừ `/auth/login` và `/auth/refresh` yêu cầu header `Authorization: Bearer <access_token>`.

### Đăng nhập

Kết quả 200 của `/auth/login` và `/auth/refresh`:

```json
{
  "access_token": "<JWT>",
  "access_token_expires_at": "2026-12-07T10:00:00Z",
  "refresh_token_expires_at": "2026-12-14T09:45:00Z"
}
```

kèm hai header:

```
Set-Cookie: __Host-hr_refresh=<chuỗi ngẫu nhiên>; Path=/; Max-Age=604800; HttpOnly; Secure; SameSite=Strict
Cache-Control: no-store
```

- **Refresh token không bao giờ nằm trong body**, chỉ trong cookie `HttpOnly`: JavaScript của trang, kể cả script bị chèn vào, không đọc được nó. `SameSite=Strict` và tiền tố `__Host-` (bắt buộc `Secure`, `Path=/`, không có `Domain`) giữ cookie chỉ cho đúng tên miền của hệ thống.
- **FE giữ access token trong bộ nhớ**, không ghi vào `localStorage`. Mở trang mới hay tải lại trang thì FE gọi `POST /auth/refresh` (trình duyệt tự gửi cookie) để lấy access token; 401 nghĩa là chưa đăng nhập. Các tab chia nhau token qua `BroadcastChannel` và chỉ một tab làm mới mỗi lần (Web Locks), vì refresh token gửi lại lần hai sẽ xoá cả phiên.
- `/auth/refresh` thiếu cookie hoặc bị từ chối trả 401 và xoá cookie (`Max-Age=0`). `/auth/logout` cũng xoá cookie.
- Cookie `Secure` vẫn chạy trên `http://localhost` ở Chrome, Edge, Firefox khi phát triển; Safari có thể không nhận, nên dùng trình duyệt khác để chạy thử.

| Trường hợp | Kết quả |
|---|---|
| Thiếu `email` hoặc `password` | 400 |
| Sai email, sai mật khẩu, tài khoản bị khoá | 401, không nói rõ phần nào sai |
| Email này, từ IP này, đã sai mật khẩu `MAX_LOGIN_FAILURES` lần | 429 |

Kết quả của `/auth/me`:

```json
{ "id": "<uuid>", "email": "admin@example.com", "name": "Admin",
  "role": { "id": "<uuid>", "code": "admin", "name": "Quản trị hệ thống" }, "status": "active",
  "employee": null, "branch": null, "department": null,
  "last_login_at": "2026-12-07T09:45:00Z", "created_at": "2026-12-07T06:50:31Z",
  "scope": "all", "permissions": ["branch.read", "branch.write", "…"] }
```

`department` là phòng ban tài khoản làm trưởng phòng `{ id, code, name }`, chỉ có khi vai trò có phạm vi `department` (khi đó `branch` là chi nhánh nó phụ trách); còn lại là `null`. `/users` trả cùng hình dạng này, trừ `scope` và `permissions`. FE dùng `permissions` để ẩn hiện menu và nút; backend mới là nơi chặn.

Cách token được quản lý để một token bị lộ không dùng được lâu:

- **Mỗi lần đăng nhập là một phiên** lưu trong Redis, có số phiên bản (`ver`) bắt đầu từ 1. Access token ghi số phiên bản lúc nó được cấp.
- **Mỗi request, server so số phiên bản** trong token với số hiện tại trong Redis. Lệch là từ chối 401, dù token chưa hết hạn.
- **Làm mới token thì phiên bản tăng 1**: access token và refresh token cũ hết hiệu lực ngay lập tức. FE gọi `/auth/refresh` khi mở trang và khi nhận 401, rồi dùng access token mới; cookie mới do trình duyệt tự giữ.
- **Refresh token chỉ dùng được một lần.** Nếu một refresh token cũ bị gửi lại (dấu hiệu bị lộ), server xoá cả phiên: cả kẻ lấy trộm lẫn người dùng thật đều phải đăng nhập lại.
- **Đăng xuất xoá phiên**, nên cả hai token chết ngay.
- **Mỗi request, server đọc lại tài khoản cùng vai trò của nó**: tài khoản bị khoá bị từ chối 401 ngay; đổi vai trò của tài khoản, hay đổi quyền của vai trò, có hiệu lực ngay ở request kế tiếp, không cần đăng nhập lại.
- **Admin đặt lại mật khẩu hoặc khoá một tài khoản** thì mọi phiên của tài khoản đó, trên mọi thiết bị, bị xoá.
- **Redis chỉ giữ mã băm của refresh token**, không giữ token gốc. Redis mất dữ liệu thì mọi người phải đăng nhập lại, không token cũ nào sống lại.
- **Sai mật khẩu `MAX_LOGIN_FAILURES` lần** trong `LOGIN_FAILURE_WINDOW_SECS` giây thì cặp email + IP đó bị từ chối với 429 cho tới khi hết thời gian. Đếm theo cả IP nên người ở nơi khác không khoá được tài khoản của bạn bằng cách cố tình gõ sai; cùng một IP thì vẫn bị chặn. Đăng nhập thành công xoá bộ đếm.

Thời hạn và giới hạn đặt trong `hr_crm_be/.env`: `ACCESS_TTL_SECS` (hiện 900 = 15 phút), `REFRESH_TTL_SECS` (604800 = 7 ngày), `MAX_LOGIN_FAILURES` (5), `LOGIN_FAILURE_WINDOW_SECS` (900 = 15 phút).

Giới hạn số request (rate limit), đếm theo địa chỉ IP của client trong Redis:

| Phạm vi | Biến trong `.env` | Hiện tại |
|---|---|---|
| Mọi endpoint dưới `/api/v1` cộng lại | `RATE_LIMIT_MAX_REQUESTS` | 300 request mỗi 60 giây |
| Riêng `/auth/login` và `/auth/refresh`, đếm riêng | `RATE_LIMIT_AUTH_MAX_REQUESTS` | 20 request mỗi 60 giây |
| Độ dài khoảng đếm | `RATE_LIMIT_WINDOW_SECS` | 60 giây |

Vượt giới hạn thì trả 429 trước cả bước kiểm tra token. `/health` không bị giới hạn. Cả một văn phòng dùng chung một đường mạng được tính là một IP, nên các con số trên cần đủ rộng cho số người dùng cùng lúc.

Tài khoản admin đầu tiên được tạo khi API khởi động từ `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` trong `.env`, nếu chưa có tài khoản với email đó. Đổi `ADMIN_PASSWORD` sau này không đổi mật khẩu của tài khoản đã tồn tại.

## Xác thực và phân quyền

**Đã có.** Thiết kế đầy đủ ở [tài liệu DDD về vai trò và quyền](../domain%20driven-desgin/role-permission.md).

Mỗi tài khoản có đúng một **vai trò**. Vai trò là dữ liệu do người dùng quản lý (`/roles`), gồm hai thứ độc lập:

- **Quyền** (`permissions`): được làm gì. Mã dạng `<tài nguyên>.<hành động>`, lấy từ `GET /permissions`.
- **Phạm vi dữ liệu** (`scope`): trên dữ liệu của ai.

### Quyền

| Nhóm endpoint | Quyền cần có |
|---|---|
| `/auth/logout`, `/auth/me` | Chỉ cần đăng nhập |
| `/branches`, `/departments`, `/positions`, `/employees`, `/holidays`, `/approval-flows`, `/users`, `/roles` | `GET` cần `<tên>.read`; method khác cần `<tên>.write`. Tên: `branch`, `department`, `position`, `employee`, `holiday`, `approval_flow`, `user`, `role` |
| `/devices`, `/device-user-mappings` | `device.read` / `device.write` (mã trên máy là một phần của máy) |
| `/attendance-periods` | `period.read` / `period.write` |
| `/permissions` | `role.read` |

Thiếu quyền nhận 403 `COMMON_FORBIDDEN`. Danh mục có 40 quyền (thêm nhóm "Điều phối": `staffing_rule.*`, `support_request.*`, `support_assignment.*`, xem [dispatch.md](dispatch.md)); ngoài `read`/`write` còn các quyền hành động dành cho endpoint chưa làm: `period.close`, `period.reopen`, `punch.read`, `punch.import`, `attendance.read`, `attendance.confirm`, `attendance.recalculate`, `timesheet.read`, `timesheet.generate`, `timesheet.confirm`, `request.read`, `request.create`, `request.approve`, `audit_log.read`.

Quy tắc của một tập quyền (sai trả 400): mỗi mã phải có trong danh mục, không lặp, và quyền nào cũng phải kèm `.read` của cùng tài nguyên (`employee.write` cần `employee.read`). Ba quyền quản lý truy cập `user.read`, `user.write`, `role.write` chỉ dành cho vai trò phạm vi `all`: người quản lý tài khoản hay vai trò cấp được quyền vào mọi chi nhánh, kể cả cho chính mình.

### Phạm vi dữ liệu

| `scope` của vai trò | Tài khoản thấy dữ liệu của ai | Tài khoản bắt buộc có |
|---|---|---|
| `own` | Chỉ nhân viên gắn với tài khoản | `employee_id` |
| `department` | Nhân viên của phòng ban tài khoản làm trưởng phòng, ở chi nhánh của tài khoản | `department_id` và `branch_id` |
| `branch` | Nhân viên của chi nhánh của tài khoản | `branch_id` |
| `all` | Mọi chi nhánh; nhưng nếu tài khoản có `branch_id` thì chỉ chi nhánh đó | |

- Phạm vi chỉ áp cho dữ liệu của nhân viên. **Đã áp** cho `/employees`; lượt chấm, ngày công, bảng công, đơn sẽ áp cùng lúc các endpoint đó được làm. Danh mục chung (chi nhánh, phòng ban, chức danh, ngày lễ, kỳ công, máy, tài khoản, vai trò) chỉ cần quyền.
- Danh sách: server tự thu hẹp theo phạm vi, không tin tham số FE gửi. Lọc `?branch_id=` ngoài phạm vi trả `403`; với phạm vi `department`, lọc `/employees?department_id=` phòng ban khác cũng trả `403`.
- Một bản ghi ngoài phạm vi trả `404`, như thể không tồn tại.
- Ghi: tài khoản phạm vi `branch` chỉ tạo, sửa nhân viên trong chi nhánh của mình và không điều chuyển người ra ngoài (403). Phạm vi `department` (nếu vai trò có `employee.write`) chỉ tạo, sửa nhân viên của phòng ban mình ở chi nhánh mình, và không đưa người ra khỏi phòng ban hay chi nhánh đó (403). Phạm vi `own` không ghi được dữ liệu nhân viên (403).
- Tài khoản thiếu thứ mà phạm vi của vai trò cần (chi nhánh, phòng ban hay nhân viên) không thấy nhân viên nào.
- `/auth/me` trả `scope` là phạm vi đang áp cho tài khoản.
- Tài khoản có phạm vi đang áp khác `all` (vai trò `branch`, `department`, `own`, hoặc vai trò `all` nhưng tài khoản có `branch_id`) không dùng được `user.read`, `user.write`, `role.write`, kể cả khi vai trò có; `/auth/me` không liệt kê chúng và endpoint trả 403.

### Vai trò có sẵn

Migration tạo năm vai trò. Bốn vai trò sau `admin` sửa, xoá được qua `/roles`.

| Vai trò | `scope` | Quyền mặc định |
|---|---|---|
| `admin` | `all` | **Vai trò hệ thống** (`is_system`): luôn có mọi quyền, kể cả quyền thêm vào code sau này. Chỉ đổi được tên và mô tả; không xoá được |
| `hr` | `all` | Xem và ghi: chi nhánh, phòng ban, chức danh, nhân viên, máy, ngày lễ, kỳ công, luồng duyệt. Thêm `period.close`, `punch.*`, `attendance.read`, `attendance.recalculate`, `timesheet.read`, `timesheet.generate`, `request.*`, `role.read`, `audit_log.read`, `staffing_rule.*`, `support_request.*`, `support_assignment.*` |
| `branch_manager` "Tổng quản lý" | `branch` | Chỉ xem để giám sát chi nhánh: `branch.read`, `department.read`, `position.read`, `employee.read`, `period.read`, `punch.read`, `attendance.read`, `timesheet.read`, `request.read`, `staffing_rule.read`, `support_request.read`, `support_assignment.read`. Mỗi chi nhánh có nhiều nhất một tài khoản dùng vai trò phạm vi `branch` |
| `department_head` "Trưởng phòng" | `department` | Duyệt đơn và theo dõi nhân viên của phòng ban mình tại chi nhánh mình: `branch.read`, `department.read`, `position.read`, `employee.read`, `period.read`, `punch.read`, `attendance.read`, `timesheet.read`, `request.read`, `request.create`, `request.approve`, `staffing_rule.*`, `support_request.*`, `support_assignment.*`; không có `employee.write`. Mỗi phòng ban ở mỗi chi nhánh có nhiều nhất một trưởng phòng |
| `employee` | `own` | `period.read`, `punch.read`, `attendance.read`, `timesheet.read`, `request.read`, `request.create`, `support_assignment.read` (xem mình được điều đi đâu) |

Migration `0004_teams.sql` đổi `branch_manager` (trước là "Quản lý chi nhánh", có thêm `attendance.confirm`, `timesheet.confirm`, `request.create`, `request.approve`) thành "Tổng quản lý" chỉ xem như trên; bước này chỉ chạy khi vai trò còn giữ tên mặc định và không bước duyệt nào dùng nó, để không đè lên vai trò người dùng đã sửa. Migration đó cũng thêm nhóm và trưởng nhóm (`team_lead`), nay đã bỏ: `0007_teams_to_department_heads.sql` đổi vai trò phạm vi `team` tại chỗ sang `department` (các bước duyệt vẫn trỏ đúng vai trò), đổi `team_lead` thành `department_head` "Trưởng phòng", bỏ `team.read`, `team.write` khỏi mọi vai trò; mỗi phòng ban giữ một trưởng phòng (tài khoản tạo sớm nhất), các trưởng nhóm còn lại thành `employee`. `0008_department_head_branch.sql` gắn trưởng phòng với một chi nhánh: tài khoản trưởng phòng chưa có chi nhánh lấy chi nhánh của nhân viên gắn với nó; tài khoản không gắn nhân viên thì vẫn chưa có chi nhánh và không thấy gì cho tới khi được gán. `0010_dispatch_support.sql` thêm quyền điều phối như bảng trên cho `hr`, `department_head`, `branch_manager` và `employee`; vai trò đã có các quyền đó thì giữ nguyên.

### Trưởng phòng và Tổng quản lý

Trưởng phòng là tài khoản có vai trò phạm vi `department`, `department_id` là phòng ban nó làm trưởng phòng và `branch_id` là chi nhánh nó phụ trách: mỗi chi nhánh có trưởng phòng riêng của từng phòng ban. `/departments` trả các trưởng phòng ở `heads`. Tổng quản lý là tài khoản có vai trò phạm vi `branch` và `branch_id` là chi nhánh nó giám sát; `/branches` trả tài khoản đó ở `manager`.

| Quy tắc | Trả về |
|---|---|
| Tài khoản có vai trò phạm vi `department` thiếu `department_id` hoặc thiếu `branch_id` | 400 |
| Tài khoản có vai trò phạm vi khác `department` mà có `department_id`; đổi tài khoản sang vai trò khác thì gửi kèm `department_id: null` | 400 |
| `department_id` hay `branch_id` không tồn tại, hoặc đã xoá | 400 |
| Mỗi phòng ban ở mỗi chi nhánh một trưởng phòng: tạo hay sửa tài khoản thành trưởng phòng thứ hai của cùng phòng ban ở cùng chi nhánh, kể cả khi người kia đang bị khoá (`message`: `the department already has a head at this branch`) | 409 |
| Mỗi chi nhánh một Tổng quản lý: tạo hay sửa tài khoản thành tài khoản thứ hai có vai trò phạm vi `branch` ở cùng chi nhánh, kể cả khi người kia đang bị khoá | 409 |
| `PATCH /roles/:id` để vai trò có phạm vi `department` mà còn tài khoản dùng nó chưa có phòng ban, hay đổi vai trò ra khỏi `department` khi còn tài khoản đang làm trưởng phòng. Chuyển các tài khoản sang vai trò khác trước | 409 |
| `PATCH /roles/:id` đổi vai trò sang phạm vi `branch` mà một chi nhánh sẽ có hai tài khoản phạm vi `branch` | 409 |

### Chống tự nâng quyền và mất quyền quản trị

| Quy tắc | Trả về |
|---|---|
| Tạo hoặc sửa vai trò: chỉ thêm được quyền mà chính người gọi đang có | 403 |
| Vai trò phạm vi `branch`, `department` hoặc `own` có `user.read`, `user.write` hay `role.write`, kể cả khi đổi phạm vi của vai trò đang có các quyền đó. Không có quy tắc này, người quản lý chi nhánh được cấp `role.write` có thể tự đổi vai trò của mình sang `all` | 400 |
| Gán `branch_id` cho tài khoản có vai trò mang `user.read`, `user.write` hay `role.write` (gồm vai trò hệ thống): bị gắn chi nhánh, tài khoản sẽ mất các quyền đó, và admin cuối cùng tự gắn chi nhánh thì không còn ai quản lý được tài khoản | 400 |
| Tạo, sửa, xoá tài khoản: vai trò hiện tại và vai trò mới của tài khoản đó phải có tập quyền nằm trong tập quyền của người gọi. Nhờ vậy người có `user.write` không đặt lại được mật khẩu của admin để chiếm tài khoản | 403 |
| Không ai tự đổi vai trò, tự khoá hay tự xoá chính mình | 409 |
| Luôn còn ít nhất một tài khoản đang hoạt động có vai trò hệ thống: gỡ vai trò, khoá hay xoá tài khoản admin cuối cùng bị từ chối | 409 |
| Vai trò hệ thống: không sửa `code`, `scope`, `permissions`; không xoá | 409 |
| Xoá vai trò còn tài khoản hoặc bước duyệt đang dùng | 409 |
| Đổi vai trò sang `branch` khi còn tài khoản chưa có chi nhánh; sang `own` khi còn tài khoản chưa gắn nhân viên; sang `department` khi còn tài khoản chưa có phòng ban, hay ra khỏi `department` khi còn tài khoản đang làm trưởng phòng; hay sang `branch` làm một chi nhánh có hai Tổng quản lý (xem [Trưởng phòng và Tổng quản lý](#trưởng-phòng-và-tổng-quản-lý)) | 409 |
| Vai trò đang là người duyệt của một bước duyệt: bỏ `request.approve` hoặc đổi sang `own` | 409 |

Các lỗi 409 trên dùng mã `COMMON_CONFLICT`, `message` nói rõ trường hợp.

- Đăng nhập đã có; phiên đăng nhập nằm trong Redis, không nằm trong schema.
- FE giữ kết quả `/auth/me` cho tới khi tải lại trang, nên menu của một người đang mở trang chỉ đổi theo quyền mới sau khi họ tải lại; backend thì chặn ngay.

## Nhật ký thao tác

Mỗi thao tác ghi (tạo, sửa, xoá, cho nghỉ việc) tạo một dòng `audit_logs` trong cùng transaction với thay đổi. Nhật ký chỉ đọc: không có endpoint tạo, sửa hay xoá (405).

```json
{
  "id": "0d3c6a0e-6a53-4d8b-9a55-2f1f3f1f7c11",
  "created_at": "2026-12-08T06:53:47.136853Z",
  "actor": { "id": "7c1e…", "name": "Nguyễn Thị HR" },
  "via": "assistant",
  "entity": "positions",
  "entity_id": "c0ed1019-35c6-4f7a-938c-8cac542afbbe",
  "action": "create",
  "reason": null,
  "before": null,
  "after": { "id": "c0ed1019-…", "code": "DD", "name": "Điều dưỡng" }
}
```

| Trường | Ý nghĩa |
|---|---|
| `actor` | Tài khoản **ra lệnh**. Thao tác nhờ trợ lý AI làm vẫn ghi tài khoản của người dùng, không có "tài khoản AI" |
| `via` | `user`: người dùng tự thao tác. `assistant`: trợ lý AI thực hiện theo lệnh của `actor` (request mang header `X-Client-Via: assistant`; giá trị khác trả 400). `system`: tác vụ theo dõi chấm công tự làm ([dispatch.md](dispatch.md#tác-vụ-theo-dõi-chấm-công)); khi đó `actor` là `null` |
| `entity`, `entity_id` | Tên bảng và uuid của bản ghi bị đổi. `entity` là một trong: `branches`, `departments`, `positions`, `employees`, `users`, `roles`, `devices`, `device_user_mappings`, `holidays`, `approval_flows`, `attendance_periods`, `staffing_rules`, `support_requests`, `support_assignments` |
| `action` | `create`, `update`, `delete`, `terminate`; với yêu cầu hỗ trợ thêm `cancel`, `expire` |
| `before`, `after` | Bản ghi trước và sau thay đổi, đúng hình dạng API trả lúc đó (không có mật khẩu). `before` là `null` khi tạo, `after` là `null` khi xoá |

- Lọc: `entity` và `via` phải là giá trị trong danh sách (sai trả 400); `entity_id`, `actor_id` là uuid; `from`, `to` là ngày (`YYYY-MM-DD`) tính theo giờ Việt Nam, `from` không sau `to`.
- Tài khoản phạm vi `all` xem được thao tác của mọi người. Phạm vi `branch`, `department` hoặc `own` chỉ xem được thao tác của chính mình (lọc `actor_id` của người khác trả 403), vì nhật ký chứa dữ liệu của mọi chi nhánh.
