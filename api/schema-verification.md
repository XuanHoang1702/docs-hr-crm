# Kiểm chứng schema

[← Tổng quan API](api-contract.md)

Tôi chạy schema trong một database tạm và thử từng trường hợp. Các lần thử lộ ra sáu chỗ hở; cả sáu đã được vá ngay trong migration đầu tiên và thử lại.

| # | Trước khi vá | Sau khi vá (đã chạy lại) |
|---|---|---|
| 1 | `UPDATE` vừa đổi `period_id` sang kỳ đang mở vừa đổi số liệu thì lọt, rút được ngày công khỏi kỳ đã chốt | Trigger xét cả kỳ cũ lẫn kỳ mới. Sửa, rút ra, đưa vào, xoá ngày công của kỳ đã chốt đều bị chặn; kỳ đang mở và ngày chưa thuộc kỳ nào vẫn ghi bình thường |
| 2 | Lượt chấm thô đổi được nguồn gốc (file đã mang nó vào) | `source_file` và `uuid` bị khoá. Chỉ còn điền được `employee_id`, `device_id` khi ánh xạ |
| 3 | `TRUNCATE raw_punches CASCADE` xoá sạch lượt chấm và ngày công | Bị chặn, kể cả khi `TRUNCATE ... CASCADE` từ bảng khác lan tới |
| 4 | Ghi được `used_days = 99` khi chỉ có 12 ngày | `CHECK` chặn dùng quá `entitled_days + carried_over_days` và chặn số âm |
| 5 | `approval_flows` nhận loại đơn gõ sai tên | Cùng `CHECK` với `requests.request_type` |
| 6 | Phòng ban bị gắn vào chi nhánh và vào từng lần phân công, nên một phân công ở Q7 gắn được phòng ban của Q1 | Phòng ban độc lập với chi nhánh; phòng ban và chi nhánh đều là cột bắt buộc trên `employees`. Bảng phân công đã bỏ |

Thêm một thay đổi phòng ngừa: `updated_at` do trigger đặt, nên không câu `UPDATE` nào quên được.

Những điểm đã thử và đúng ngay từ đầu:

- sqlc đọc được toàn bộ schema, kể cả `EXCLUDE`, trigger và `NULLS NOT DISTINCT`. Ánh xạ kiểu đã khai trong `hr_crm_be/sqlc.yaml`.

Những điểm còn mở, không phải lỗi mà là lựa chọn thiết kế:

| Điểm | Hệ quả | Hướng xử lý |
|---|---|---|
| `audit_logs.entity_id` và `attendance_days.applied_request_ids` chứa id nội bộ | API phải đổi sang uuid trước khi trả | `before_data`, `after_data` đã được chụp theo đúng hình dạng API trả ra, không chứa id nội bộ. Còn lại: `GET /audit-logs` phải đổi `entity_id` sang uuid |
| Không có cột phiên bản trên bản ghi | Hai lần ghi cùng lúc vào một bản ghi đã được xếp hàng, không ghi đè nhau. Nhưng hai người cùng mở một màn hình, người lưu sau vẫn đè lên trường mà người trước vừa sửa, không ai được báo | [Quyết định 6](roadmap.md#quyết-định-cần-bạn-chốt) |
| Đổi ngày lễ hoặc ánh xạ mã máy sau khi đã tính công | Ngày công đã tính không tự tính lại | Gắn việc tính lại vào hai chỗ này khi làm giai đoạn 5 |
| Cho nhân viên nghỉ việc | Tài khoản đăng nhập của họ không tự bị khoá | Admin khoá bằng `DELETE /users/:id`; cân nhắc tự khoá khi làm màn hình nhân sự |
| `attendance_periods` không có `branch_id` | Chốt kỳ là chốt cho mọi chi nhánh cùng lúc | Cần bạn xác nhận đây là ý muốn |
| `raw_punches.source` có giá trị `manual`, trong khi tài liệu DDD nói quên chấm đi qua đơn | Chưa rõ ai được tạo lượt chấm tay | [Quyết định 8](roadmap.md#quyết-định-cần-bạn-chốt) |
| Giờ làm việc của chi nhánh không có ngày hiệu lực | Đổi giờ rồi tính lại sẽ áp giờ mới cho cả ngày cũ trong kỳ chưa chốt | Chấp nhận ở bản đầu; kỳ đã chốt không bị ảnh hưởng |
| Mọi người trong một chi nhánh làm cùng giờ | Không diễn tả được nhân viên bán thời gian hay lịch trực Chủ nhật | Khi cần thì gắn thêm giờ làm theo nhân viên |
