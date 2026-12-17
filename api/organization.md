# Organization: chi nhánh, phòng ban, nhóm, chức danh, nhân viên, máy chấm công, tài khoản

[← Tổng quan API](api-contract.md)

Cột "Ai" ghi năm vai trò có sẵn: NV = `employee`, TN = `team_lead` (Trưởng nhóm), QL = `branch_manager` (Tổng quản lý), HR = `hr`, AD = `admin`. Đó là mặc định: endpoint đã có kiểm tra theo **quyền** của vai trò (`<tài nguyên>.read` để xem, `.write` để ghi), và admin đổi được quyền của từng vai trò, tạo vai trò mới. Chi tiết ở [auth.md](auth.md#xác-thực-và-phân-quyền).

Bảng: `branches`, `departments`, `teams`, `positions`, `employees`, `devices`, `device_user_mappings`, `users`.

Tất cả các dòng trong bảng này **đã có**. Mỗi tài nguyên có đủ năm thao tác ở [CRUD, phân trang và tìm kiếm dùng chung](conventions.md#crud-phân-trang-và-tìm-kiếm-dùng-chung-đã-có); bảng chỉ ghi phần riêng. Xem cần quyền `.read`, ghi cần quyền `.write` của tài nguyên; `/employees` và `/teams` còn bị thu hẹp theo phạm vi dữ liệu của tài khoản (xem [Xác thực và phân quyền](auth.md#xác-thực-và-phân-quyền)).

| Đường dẫn | Ai | Trường khi tạo (in đậm là bắt buộc) | Lọc danh sách | Ghi chú |
|---|---|---|---|---|
| `/branches` | HR, AD; QL, TN chỉ xem | **`code`**, **`name`**, `address`, `timezone` (mặc định `Asia/Ho_Chi_Minh`), **`work_start_time`**, **`work_end_time`**, `break_minutes`, **`work_weekdays`**, `late_grace_minutes`, `early_leave_grace_minutes` | `status`, `q` | Giờ ra phải sau giờ vào; nghỉ trưa và phút cho phép trễ/sớm phải nằm gọn trong ngày làm; `timezone` phải là tên múi giờ có thật. `PATCH` sửa được mọi trường và `status`. Tạm ngừng bằng `PATCH status: inactive` (409 nếu còn nhân viên đang làm, máy đang bật, tài khoản đang hoạt động, hoặc nhóm chưa xoá phục vụ chi nhánh, kể cả nhóm đã tạm ngừng). `DELETE` là xoá mềm (ghi `deleted_at`), trả 409 nếu còn nhân viên đang làm, còn máy, tài khoản hoặc nhóm chưa xoá. Response có thêm `manager` (Tổng quản lý của chi nhánh, chỉ đọc; xem bên dưới) |
| `/departments` | HR, AD; QL, TN chỉ xem | **`code`**, **`name`** | `status`, `q` | Phòng ban của toàn công ty, độc lập với chi nhánh. Tạm ngừng bằng `PATCH status: inactive`. Tạm ngừng hay `DELETE` (xoá mềm, ghi `deleted_at`) trả 409 nếu còn nhân viên đang làm hoặc còn nhóm chưa xoá thuộc phòng ban |
| `/teams` | HR, AD; QL xem nhóm phục vụ chi nhánh mình, TN xem nhóm mình | **`code`**, **`name`**, **`department_id`**, **`branch_ids`** (danh sách uuid chi nhánh, ít nhất một, mỗi chi nhánh một lần) | `department_id`, `branch_id` (nhóm phục vụ chi nhánh đó), `status`, `q` | Nhóm chuyên môn: người của một phòng ban phục vụ một hay nhiều chi nhánh. Ghi chỉ dành cho tài khoản phạm vi `all`. Trưởng nhóm gán qua `team_id` trên `/users`, không qua `/teams`. `DELETE` là xoá mềm (ghi `deleted_at`). Chi tiết ở [Nhóm](#nhóm) |
| `/positions` | HR, AD; QL, TN chỉ xem | **`code`**, **`name`** | `q` | Chức danh. `DELETE` là xoá mềm (ghi `deleted_at`), trả 409 nếu còn nhân viên giữ chức danh |
| `/employees` | HR, AD; QL chỉ xem chi nhánh mình, TN chỉ xem nhóm mình | **`full_name`**, `phone`, `email`, **`branch_id`**, **`department_id`**, `position_id`, `team_id`, `hired_on` | `branch_id`, `department_id`, `position_id`, `team_id`, `hired_from`, `hired_to`, `status`, `q` | Không gửi `code` khi tạo (gửi thì trả 400): server tự sinh mã theo dạng `<mã phòng ban>-<6 số và chữ ngẫu nhiên>`, ví dụ `LE_TAN-3FA9C2`. Mã không tự đổi khi nhân viên chuyển phòng ban; HR sửa được bằng `PATCH code`. Chi nhánh và phòng ban phải tồn tại và đang hoạt động, nếu không trả 400. `team_id` là nhóm của nhân viên (có thể trống; `PATCH` gửi `null` để rời nhóm): nhóm phải tồn tại, cùng phòng ban với nhân viên và phục vụ chi nhánh của nhân viên; vào một nhóm đã tạm ngừng bị từ chối, người đang ở sẵn thì ở lại được. Sai trả 400. `PATCH` đổi `department_id` hay `branch_id` mà nhóm hiện tại không còn khớp cũng trả 400: gửi kèm `team_id` mới, hoặc `null`. `PATCH` đổi `branch_id` là điều chuyển hẳn, có hiệu lực ngay; lịch sử nằm trong `audit_logs`. Sang làm tạm một ngày thì không sửa gì. Trưởng nhóm (phạm vi `team`) không đổi `branch_id` của ai, kể cả khi vai trò có `employee.write` (403): điều chuyển hẳn là việc của HR. `PATCH` nhận `status` là `active` hoặc `on_leave`. Không có `DELETE` |
| `POST /employees/:id/terminate` | HR, AD | **`terminated_on`** | | Cho nghỉ việc (thay cho xoá): `status` thành `terminated`. Ngày nghỉ không được ở tương lai, không trước `hired_on`. Đã nghỉ rồi trả `EMPLOYEE_TERMINATED`. Nhân viên đã nghỉ không đổi được chi nhánh; muốn nhận lại thì `PATCH` `status: "active"` (kèm `branch_id` mới nếu cần), `terminated_on` tự xoá |
| `/devices` | HR, AD | **`branch_id`**, **`serial`**, `vendor`, `model`, `name`, **`integration`** (`push`, `pull`, `vendor_db`, `file_import`) | `branch_id`, `integration`, `status`, `q` | Máy chấm công. Chi nhánh phải đang hoạt động. Tắt máy bằng `PATCH status: inactive`. `DELETE` là xoá mềm (ghi `deleted_at`), trả 409 nếu máy còn ánh xạ mã |
| `/device-user-mappings` | HR, AD | **`device_id`**, **`device_user_id`**, **`employee_id`**, **`effective_from`**, `effective_to` | `device_id`, `employee_id`, `active_on` (còn hiệu lực vào ngày đó), `q` | Mã trên máy ứng với nhân viên nào, từ ngày nào đến ngày nào (`effective_to: null` là còn hiệu lực). Cùng một mã trên cùng một máy mà khoảng ngày chồng nhau trả 409. `DELETE` là xoá mềm (ghi `deleted_at`) |
| `/users` | AD | **`email`**, **`name`**, **`password`** (8 ký tự trở lên, tối đa 72 byte), **`role_id`**, `branch_id`, `employee_id`, `team_id` | `role_id`, `branch_id`, `status`, `q` | Tài khoản đăng nhập. Không response nào chứa mật khẩu. `role_id` là uuid của một vai trò ở `/roles` (không tồn tại trả 400); response trả `role: { id, code, name }` và `team: { id, code, name }` (hoặc `null`). Vai trò phạm vi `branch` bắt buộc có `branch_id`, phạm vi `own` bắt buộc có `employee_id`. Vai trò phạm vi `team` (trưởng nhóm) bắt buộc có `team_id`, là nhóm tài khoản dẫn, và không nhận `branch_id`; vai trò phạm vi khác không nhận `team_id` (400; đổi sang vai trò khác thì gửi kèm `team_id: null`). `team_id` không tồn tại trả 400. Mỗi nhóm một trưởng nhóm, mỗi chi nhánh một tài khoản có vai trò phạm vi `branch` (Tổng quản lý), kể cả tài khoản đang khoá: tạo hay sửa thành người thứ hai trả 409. Luật này chỉ xét khi tài khoản nhận vị trí (nhóm mới, chi nhánh mới hay vai trò mới), nên sửa tài khoản đang giữ vị trí không bị chặn. Người gọi chỉ đụng được tài khoản có vai trò không nhiều quyền hơn mình (403), và luôn phải còn một admin đang hoạt động (409). `PATCH` đổi được mọi trường, `status` (`active`, `locked`) và đặt lại `password`. Đổi mật khẩu hoặc khoá thì tài khoản bị đăng xuất khỏi mọi thiết bị ngay. `DELETE` là xoá mềm (ghi `deleted_at`): tài khoản bị đăng xuất ngay, không đăng nhập lại được, và email đó tạo lại được. Không ai tự đổi vai trò, tự khoá hay tự xoá chính mình (409), nên luôn còn một admin đăng nhập được |

Danh sách chi nhánh (`GET /branches`) trả bản rút gọn của mỗi chi nhánh, đủ cho bảng và ô chọn:

```json
{
  "id": "5f9215aa-9708-407d-9bf8-d23f905cae7a",
  "code": "Q1",
  "name": "Aura Quận 1",
  "address": null,
  "timezone": "Asia/Ho_Chi_Minh",
  "work_start_time": "08:00:00",
  "work_end_time": "17:00:00",
  "late_grace_minutes": 0,
  "early_leave_grace_minutes": 0,
  "status": "active",
  "manager": { "id": "3fa5cf24-e6c5-4390-92c9-59a725b808e3", "name": "Trần Thị Tổng Quản Lý", "email": "tql.q1@example.com" }
}
```

`break_minutes`, `work_weekdays`, `created_at`, `updated_at` chỉ có ở `GET /branches/:id` và trong kết quả của tạo, sửa, xoá.

`manager` là Tổng quản lý của chi nhánh: tài khoản chưa xoá có vai trò phạm vi `branch` và `branch_id` là chi nhánh này; `null` khi chưa có. Có ở cả danh sách lẫn `GET /branches/:id`. Trường này chỉ đọc: không gửi được qua `/branches`, mà gán bằng `role_id` và `branch_id` trên `/users`. Mỗi chi nhánh có nhiều nhất một Tổng quản lý (xem `/users` ở trên).

Bản ghi nhân viên trả về:

```json
{
  "id": "96e83fff-9135-4702-bc23-2c4e11b0a3d7",
  "code": "NV001",
  "full_name": "Nhân viên mẫu 1",
  "phone": null,
  "email": null,
  "branch": { "id": "c5857756-2f3d-4b7a-8a5d-530112077761", "code": "Q7", "name": "Aura Quận 7" },
  "department": { "id": "e2046b6b-7a60-41fe-a50c-4a82eafc443d", "code": "CHUYEN_MON", "name": "Chuyên môn" },
  "position": { "id": "0b6f0a55-51a3-4c8e-9a53-1f0a7d0c2f11", "code": "BS", "name": "Bác sĩ" },
  "team": { "id": "8944a652-bccd-4688-953b-4545fcac71a0", "code": "CM_Q7", "name": "Chuyên môn Quận 7" },
  "hired_on": "2026-01-05",
  "terminated_on": null,
  "status": "active",
  "created_at": "2026-12-07T06:50:31.519896Z",
  "updated_at": "2026-12-07T06:50:31.519896Z"
}
```

`position` là `null` khi nhân viên chưa có chức danh, `team` là `null` khi nhân viên chưa thuộc nhóm nào.

## Nhóm

Nhóm là người của một phòng ban (chuyên môn) phục vụ một hay nhiều chi nhánh: nhóm EN đi cả Q1, Q7, GV là một nhóm, không phải ba. Mỗi nhân viên thuộc nhiều nhất một nhóm (`team_id` trên `/employees`); mỗi nhóm có nhiều nhất một trưởng nhóm, là tài khoản có vai trò phạm vi `team` (`team_id` trên `/users`).

Bản ghi nhóm trả về (danh sách, `GET /teams/:id`, và kết quả của tạo, sửa, xoá):

```json
{
  "id": "8944a652-bccd-4688-953b-4545fcac71a0",
  "code": "CM_Q7",
  "name": "Chuyên môn Quận 7",
  "department": { "id": "e2046b6b-7a60-41fe-a50c-4a82eafc443d", "code": "CHUYEN_MON", "name": "Chuyên môn" },
  "branches": [
    { "id": "5f9215aa-9708-407d-9bf8-d23f905cae7a", "code": "Q1", "name": "Aura Quận 1" },
    { "id": "c5857756-2f3d-4b7a-8a5d-530112077761", "code": "Q7", "name": "Aura Quận 7" }
  ],
  "lead": { "id": "125c24c9-6488-4db6-86e0-8e96cc31229b", "name": "Nguyễn Thị Mai Anh", "email": "maianh@example.com" },
  "member_count": 5,
  "status": "active",
  "created_at": "2026-12-17T03:12:44.120931Z",
  "updated_at": "2026-12-17T03:12:44.120931Z"
}
```

| Trường | Ý nghĩa |
|---|---|
| `department` | Phòng ban của nhóm; mọi thành viên thuộc phòng ban này |
| `branches` | Các chi nhánh nhóm phục vụ, xếp theo mã; chi nhánh của mỗi thành viên là một trong số đó |
| `lead` | Trưởng nhóm `{ id, name, email }`, hoặc `null` khi chưa có. Chỉ đọc: gán bằng `team_id` trên `/users` |
| `member_count` | Số nhân viên của nhóm chưa nghỉ việc (`active`, `on_leave`) |

- **Tạo** (`POST /teams`): `code`, `name`, `department_id`, `branch_ids`. Nhóm mới ở `status: active`. `branch_ids` rỗng hay có chi nhánh lặp lại trả 400. Phòng ban hay một chi nhánh không tồn tại hoặc đã tạm ngừng trả 400. Mã trùng với một nhóm chưa xoá trả 409.
- **Sửa** (`PATCH /teams/:id`): `code`, `name`, `department_id`, `branch_ids` (gửi là thay cả danh sách), `status` (`active`, `inactive`). Phòng ban hay chi nhánh đã tạm ngừng chỉ được giữ nếu nhóm đang có sẵn; thêm mới thì trả 400.
- **Xoá** (`DELETE /teams/:id`): xoá mềm (ghi `deleted_at`); mã tạo lại được sau khi xoá.
- **409**:
  - Tạm ngừng (`status: inactive`) hay xoá nhóm còn nhân viên chưa nghỉ việc hoặc còn trưởng nhóm. Chuyển người sang nhóm khác (`team_id` trên `/employees`) và gỡ trưởng nhóm (`/users`) trước.
  - Đổi `department_id`, hay bỏ một chi nhánh khỏi `branch_ids`, mà còn thành viên chưa nghỉ việc không còn khớp (khác phòng ban, hoặc ở chi nhánh không còn trong danh sách). Chuyển họ sang nhóm khác trước.
- **Phạm vi**: danh sách và một bản ghi bị thu hẹp theo phạm vi của tài khoản. `all` thấy mọi nhóm. `branch` thấy nhóm phục vụ chi nhánh mình; lọc `?branch_id=` chi nhánh khác trả 403. `team` chỉ thấy nhóm mình dẫn. `own` chỉ thấy nhóm mình thuộc về. Nhóm ngoài phạm vi trả 404.
- **Ghi** (`POST`, `PATCH`, `DELETE`) cần `team.write` và phạm vi đang áp là `all`, vì nhóm trải qua nhiều chi nhánh. Tài khoản phạm vi khác nhận 403, kể cả khi vai trò có `team.write`. Vai trò phạm vi khác `all` không giữ được `team.write` (400 khi tạo, sửa vai trò).
- Chi nhánh hay phòng ban đang được nhóm dùng thì không tạm ngừng, không xoá được (409; xem `/branches`, `/departments` ở trên).
