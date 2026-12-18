# Trưởng phòng theo chi nhánh

18/12/2026 · bước 1, trước phần Điều phối

## Vì sao

"Trưởng phòng" chỉ là tên gọi. Thực tế mỗi chi nhánh có người lead riêng cho từng phòng ban: Chăm sóc da ở Q1 có một người, Chăm sóc da ở Q7 có một người khác. Code trên `develop` (commit `9a1a0bc`) lại cho mỗi phòng ban một Trưởng phòng thấy nhân viên của phòng ở mọi chi nhánh. Phần Điều phối (lịch tuần, số người tối thiểu, hỗ trợ giữa chi nhánh) xây trên đơn vị "phòng ban tại một chi nhánh", nên phải sửa phần này trước.

## Quyết định

- Tài khoản có vai trò phạm vi `department` gắn với một phòng ban (`department_id`) **và** một chi nhánh (`branch_id`). Thiếu một trong hai trả 400.
- Mỗi phòng ban ở mỗi chi nhánh có nhiều nhất một Trưởng phòng. Chỉ mục duy nhất `uq_users_department_branch` thay `uq_users_department`. Trùng trả 409 `the department already has a head at this branch`. Kiểm tra chỉ chạy khi tài khoản nhận một chỗ mới, giống Tổng quản lý.
- Trưởng phòng chỉ thấy và ghi nhân viên của phòng mình ở chi nhánh mình. Hỏi chi nhánh hay phòng ban khác trả 403; đọc một nhân viên ngoài phạm vi trả 404. Vai trò mặc định vẫn không có `employee.write`.
- `GET /departments` trả `heads: [{ branch, account }]` theo thứ tự chi nhánh, thay cho `head`. Gán Trưởng phòng vẫn làm ở trang Tài khoản.
- Đổi phạm vi một vai trò sang `department` khi tài khoản của nó thiếu phòng ban hoặc chi nhánh trả 409.
- Migration `0008`: Trưởng phòng hiện có lấy chi nhánh của hồ sơ nhân viên gắn với tài khoản. Tài khoản không có nhân viên thì chưa có chi nhánh và không thấy gì cho đến khi HR gán. Mô tả vai trò `department_head` đổi theo nếu admin chưa sửa.

## Cách đã cân nhắc

| Cách | Được | Mất | Chọn |
|---|---|---|---|
| Thêm chi nhánh vào phạm vi `department` (đã làm) | Dùng lại `users.branch_id`, không thêm bảng; khớp với Tổng quản lý (một tài khoản một chi nhánh) | Một người lead hai chi nhánh cần hai tài khoản | ✓ |
| Bảng gán Trưởng phòng riêng (tài khoản × phòng ban × chi nhánh) | Một tài khoản lead được nhiều nơi | Thêm một tài nguyên CRUD và một tầng kiểm tra phạm vi; chưa ai cần | |
| Quay lại bảng `teams` | Có sẵn code cũ | Người dùng đã bỏ nhóm; nhóm phục vụ nhiều chi nhánh không khớp thực tế | |

## Ngoài phạm vi

Lịch tuần, số người tối thiểu và hỗ trợ giữa chi nhánh: bước 2, sẽ bàn sau.
