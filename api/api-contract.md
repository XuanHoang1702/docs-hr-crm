# HRM – API Contract (tổng quan)

Bản nháp v0.1, ngày 2026-12-07. Phạm vi: Quản lý chi nhánh và Chấm công.

File này cho biết hệ thống có gì: mọi endpoint, đã có hay còn là đề xuất, và chi tiết nằm ở file nào. Chi tiết từng phần được tách ra các file nhỏ bên dưới.

Tài liệu được suy ra từ hai nguồn:

- Schema tại `hr_crm_be/src/db/migrations/0001_init.sql` (đã chạy trong database dev). Bản rút gọn để vẽ sơ đồ: `docs/db/schema-diagram.sql`.
- Thiết kế nghiệp vụ tại `docs/domain driven-desgin/base-br.md` (gọi tắt là "tài liệu DDD").

**Đã có** nghĩa là đã code và đã chạy thử. **Đề xuất** nghĩa là chưa code, cần bạn duyệt.

## Các file

| File | Nội dung |
|---|---|
| [conventions.md](conventions.md) | Quy ước chung: địa chỉ, khuôn response, mã lỗi, kiểu dữ liệu, quy tắc ghi, CRUD, phân trang, tìm kiếm |
| [auth.md](auth.md) | Đăng nhập, token, rate limit, phân quyền theo vai trò, chi nhánh và phòng ban, xem nhật ký |
| [organization.md](organization.md) | Chi nhánh, phòng ban và trưởng phòng, chức danh, nhân viên, máy chấm công, gán mã máy, tài khoản |
| [attendance.md](attendance.md) | Ngày lễ, lượt chấm, ngày công, kỳ công, bảng công; cách tính công |
| [dispatch.md](dispatch.md) | Điều phối: mức tối thiểu của từng phòng ban ở từng chi nhánh, yêu cầu hỗ trợ giữa các chi nhánh, điều động người, thông báo trong web, tác vụ theo dõi chấm công |
| [requests.md](requests.md) | Luồng duyệt và đơn từ |
| [assistant.md](assistant.md) | Trợ lý AI: người dùng nhờ AI thao tác thay mình |
| [behavior-rules.md](behavior-rules.md) | Các bất biến nghiệp vụ, ai giữ (database hay service), sơ đồ chuyển trạng thái |
| [schema-verification.md](schema-verification.md) | Kết quả thử schema và các điểm thiết kế còn mở |
| [roadmap.md](roadmap.md) | Kế hoạch theo giai đoạn, cách thêm một tài nguyên, các quyết định cần chốt |
| [openapi/](openapi/README.md) | Đặc tả OpenAPI của các endpoint đã có, mỗi tài nguyên một file, để import vào Apidog |

## Hiện trạng

| Hạng mục | Trạng thái |
|---|---|
| Schema 22 bảng trong database `hr_crm` (các migration sau `0001_init.sql` thêm phòng ban của chức danh và trưởng phòng theo chi nhánh; bảng `teams` thêm ở `0004_teams.sql` đã bỏ ở `0007_teams_to_department_heads.sql`; `0010_dispatch_support.sql` thêm 5 bảng điều phối: `staffing_rules`, `support_requests`, `support_assignments`, `notifications`, `watch_marks`) | Đã có. Chạy sạch trên PostgreSQL 18.7; chưa thử trên PostgreSQL 15 |
| Dữ liệu mẫu (`hr_crm_be/src/db/seeds/dev_sample.sql`) | Đã có: 2 chi nhánh, 3 chức danh, giờ làm việc thứ Hai đến thứ Bảy của mỗi chi nhánh, 3 nhân viên |
| `GET /health` | Đã có |
| CRUD cho 11 bảng người dùng quản lý: `branches`, `departments`, `positions`, `employees`, `users`, `roles`, `devices`, `device_user_mappings`, `holidays`, `approval_flows`, `attendance_periods` | Đã có (xem [CRUD, phân trang và tìm kiếm dùng chung](conventions.md#crud-phân-trang-và-tìm-kiếm-dùng-chung-đã-có), [Organization](organization.md) đến [Request](requests.md)). Mỗi thao tác ghi tạo một dòng `audit_logs` |
| Phân trang và tìm kiếm gần đúng dùng chung cho mọi danh sách | Đã có (xem [CRUD, phân trang và tìm kiếm dùng chung](conventions.md#crud-phân-trang-và-tìm-kiếm-dùng-chung-đã-có)) |
| Đăng nhập: `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/me` | Đã có (xem [Đăng nhập](auth.md#đăng-nhập)). Phiên lưu trong Redis; refresh token nằm trong cookie HttpOnly |
| Vai trò và quyền | Đã có (xem [Xác thực và phân quyền](auth.md#xác-thực-và-phân-quyền)): vai trò do người dùng quản lý ở `/roles`, mỗi endpoint kiểm tra quyền `<tài nguyên>.read` / `.write` của vai trò |
| Phạm vi dữ liệu theo chi nhánh và theo phòng ban ở một chi nhánh (trưởng phòng) | Đã có cho `/employees`; các endpoint dữ liệu nhân viên còn lại áp khi được làm |
| Xem nhật ký thao tác (`GET /audit-logs`) | Đã có (xem [Nhật ký thao tác](auth.md#nhật-ký-thao-tác)); mỗi dòng ghi người ra lệnh và cách thực hiện (`via`: tự thao tác, qua trợ lý AI, hay hệ thống tự làm) |
| Trợ lý AI (`POST /assistant/messages`) | Đã có (xem [Trợ lý AI](assistant.md)): AI thao tác thay người dùng qua các endpoint đã có, trong đúng quyền của tài khoản; thao tác ghi phải được người dùng đồng ý |
| Điều phối: mức tối thiểu, yêu cầu hỗ trợ giữa các chi nhánh, điều động, thông báo trong web | Đã có (xem [Điều phối](dispatch.md)). Tác vụ theo dõi chấm công (báo trễ, vắng, tự xin người, ghi người đến, hết hạn) chạy mỗi phút khi `ATTENDANCE_WATCH=true`: bật ở máy dev, tắt ở production cho đến khi có lượt chấm thật |
| Đơn và duyệt đơn; import lượt chấm; tính công; chốt kỳ; bảng công | Đề xuất |

Xem database: host `127.0.0.1`, port `5433`, database `hr_crm`, user `hr_crm`, mật khẩu trong `hr_crm_be/.env`.

## Tất cả endpoint

Mọi đường dẫn nằm dưới `/api/v1`, trừ `GET /health`. Cột "Ai" ghi vai trò có sẵn (NV = `employee`, TP = `department_head` Trưởng phòng, QL = `branch_manager` Tổng quản lý, HR = `hr`, AD = `admin`) theo quyền mặc định; quyền thực của từng vai trò sửa được ở `/roles`. "CRUD" là đủ năm thao tác: danh sách, xem một, tạo, sửa (`PATCH`), xoá (xem [conventions.md](conventions.md#crud-phân-trang-và-tìm-kiếm-dùng-chung-đã-có)).

### Đăng nhập và nhật ký — [auth.md](auth.md)

| Method | Đường dẫn | Ai | Việc | Trạng thái |
|---|---|---|---|---|
| POST | `/auth/login` | công khai | Đăng nhập: nhận access token và cookie refresh | Đã có |
| POST | `/auth/refresh` | công khai | Đổi cookie refresh lấy access token mới và cookie mới; không có body | Đã có |
| POST | `/auth/logout` | đã đăng nhập | Kết thúc phiên của thiết bị đang gọi, xoá cookie | Đã có |
| GET | `/auth/me` | đã đăng nhập | Tài khoản đang dùng, kèm phòng ban đang làm trưởng phòng, phạm vi và danh sách quyền | Đã có |
| CRUD | `/roles` | AD (HR chỉ xem) | Vai trò, quyền và phạm vi dữ liệu của vai trò (`own`, `department`, `branch`, `all`); xoá mềm | Đã có |
| GET | `/permissions` | AD, HR | Danh mục quyền, chỉ đọc | Đã có |
| POST | `/auth/change-password` | đã đăng nhập | Tự đổi mật khẩu | Đề xuất |
| GET | `/audit-logs`, `/audit-logs/:id` | HR, AD | Xem nhật ký thao tác: ai làm gì, lúc nào, tự làm, qua trợ lý AI hay hệ thống tự làm | Đã có |

### Organization — [organization.md](organization.md)

| Method | Đường dẫn | Ai | Việc | Trạng thái |
|---|---|---|---|---|
| CRUD | `/branches` | HR, AD; QL, TP chỉ xem | Chi nhánh và giờ làm việc, kèm Tổng quản lý (`manager`, chỉ đọc); xoá mềm | Đã có |
| CRUD | `/departments` | HR, AD; QL, TP chỉ xem | Phòng ban, kèm trưởng phòng ở từng chi nhánh (`heads`, chỉ đọc); xoá mềm | Đã có |
| CRUD | `/positions` | HR, AD; QL, TP chỉ xem | Chức danh, thuộc một phòng ban (`department_id`) hoặc dùng chung; lọc `?department_id=&q=`; xoá mềm | Đã có |
| CRUD trừ xoá | `/employees` | HR, AD; QL chỉ xem chi nhánh mình, TP chỉ xem phòng ban mình ở chi nhánh mình | Nhân viên; đổi `branch_id` là điều chuyển; chức danh phải của phòng ban của nhân viên hoặc dùng chung | Đã có |
| POST | `/employees/:id/terminate` | HR, AD | Cho nghỉ việc (thay cho xoá) | Đã có |
| CRUD | `/devices` | HR, AD | Máy chấm công; xoá mềm | Đã có |
| CRUD | `/device-user-mappings` | HR, AD | Mã trên máy ứng với nhân viên nào, từ ngày nào | Đã có |
| CRUD | `/users` | AD | Tài khoản đăng nhập; trưởng phòng có `department_id` và `branch_id`, mỗi phòng ban ở mỗi chi nhánh một trưởng phòng; mỗi chi nhánh một Tổng quản lý; xoá mềm | Đã có |

### Attendance — [attendance.md](attendance.md)

| Method | Đường dẫn | Ai | Việc | Trạng thái |
|---|---|---|---|---|
| CRUD | `/holidays` | HR, AD | Ngày lễ | Đã có |
| CRUD | `/attendance-periods` | HR, AD | Kỳ công; chỉ sửa, xoá khi đang `open` | Đã có |
| POST | `/attendance-periods/:id/review` | HR, AD | Chuyển kỳ cho quản lý xác nhận | Đề xuất |
| POST | `/attendance-periods/:id/close` | HR, AD | Chốt kỳ | Đề xuất |
| POST | `/attendance-periods/:id/reopen` | AD | Mở lại kỳ, bắt buộc có lý do | Đề xuất |
| POST | `/attendance-periods/:id/timesheets/generate` | HR, AD | Tổng hợp bảng công | Đề xuất |
| GET | `/attendance-periods/:id/timesheets` | NV xem của mình; QL, HR, AD | Bảng công của kỳ | Đề xuất |
| POST | `/timesheets/:id/confirm` | QL | Xác nhận một bảng công | Đề xuất |
| POST | `/punches/import` | HR, AD | Tải file lượt chấm của một máy | Đề xuất |
| GET | `/punches` | NV xem của mình; TP phòng ban mình; QL, HR, AD | Lượt chấm thô, `?from=&to=` bắt buộc (cách nhau tối đa 62 ngày), lọc `branch_id` (chi nhánh của máy), `employee_id`; phân trang | Đã có |
| GET | `/attendance/today` | NV chỉ mình; TP phòng ban mình; QL chi nhánh mình; HR, AD | Bảng chấm công trong ngày của một chi nhánh: ai phải làm, giờ vào, giờ ra, đúng giờ / trễ / chưa đến / vắng / về sớm; người được điều đi, điều đến (`support`); số người từng phòng ban so với mức tối thiểu (`staffing`) | Đã có |
| POST | `/simulator/punches` | HR, AD | Máy chấm công giả lập: chấm cho một nhân viên, ở máy của chi nhánh họ hoặc chi nhánh khác (`branch_id`, khi được điều đi hỗ trợ). Chỉ máy dev và server thử | Đã có (dev) |
| POST | `/simulator/days` | HR, AD | Máy chấm công giả lập: sinh một ngày chấm công cho cả chi nhánh. Chỉ máy dev và server thử | Đã có (dev) |
| POST | `/simulator/watch` | HR, AD | Chạy ngay một lượt tác vụ theo dõi chấm công (báo trễ, vắng, tự xin người, ghi người đến, hết hạn), kể cả khi tác vụ nền đang tắt. Chỉ máy dev và server thử | Đã có (dev) |
| GET | `/punches/unmapped` | HR, AD | Lượt chấm chưa biết của ai | Đề xuất |
| GET | `/attendance-days` | NV xem của mình; QL, HR, AD | Ngày công | Đề xuất |
| GET | `/attendance-days/:id` | như trên | Một ngày công, kèm lượt chấm và đơn đã áp | Đề xuất |
| POST | `/attendance-days/:id/confirm` | QL | Xác nhận một ngày bất thường | Đề xuất |
| POST | `/attendance/recalculate` | HR, AD | Tính lại ngày công | Đề xuất |

### Điều phối — [dispatch.md](dispatch.md)

| Method | Đường dẫn | Ai | Việc | Trạng thái |
|---|---|---|---|---|
| CRUD | `/staffing-rules` | HR, AD; TP đơn vị mình; QL chỉ xem chi nhánh mình | Mức tối thiểu: số người ít nhất một phòng ban cần ở một chi nhánh mỗi ngày làm việc; mỗi đơn vị một dòng; lọc `?branch_id=&department_id=`; xoá mềm | Đã có |
| CRUD | `/support-requests` | HR, AD; TP xem phòng ban mình ở mọi chi nhánh, ghi cho đơn vị mình; QL chỉ xem | Yêu cầu hỗ trợ: một đơn vị xin người từ chi nhánh khác cho một ngày; lọc `?status=&branch_id=&department_id=&date_from=&date_to=&direction=`; sửa khi còn chờ người; xoá mềm khi không còn người được điều | Đã có |
| POST | `/support-requests/:id/cancel` | HR, AD; TP của đơn vị cần người | Huỷ yêu cầu khi chưa ai đến; người đã điều được rút về | Đã có |
| GET | `/support-requests/:id/suggestions` | HR, AD; TP, QL cho chi nhánh mình | Người một chi nhánh có thể cho đi, kèm số cho được mà vẫn giữ mức tối thiểu; ai ít đi hỗ trợ nhất đứng trước | Đã có |
| GET | `/support-assignments`, `/support-assignments/:id` | HR, AD, QL; TP phòng ban mình; NV chỉ của mình | Điều động: ai được điều đi đâu, ngày nào, đã đến chưa | Đã có |
| POST | `/support-assignments` | HR, AD; TP của đơn vị cho người | Cho 1 đến 20 người đi hỗ trợ một yêu cầu; trả lại cả yêu cầu | Đã có |
| PATCH | `/support-assignments/:id` | HR, AD; TP của đơn vị nhận người | Xác nhận tay người đã đến, hoặc gỡ xác nhận đó | Đã có |
| DELETE | `/support-assignments/:id` | HR, AD; TP của đơn vị cho người | Rút người về khi chưa đến (xoá mềm) | Đã có |
| GET | `/notifications`, `/notifications/:id` | đã đăng nhập | Thông báo trong web của chính mình, mới nhất trước; lọc `?unread=true` | Đã có |
| GET | `/notifications/unread-count` | đã đăng nhập | Số thông báo chưa đọc | Đã có |
| PATCH | `/notifications/:id` | đã đăng nhập | Đánh dấu đã đọc hay chưa đọc | Đã có |
| POST | `/notifications/read-all` | đã đăng nhập | Đánh dấu đã đọc mọi thông báo | Đã có |
| DELETE | `/notifications/:id` | đã đăng nhập | Xoá mềm một thông báo | Đã có |

### Request — [requests.md](requests.md)

| Method | Đường dẫn | Ai | Việc | Trạng thái |
|---|---|---|---|---|
| CRUD | `/approval-flows` | HR, AD | Các bước duyệt của từng loại đơn | Đã có |
| POST | `/requests` | mọi vai trò | Tạo đơn cho chính mình | Đề xuất |
| GET | `/requests` | NV xem của mình; TP xem phòng ban mình ở chi nhánh mình; QL, HR, AD | Danh sách đơn | Đề xuất |
| GET | `/requests/:id` | người tạo, người có quyền duyệt | Một đơn, kèm lịch sử duyệt | Đề xuất |
| POST | `/requests/:id/cancel` | người tạo | Huỷ đơn chưa duyệt xong | Đề xuất |
| POST | `/requests/:id/approve` | TP, HR, AD | Duyệt bước hiện tại | Đề xuất |
| POST | `/requests/:id/reject` | TP, HR, AD | Từ chối, bắt buộc có lý do | Đề xuất |

### Trợ lý AI — [assistant.md](assistant.md)

| Method | Đường dẫn | Ai | Việc | Trạng thái |
|---|---|---|---|---|
| POST | `/assistant/messages` | đã đăng nhập | Gửi cuộc trò chuyện, nhận lượt kế tiếp của trợ lý AI | Đã có |

## Khi thêm hoặc đổi endpoint

1. Ghi chi tiết vào file nghiệp vụ tương ứng (trường, lọc, quy tắc, ví dụ).
2. Nếu endpoint đã có trong backend: sửa `openapi/build.mjs` rồi chạy `node build.mjs`.
3. Nếu endpoint đã có trong backend: thêm hoặc sửa nó trong `hr_crm_be/src/service/assistant_prompt.md` để trợ lý AI dùng được.
4. Thêm hoặc sửa dòng của nó trong bảng "Tất cả endpoint" ở trên, và cập nhật "Hiện trạng" nếu một phần chuyển từ đề xuất sang đã có.

Các điểm đang chờ bạn quyết nằm ở [roadmap.md](roadmap.md#quyết-định-cần-bạn-chốt).
