# Organization: chi nhánh, phòng ban, chức danh, nhân viên, máy chấm công, tài khoản

[← Tổng quan API](api-contract.md)

Cột "Ai" ghi năm vai trò có sẵn: NV = `employee`, TP = `department_head` (Trưởng phòng), QL = `branch_manager` (Tổng quản lý), HR = `hr`, AD = `admin`. Đó là mặc định: endpoint đã có kiểm tra theo **quyền** của vai trò (`<tài nguyên>.read` để xem, `.write` để ghi), và admin đổi được quyền của từng vai trò, tạo vai trò mới. Chi tiết ở [auth.md](auth.md#xác-thực-và-phân-quyền).

Bảng: `branches`, `departments`, `positions`, `employees`, `devices`, `device_user_mappings`, `users`.

Tất cả các dòng trong bảng này **đã có**. Mỗi tài nguyên có đủ năm thao tác ở [CRUD, phân trang và tìm kiếm dùng chung](conventions.md#crud-phân-trang-và-tìm-kiếm-dùng-chung-đã-có); bảng chỉ ghi phần riêng. Xem cần quyền `.read`, ghi cần quyền `.write` của tài nguyên; `/employees` còn bị thu hẹp theo phạm vi dữ liệu của tài khoản (xem [Xác thực và phân quyền](auth.md#xác-thực-và-phân-quyền)).

| Đường dẫn | Ai | Trường khi tạo (in đậm là bắt buộc) | Lọc danh sách | Ghi chú |
|---|---|---|---|---|
| `/branches` | HR, AD; QL, TP chỉ xem | **`code`**, **`name`**, `address`, `timezone` (mặc định `Asia/Ho_Chi_Minh`), **`work_start_time`**, **`work_end_time`**, `break_minutes`, **`work_weekdays`**, `late_grace_minutes`, `early_leave_grace_minutes`, `absent_after_minutes` (mặc định 60), `support_wait_minutes` (mặc định 120) | `status`, `q` | Giờ ra phải sau giờ vào; nghỉ trưa và phút cho phép trễ/sớm phải nằm gọn trong ngày làm; `absent_after_minutes` (quá bao nhiêu phút sau giờ bắt đầu chưa chấm vào thì coi là vắng) phải lớn hơn `late_grace_minutes` và không quá 720. `support_wait_minutes` là số phút một yêu cầu hỗ trợ của chi nhánh chờ người, tính từ lúc tạo, trước khi hết hạn (không quá giờ kết thúc làm việc của ngày cần người; xem [dispatch.md](dispatch.md#yêu-cầu-hỗ-trợ)); từ 15 đến 1440, ngoài khoảng trả 400 `support_wait_minutes must be between 15 and 1440`. Danh sách không có `break_minutes`, `work_weekdays`, `absent_after_minutes`, `support_wait_minutes`: xem một chi nhánh để có; `timezone` phải là tên múi giờ có thật. `PATCH` sửa được mọi trường và `status`. Tạm ngừng bằng `PATCH status: inactive` (409 nếu còn nhân viên đang làm, máy đang bật hoặc tài khoản đang hoạt động, kể cả trưởng phòng phụ trách chi nhánh). `DELETE` là xoá mềm (ghi `deleted_at`), trả 409 nếu còn nhân viên đang làm, còn máy hoặc tài khoản chưa xoá. Response có thêm `manager` (Tổng quản lý của chi nhánh, chỉ đọc; xem bên dưới) |
| `/departments` | HR, AD; QL, TP chỉ xem | **`code`**, **`name`** | `status`, `q` | Phòng ban của toàn công ty, độc lập với chi nhánh. Tạm ngừng bằng `PATCH status: inactive`. Tạm ngừng hay `DELETE` (xoá mềm, ghi `deleted_at`) trả 409 nếu còn nhân viên đang làm, còn chức danh chưa xoá thuộc phòng ban, hoặc còn tài khoản chưa xoá làm trưởng phòng của phòng ban ở bất kỳ chi nhánh nào. Response có thêm `heads` (trưởng phòng ở từng chi nhánh, chỉ đọc). Chi tiết ở [Phòng ban và trưởng phòng](#phòng-ban-và-trưởng-phòng) |
| `/positions` | HR, AD; QL, TP chỉ xem | **`code`**, **`name`**, `department_id` (bỏ trống hay `null`: dùng chung cho mọi phòng ban), `is_manager` (chức danh quản lý; bỏ trống: `false`) | `department_id` (chức danh của phòng ban đó, không kèm chức danh dùng chung), `is_manager`, `q` | Chức danh, thuộc một phòng ban hoặc dùng chung. Phòng ban không tồn tại hay đã tạm ngừng trả 400. Chuyển chức danh sang phòng ban khác khi còn nhân viên phòng khác giữ nó trả 409. `DELETE` là xoá mềm (ghi `deleted_at`), trả 409 nếu còn nhân viên giữ chức danh. Yêu cầu hỗ trợ không xin chức danh quản lý, người giữ nó không được cho mượn. Chi tiết ở [Chức danh theo phòng ban](#chức-danh-theo-phòng-ban) |
| `/employees` | HR, AD; QL chỉ xem chi nhánh mình, TP chỉ xem phòng ban mình ở chi nhánh mình | **`full_name`**, `phone`, `email`, **`branch_id`**, **`department_id`**, `position_id`, `hired_on` | `branch_id`, `department_id`, `position_id`, `hired_from`, `hired_to`, `status`, `q` | Không gửi `code` khi tạo (gửi thì trả 400): server tự sinh mã theo dạng `<mã phòng ban>-<6 số và chữ ngẫu nhiên>`, ví dụ `LE_TAN-3FA9C2`. Mã không tự đổi khi nhân viên chuyển phòng ban; HR sửa được bằng `PATCH code`. Chi nhánh và phòng ban phải tồn tại và đang hoạt động, nếu không trả 400. `position_id` phải là chức danh của phòng ban của nhân viên hoặc chức danh dùng chung, nếu không trả 400; `PATCH` đổi `department_id` mà chức danh hiện tại thuộc phòng ban cũ cũng trả 400: gửi kèm `position_id` mới, hoặc `null`. `PATCH` đổi `branch_id` là điều chuyển hẳn, có hiệu lực ngay; lịch sử nằm trong `audit_logs`. Sang làm tạm một ngày thì không sửa gì. Trưởng phòng (phạm vi `department`) chỉ tạo, sửa nhân viên của phòng ban mình ở chi nhánh mình, kể cả khi vai trò có `employee.write`: không đổi `branch_id` hay `department_id` của ai ra ngoài (403); điều chuyển là việc của HR. `PATCH` nhận `status` là `active` hoặc `on_leave`. Không có `DELETE` |
| `POST /employees/:id/terminate` | HR, AD | **`terminated_on`** | | Cho nghỉ việc (thay cho xoá): `status` thành `terminated`. Ngày nghỉ không được ở tương lai, không trước `hired_on`. Đã nghỉ rồi trả `EMPLOYEE_TERMINATED`. Nhân viên đã nghỉ không đổi được chi nhánh; muốn nhận lại thì `PATCH` `status: "active"` (kèm `branch_id` mới nếu cần), `terminated_on` tự xoá |
| `/devices` | HR, AD | **`branch_id`**, **`serial`**, `vendor`, `model`, `name`, **`integration`** (`push`, `pull`, `vendor_db`, `file_import`) | `branch_id`, `integration`, `status`, `q` | Máy chấm công. Chi nhánh phải đang hoạt động. Tắt máy bằng `PATCH status: inactive`. `DELETE` là xoá mềm (ghi `deleted_at`), trả 409 nếu máy còn ánh xạ mã |
| `/device-user-mappings` | HR, AD | **`device_id`**, **`device_user_id`**, **`employee_id`**, **`effective_from`**, `effective_to` | `device_id`, `employee_id`, `active_on` (còn hiệu lực vào ngày đó), `q` | Mã trên máy ứng với nhân viên nào, từ ngày nào đến ngày nào (`effective_to: null` là còn hiệu lực). Cùng một mã trên cùng một máy mà khoảng ngày chồng nhau trả 409. `DELETE` là xoá mềm (ghi `deleted_at`) |
| `/users` | AD | **`email`**, **`name`**, **`password`** (8 ký tự trở lên, tối đa 72 byte), **`role_id`**, `branch_id`, `employee_id`, `department_id` | `role_id`, `branch_id`, `department_id` (tài khoản làm trưởng phòng của phòng ban đó), `status`, `q` | Tài khoản đăng nhập. Không response nào chứa mật khẩu. `role_id` là uuid của một vai trò ở `/roles` (không tồn tại trả 400); response trả `role: { id, code, name }` và `department: { id, code, name }` (hoặc `null`). Vai trò phạm vi `branch` bắt buộc có `branch_id`, phạm vi `own` bắt buộc có `employee_id`. Vai trò phạm vi `department` (trưởng phòng) bắt buộc có cả `department_id`, là phòng ban tài khoản làm trưởng phòng, và `branch_id`, là chi nhánh nó phụ trách; vai trò phạm vi khác không nhận `department_id` (400; đổi sang vai trò khác thì gửi kèm `department_id: null`). `branch_id`, `employee_id` hay `department_id` không tồn tại hoặc đã xoá trả 400. Mỗi phòng ban ở mỗi chi nhánh một trưởng phòng, mỗi chi nhánh một tài khoản có vai trò phạm vi `branch` (Tổng quản lý), kể cả tài khoản đang khoá: tạo hay sửa thành người thứ hai trả 409. Luật này chỉ xét khi tài khoản nhận vị trí (phòng ban hay chi nhánh mới, hay vai trò mới), nên sửa tài khoản đang giữ vị trí không bị chặn. Người gọi chỉ đụng được tài khoản có vai trò không nhiều quyền hơn mình (403), và luôn phải còn một admin đang hoạt động (409). `PATCH` đổi được mọi trường, `status` (`active`, `locked`) và đặt lại `password`. Đổi mật khẩu hoặc khoá thì tài khoản bị đăng xuất khỏi mọi thiết bị ngay. `DELETE` là xoá mềm (ghi `deleted_at`): tài khoản bị đăng xuất ngay, không đăng nhập lại được, và email đó tạo lại được. Không ai tự đổi vai trò, tự khoá hay tự xoá chính mình (409), nên luôn còn một admin đăng nhập được |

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

`break_minutes`, `work_weekdays`, `absent_after_minutes`, `support_wait_minutes`, `created_at`, `updated_at` chỉ có ở `GET /branches/:id` và trong kết quả của tạo, sửa, xoá.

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
  "hired_on": "2026-01-05",
  "terminated_on": null,
  "status": "active",
  "created_at": "2026-12-07T06:50:31.519896Z",
  "updated_at": "2026-12-07T06:50:31.519896Z"
}
```

`position` là `null` khi nhân viên chưa có chức danh.

## Phòng ban và trưởng phòng

Nhân viên thuộc đúng một chi nhánh và một phòng ban. Mỗi chi nhánh có trưởng phòng riêng của từng phòng ban: phòng Chuyên môn ở Q1 và ở Q7 là hai trưởng phòng khác nhau. Trưởng phòng là tài khoản có vai trò phạm vi `department`, với `department_id` là phòng ban nó làm trưởng phòng và `branch_id` là chi nhánh nó phụ trách (gán trên `/users`); nó chỉ thấy nhân viên của phòng ban đó ở chi nhánh đó (xem [Phạm vi dữ liệu](auth.md#phạm-vi-dữ-liệu)).

Bản ghi phòng ban trả về (danh sách, `GET /departments/:id`, và kết quả của tạo, sửa, xoá):

```json
{
  "id": "e2046b6b-7a60-41fe-a50c-4a82eafc443d",
  "code": "CHUYEN_MON",
  "name": "Chuyên môn",
  "status": "active",
  "heads": [
    {
      "branch": { "id": "5f9215aa-9708-407d-9bf8-d23f905cae7a", "code": "Q1", "name": "Aura Quận 1" },
      "account": { "id": "125c24c9-6488-4db6-86e0-8e96cc31229b", "name": "Nguyễn Thị Mai Anh", "email": "maianh@example.com" }
    },
    {
      "branch": { "id": "c5857756-2f3d-4b7a-8a5d-530112077761", "code": "Q7", "name": "Aura Quận 7" },
      "account": { "id": "8944a652-bccd-4688-953b-4545fcac71a0", "name": "Lê Văn Hùng", "email": "hung.le@example.com" }
    }
  ]
}
```

| Trường | Ý nghĩa |
|---|---|
| `heads` | Trưởng phòng ở từng chi nhánh, xếp theo mã chi nhánh; mỗi chi nhánh nhiều nhất một. `[]` khi chưa chi nhánh nào có. Chỉ đọc: gán bằng `role_id`, `department_id` và `branch_id` trên `/users` |
| `heads[].branch` | Chi nhánh `{ id, code, name }` mà trưởng phòng phụ trách |
| `heads[].account` | Tài khoản trưởng phòng `{ id, name, email }`, kể cả khi đang khoá |

- Mỗi phòng ban ở mỗi chi nhánh có nhiều nhất một trưởng phòng: người thứ hai trả 409 `the department already has a head at this branch` (xem `/users` ở trên).
- Tài khoản trưởng phòng chưa có chi nhánh (chỉ có thể là tài khoản tạo trước khi trưởng phòng gắn với chi nhánh và không gắn nhân viên; xem [Trưởng phòng và Tổng quản lý](auth.md#trưởng-phòng-và-tổng-quản-lý)) không có trong `heads` và không thấy nhân viên nào, nhưng vẫn giữ phòng ban: tạm ngừng hay xoá phòng ban vẫn trả 409.

## Chức danh theo phòng ban

Chức danh thuộc một phòng ban (`department_id`), hoặc dùng chung cho mọi phòng ban (`department_id` là `null`, ví dụ Quản lý chi nhánh). Chức danh có từ trước khi có quy tắc này đều là dùng chung cho tới khi được gán phòng ban.

Bản ghi chức danh trả về (danh sách, `GET /positions/:id`, và kết quả của tạo, sửa, xoá):

```json
{
  "id": "0b6f0a55-51a3-4c8e-9a53-1f0a7d0c2f11",
  "code": "BS",
  "name": "Bác sĩ",
  "department": { "id": "e2046b6b-7a60-41fe-a50c-4a82eafc443d", "code": "CHUYEN_MON", "name": "Chuyên môn" },
  "is_manager": false
}
```

`department` là `null` khi chức danh dùng chung.

`is_manager` là `true` khi đây là chức danh của người quản lý một nhóm, ví dụ Trưởng nhóm chăm sóc da. Yêu cầu hỗ trợ không xin chức danh này, và người giữ nó không được cho mượn sang chi nhánh khác (xem [Điều phối](dispatch.md)). Chức danh có từ trước migration `0011_position_manager` đều là `false` cho tới khi HR đánh dấu.

- **Tạo** (`POST /positions`): `code`, `name`, `department_id` (bỏ trống hay `null`: dùng chung), `is_manager` (bỏ trống: `false`). Phòng ban không tồn tại, đã xoá hoặc đã tạm ngừng trả 400.
- **Sửa** (`PATCH /positions/:id`): `code`, `name`, `department_id`, `is_manager`; gửi `department_id: null` là đưa chức danh về dùng chung, luôn được. Phòng ban đã tạm ngừng chỉ giữ được nếu chức danh đang thuộc nó; chuyển sang thì trả 400.
- **409**: chuyển chức danh vào một phòng ban (kể cả từ dùng chung) khi còn nhân viên chưa nghỉ việc của phòng ban khác giữ nó. Đổi chức danh cho họ trước, hoặc để chức danh dùng chung.
- **Lọc** `?department_id=` chỉ trả chức danh của phòng ban đó, không kèm chức danh dùng chung (`department: null`). `?is_manager=true` chỉ trả chức danh quản lý, `false` chỉ trả chức danh còn lại.
- Nhân viên chỉ giữ chức danh của phòng ban mình hoặc chức danh dùng chung (xem `/employees` ở trên). Phòng ban còn chức danh chưa xoá thì không tạm ngừng, không xoá được (409; xem `/departments` ở trên).
