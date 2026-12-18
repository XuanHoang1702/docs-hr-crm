# Request: luồng duyệt và đơn từ

[← Tổng quan API](api-contract.md)

Cột "Ai" ghi năm vai trò có sẵn: NV = `employee`, TP = `department_head` (Trưởng phòng), QL = `branch_manager` (Tổng quản lý), HR = `hr`, AD = `admin`. Đó là mặc định: endpoint đã có kiểm tra theo **quyền** của vai trò (`<tài nguyên>.read` để xem, `.write` để ghi), và admin đổi được quyền của từng vai trò, tạo vai trò mới. Chi tiết ở [auth.md](auth.md#xác-thực-và-phân-quyền).

Bảng: `approval_flows`, `requests`, `request_approvals`.

Nghỉ phép chưa đưa lên hệ thống: chưa có loại đơn nghỉ phép, loại phép hay quỹ phép. Ba loại đơn hiện có đều phục vụ chấm công: quên chấm, giải trình trễ, tăng ca. Ngày nhân viên nghỉ phép sẽ hiện là `absent` trong ngày công.

| Method | Đường dẫn | Ai | Ý nghĩa |
|---|---|---|---|
| CRUD | `/approval-flows` | HR, AD | **Đã có.** Mỗi dòng là một bước duyệt của một loại đơn: `request_type`, `step`, `approver_role: { id, code, name }`. Tạo với `request_type` và `approver_role_id` (uuid của một vai trò có quyền `request.approve` và phạm vi khác `own`; sai trả 400): bước mới luôn nối vào cuối (`step` do server đánh số 1, 2, 3…). `PATCH` chỉ đổi `approver_role_id`. `DELETE` là xoá mềm (ghi `deleted_at`) và chỉ xoá được bước cuối của loại đơn (bước khác trả 409), nên các bước luôn liền nhau. Lọc `?request_type=`, `?approver_role_id=` |
| POST | `/requests` | mọi vai trò | Tạo đơn cho chính mình |
| GET | `/requests` | NV xem của mình; TP xem phòng ban mình ở chi nhánh mình; QL, HR, AD | Lọc `?status=&request_type=&branch_id=&employee_id=` |
| GET | `/requests/:id` | người tạo, người có quyền duyệt | Kèm lịch sử duyệt |
| POST | `/requests/:id/cancel` | người tạo | Chỉ khi chưa duyệt xong |
| POST | `/requests/:id/approve` | TP, HR, AD | Đúng vai trò của bước hiện tại |
| POST | `/requests/:id/reject` | TP, HR, AD | Bắt buộc có `comment` |

Tạo đơn tăng ca:

```json
{ "request_type": "overtime", "payload": { "work_date": "2026-12-10", "minutes": 90 }, "reason": "Khách đông cuối ngày" }
```

Cột `payload` chứa dữ liệu riêng của từng loại đơn. Schema chưa định hình nó, nên dưới đây là đề xuất cần bạn xác nhận ([quyết định 7](roadmap.md#quyết-định-cần-bạn-chốt)):

| `request_type` | `payload` |
|---|---|
| `missing_punch` | `{ "work_date", "check_in_at", "check_out_at" }` |
| `late_explanation` | `{ "attendance_day_id" }` |
| `overtime` | `{ "work_date", "minutes" }` |
