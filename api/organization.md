# Organization: chi nhánh, phòng ban, chức danh, nhân viên, máy chấm công, tài khoản

[← Tổng quan API](api-contract.md)

Cột "Ai" ghi bốn vai trò có sẵn: NV = `employee`, QL = `branch_manager`, HR = `hr`, AD = `admin`. Đó là mặc định: endpoint đã có kiểm tra theo **quyền** của vai trò (`<tài nguyên>.read` để xem, `.write` để ghi), và admin đổi được quyền của từng vai trò, tạo vai trò mới. Chi tiết ở [auth.md](auth.md#xác-thực-và-phân-quyền).

Bảng: `branches`, `departments`, `positions`, `employees`, `devices`, `device_user_mappings`, `users`.

Tất cả các dòng trong bảng này **đã có**. Mỗi tài nguyên có đủ năm thao tác ở [CRUD, phân trang và tìm kiếm dùng chung](conventions.md#crud-phân-trang-và-tìm-kiếm-dùng-chung-đã-có); bảng chỉ ghi phần riêng. Xem cần quyền `.read`, ghi cần quyền `.write` của tài nguyên; `/employees` còn bị thu hẹp theo phạm vi dữ liệu của tài khoản (xem [Xác thực và phân quyền](auth.md#xác-thực-và-phân-quyền)).

| Đường dẫn | Ai | Trường khi tạo (in đậm là bắt buộc) | Lọc danh sách | Ghi chú |
|---|---|---|---|---|
| `/branches` | HR, AD | **`code`**, **`name`**, `address`, `timezone` (mặc định `Asia/Ho_Chi_Minh`), **`work_start_time`**, **`work_end_time`**, `break_minutes`, **`work_weekdays`**, `late_grace_minutes`, `early_leave_grace_minutes` | `status`, `q` | Giờ ra phải sau giờ vào; nghỉ trưa và phút cho phép trễ/sớm phải nằm gọn trong ngày làm; `timezone` phải là tên múi giờ có thật. `PATCH` sửa được mọi trường và `status`. Tạm ngừng bằng `PATCH status: inactive` (409 nếu còn nhân viên đang làm, máy đang bật hoặc tài khoản đang hoạt động). `DELETE` là xoá mềm (ghi `deleted_at`), trả 409 nếu còn nhân viên đang làm, còn máy hoặc tài khoản chưa xoá |
| `/departments` | HR, AD | **`code`**, **`name`** | `status`, `q` | Phòng ban của toàn công ty, độc lập với chi nhánh. `DELETE` là xoá mềm (ghi `deleted_at`), trả 409 nếu còn nhân viên đang làm |
| `/positions` | HR, AD | **`code`**, **`name`** | `q` | Chức danh. `DELETE` là xoá mềm (ghi `deleted_at`), trả 409 nếu còn nhân viên giữ chức danh |
| `/employees` | HR, AD | **`full_name`**, `phone`, `email`, **`branch_id`**, **`department_id`**, `position_id`, `hired_on` | `branch_id`, `department_id`, `position_id`, `hired_from`, `hired_to`, `status`, `q` | Không gửi `code` khi tạo (gửi thì trả 400): server tự sinh mã theo dạng `<mã phòng ban>-<6 số và chữ ngẫu nhiên>`, ví dụ `LE_TAN-3FA9C2`. Mã không tự đổi khi nhân viên chuyển phòng ban; HR sửa được bằng `PATCH code`. Chi nhánh và phòng ban phải tồn tại và đang hoạt động, nếu không trả 400. `PATCH` đổi `branch_id` là điều chuyển hẳn, có hiệu lực ngay; lịch sử nằm trong `audit_logs`. Sang làm tạm một ngày thì không sửa gì. `PATCH` nhận `status` là `active` hoặc `on_leave`. Không có `DELETE` |
| `POST /employees/:id/terminate` | HR, AD | **`terminated_on`** | | Cho nghỉ việc (thay cho xoá): `status` thành `terminated`. Ngày nghỉ không được ở tương lai, không trước `hired_on`. Đã nghỉ rồi trả `EMPLOYEE_TERMINATED`. Nhân viên đã nghỉ không đổi được chi nhánh; muốn nhận lại thì `PATCH` `status: "active"` (kèm `branch_id` mới nếu cần), `terminated_on` tự xoá |
| `/devices` | HR, AD | **`branch_id`**, **`serial`**, `vendor`, `model`, `name`, **`integration`** (`push`, `pull`, `vendor_db`, `file_import`) | `branch_id`, `integration`, `status`, `q` | Máy chấm công. Chi nhánh phải đang hoạt động. Tắt máy bằng `PATCH status: inactive`. `DELETE` là xoá mềm (ghi `deleted_at`), trả 409 nếu máy còn ánh xạ mã |
| `/device-user-mappings` | HR, AD | **`device_id`**, **`device_user_id`**, **`employee_id`**, **`effective_from`**, `effective_to` | `device_id`, `employee_id`, `active_on` (còn hiệu lực vào ngày đó), `q` | Mã trên máy ứng với nhân viên nào, từ ngày nào đến ngày nào (`effective_to: null` là còn hiệu lực). Cùng một mã trên cùng một máy mà khoảng ngày chồng nhau trả 409. `DELETE` là xoá mềm (ghi `deleted_at`) |
| `/users` | AD | **`email`**, **`name`**, **`password`** (8 ký tự trở lên, tối đa 72 byte), **`role_id`**, `branch_id`, `employee_id` | `role_id`, `branch_id`, `status`, `q` | Tài khoản đăng nhập. Không response nào chứa mật khẩu. `role_id` là uuid của một vai trò ở `/roles` (không tồn tại trả 400); response trả `role: { id, code, name }`. Vai trò phạm vi `branch` bắt buộc có `branch_id`, phạm vi `own` bắt buộc có `employee_id`. Người gọi chỉ đụng được tài khoản có vai trò không nhiều quyền hơn mình (403), và luôn phải còn một admin đang hoạt động (409). `PATCH` đổi được mọi trường, `status` (`active`, `locked`) và đặt lại `password`. Đổi mật khẩu hoặc khoá thì tài khoản bị đăng xuất khỏi mọi thiết bị ngay. `DELETE` là xoá mềm (ghi `deleted_at`): tài khoản bị đăng xuất ngay, không đăng nhập lại được, và email đó tạo lại được. Không ai tự đổi vai trò, tự khoá hay tự xoá chính mình (409), nên luôn còn một admin đăng nhập được |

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
  "status": "active"
}
```

`break_minutes`, `work_weekdays`, `created_at`, `updated_at` chỉ có ở `GET /branches/:id` và trong kết quả của tạo, sửa, xoá.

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
