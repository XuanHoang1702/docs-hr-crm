# OpenAPI

Đặc tả OpenAPI 3.0 của các endpoint backend **đã có**, để import vào Apidog (hoặc Postman, Swagger UI). Endpoint còn là đề xuất chưa có ở đây; danh sách đầy đủ ở [../api-contract.md](../api-contract.md).

| File | Nội dung |
|---|---|
| `auth.json` | Đăng nhập, làm mới token, đăng xuất, tài khoản đang dùng |
| `branches.json`, `departments.json`, `positions.json` | Chi nhánh, phòng ban (kèm trưởng phòng ở từng chi nhánh), chức danh |
| `employees.json` | Nhân viên, cho nghỉ việc |
| `devices.json`, `device-user-mappings.json` | Máy chấm công, gán mã trên máy |
| `users.json` | Tài khoản |
| `roles.json` | Vai trò và danh mục quyền |
| `holidays.json`, `attendance-periods.json` | Ngày lễ, kỳ công |
| `punches.json`, `attendance-today.json` | Lượt chấm, bảng chấm công trong ngày của một chi nhánh |
| `simulator.json` | Máy chấm công giả lập và nút chạy ngay tác vụ theo dõi chấm công (chỉ máy dev và server thử) |
| `staffing-rules.json` | Mức tối thiểu: số người ít nhất của một phòng ban tại một chi nhánh |
| `support-requests.json` | Yêu cầu hỗ trợ giữa các chi nhánh, kèm huỷ và gợi ý người có thể cho đi |
| `support-assignments.json` | Điều động: cho người đi hỗ trợ, xác nhận đã đến, rút người |
| `notifications.json` | Thông báo trong web của tài khoản đang dùng |
| `approval-flows.json` | Luồng duyệt đơn |
| `hr-crm.all.json` | Tất cả các file trên gộp lại |

Mỗi file tự đủ (không tham chiếu sang file khác), nên import riêng từng file hay chỉ import `hr-crm.all.json` đều được. Các schema dùng chung (`Reference`, `Account`, `Pagination`, `Error`) lặp lại giống hệt nhau trong mọi file; khi Apidog hỏi về schema trùng tên, chọn ghi đè.

## Import vào Apidog

1. Settings → Import Data → OpenAPI/Swagger → chọn file.
2. Tạo environment với base URL `http://127.0.0.1:8081/api/v1` (cổng là `API_PORT` trong `hr_crm_be/.env`).
3. Gọi `POST /auth/login`, lấy `data.access_token`, đặt làm Bearer token cho project.

## Sửa

Các file `.json` được sinh ra, không sửa tay. Sửa `build.mjs` rồi chạy:

```bash
node build.mjs
```
