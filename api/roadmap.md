# Kế hoạch triển khai và quyết định cần chốt

[← Tổng quan API](api-contract.md)

## Kế hoạch triển khai

Mỗi giai đoạn chạy được độc lập và có tiêu chí xong. Thứ tự theo phụ thuộc: phải biết ai đang gọi trước khi phân quyền, phải có giờ làm việc và lượt chấm trước khi tính công.

| Giai đoạn | Nội dung | Xong khi |
|---|---|---|
| 0. Nền | Khung dự án, schema, nhân viên mẫu | **Đã xong** |
| 1. Đăng nhập và phân quyền | `users`, middleware kiểm tra token, vai trò, phạm vi chi nhánh | **Đã xong.** Đăng nhập, kiểm tra token, quản lý tài khoản, vai trò và quyền do người dùng quản lý (không token trả 401, thiếu quyền trả 403), phạm vi chi nhánh cho `/employees` (QL chi nhánh Q7 xin nhân viên Q1 trả 403). Phạm vi cho các endpoint dữ liệu nhân viên khác áp ở giai đoạn của chúng |
| 2. Organization | Chi nhánh, phòng ban, chức danh, nhân viên đầy đủ, đổi chi nhánh | **Đã xong.** Đổi `branch_id` của nhân viên ghi một dòng `audit_logs`; nhân viên đã nghỉ trả `EMPLOYEE_TERMINATED` |
| 3. Giờ làm việc và ngày lễ | Giờ làm việc trên `branches`, `holidays` | **Đã xong.** Đổi giờ làm của một chi nhánh bằng `PATCH /branches/:id`; giờ ra trước giờ vào trả 400 |
| 4. Máy và lượt chấm | `devices`, ánh xạ mã, import file, lượt chấm chưa ánh xạ | Máy và ánh xạ mã: **đã xong**. Còn lại: import file. Import cùng một file hai lần: lần hai toàn `duplicate_rows` |
| 5. Tính công | Hàm tính thuần (không đụng database), `attendance_days`, tính lại | Bộ test cho hàm tính: đúng giờ, trễ, về sớm, thiếu lượt, ngày nghỉ, ngày lễ |
| 6. Đơn và duyệt | `requests`, luồng duyệt, tính lại sau khi duyệt | Cấu hình bước duyệt (`approval_flows`): **đã xong**. Còn lại: tạo đơn, duyệt. Duyệt đơn quên chấm đổi trạng thái ngày công từ `missing_out` sang `normal` |
| 7. Kỳ công và bảng công | `attendance_periods`, `timesheets`, chốt, mở lại, `audit_logs` | Tạo, sửa, xoá kỳ đang mở: **đã xong**. Còn lại: chốt, mở lại, bảng công, xem nhật ký. Sau khi chốt, tính lại bị từ chối với `PERIOD_CLOSED`; mở lại ghi lý do vào nhật ký |
| 8. Điều phối nhân viên | Team, Team Lead, số người tối thiểu, lịch tuần, yêu cầu hỗ trợ giữa chi nhánh, đơn đi trễ/về sớm, thông báo Zalo. Đặc tả: [dispatch.md](../domain%20driven-desgin/dispatch.md), kế hoạch: [dispatch-plan.md](../domain%20driven-desgin/dispatch-plan.md) | Theo từng giai đoạn trong kế hoạch |

Giai đoạn 5 là lõi và rủi ro nhất. Hàm tính nên nhận đầu vào (giờ làm việc của chi nhánh, lượt chấm, điều chỉnh, ngày lễ) và trả ngày công, không gọi database, để test được bằng dữ liệu viết tay.

Cách thêm một tài nguyên vào code hiện tại:

1. Viết câu SQL trong `hr_crm_be/src/db/queries/<tên>.sql`, chỉ chọn `uuid`, không chọn `id` ra ngoài: `List…` (có lọc theo `uuid` để đọc một bản ghi, `LIMIT`/`OFFSET`, và `search_match` nếu có `?q=`), `Count…`, `Create…`, `Update…`, và `Delete…` (một câu `UPDATE … SET deleted_at = now()`, không bao giờ `DELETE`); mọi câu khác phải lọc `deleted_at IS NULL`. Thêm tên bảng vào câu `RecordAudit` trong `audit_logs.sql`.
2. Chạy `docker compose run --rm sqlc generate`.
3. Thêm một file cùng tên ở mỗi tầng: `pkg/entities`, `repository`, `service`, `handler`, `routes`, `module`. Chép từ một tài nguyên có sẵn, ví dụ `department` (có `status`) hoặc `position` (không có `status`). Dùng lại phần chung: `Params<PageQuery>`, `validation::page`, `res::paged` cho phân trang; `Id`, `Body` để đọc request; `repository::lock` trước khi sửa; `service::audit::record` sau khi ghi.
4. Thêm một dòng vào `src/app.rs` kèm tên tài nguyên, và hai quyền `<tên>.read`, `<tên>.write` vào danh mục ở `pkg/entities/permission.rs` (kèm nhãn tiếng Việt trong `hr_crm_fe/src/lib/labels.ts`). Dữ liệu thuộc về nhân viên thì áp phạm vi của `AuthUser.scope` trong service, như `service/employee.rs`.
5. Thêm test cho quy tắc mới trong `src/tests` và ghi endpoint vào file nghiệp vụ tương ứng trong `docs/api/`, kèm một dòng trong bảng endpoint của [api-contract.md](api-contract.md).

## Quyết định cần bạn chốt

Mỗi mục kèm đề xuất của tôi. Mục 4 chặn giai đoạn 2.

1. **Tổ chức code: đã chốt, chia theo tầng.** Bạn đã chọn kiến trúc đa tầng. Ba ngữ cảnh của tài liệu DDD thể hiện bằng tên file ở mỗi tầng, và Attendance không gọi thẳng Request mà đi qua `src/service/integration.rs`. Tài liệu DDD đã được sửa cho khớp.
2. **Cơ chế đăng nhập: đã chốt và đã làm.** Đăng nhập bằng email. JWT access token ngắn hạn cộng refresh token dùng một lần; phiên và số phiên bản token lưu trong Redis (xem [Đăng nhập](auth.md)).
3. **Phạm vi chi nhánh của tài khoản: đã chốt.** Mỗi tài khoản gắn với nhiều nhất một chi nhánh qua `users.branch_id`. Để trống nghĩa là thấy mọi chi nhánh, chỉ dùng cho HR và admin.
4. **Tên trường định danh trong JSON.** Hiện là `id` mang giá trị uuid, giống dự án marketing. Phương án khác là `uuid`. Đổi sau khi FE đã dùng sẽ tốn công.
5. **Số thập phân trong JSON.** Đề xuất: kiểu số (`0.5`). Phương án khác là chuỗi (`"0.50"`), chính xác tuyệt đối nhưng FE phải tự đổi.
6. **Chống ghi đè khi hai người cùng sửa.** Đã có một nửa: hai lần ghi cùng lúc vào một bản ghi được xếp hàng, và `PATCH` chỉ ghi trường được gửi, nên hai người sửa hai trường khác nhau không đè nhau. Chưa có: báo cho người lưu sau biết bản ghi đã đổi kể từ lúc họ mở. Đề xuất: thêm cột `version` khi có nhu cầu thật.
7. **Hình dạng `payload` của từng loại đơn** ở [requests.md](requests.md).
8. **Lượt chấm `manual`.** Đề xuất: đơn quên chấm đã duyệt không tạo lượt chấm thô, chỉ điều chỉnh kết quả tính. Giá trị `manual` dành cho HR nhập lại danh sách giấy khi máy hỏng.
