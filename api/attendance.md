# Attendance: ngày lễ, lượt chấm, ngày công, kỳ công, bảng công

[← Tổng quan API](api-contract.md)

Cột "Ai" dùng: NV = `employee`, QL = `branch_manager`, HR = `hr`, AD = `admin`. Phạm vi dữ liệu của từng vai trò ở [auth.md](auth.md#xác-thực-và-phân-quyền).

Bảng: `holidays`, `raw_punches`, `attendance_periods`, `attendance_days`, `timesheets`.

| Method | Đường dẫn | Ai | Ý nghĩa |
|---|---|---|---|
| CRUD | `/holidays` | HR, AD | **Đã có.** Ngày lễ theo luật Việt Nam, chung cho mọi chi nhánh, luôn hưởng lương. Tạo với `holiday_date`, `name`; một ngày chỉ có một dòng (trùng trả 409). Lọc `?year=`, `?from=&to=` (khoảng ngày), `?q=` (tên). `DELETE` là xoá mềm (ghi `deleted_at`); sau đó tạo lại được cùng ngày. HR nhập mỗi năm vì Tết, Giỗ Tổ theo âm lịch và ngày nghỉ bù do Chính phủ công bố |
| CRUD | `/attendance-periods` | HR, AD | **Đã có.** Kỳ công: tạo với `name`, `start_date`, `end_date`; kỳ mới ở trạng thái `open`. Hai kỳ chồng ngày trả 409. Chỉ kỳ `open` mới sửa hoặc xoá được (kỳ khác trả 409); `DELETE` là xoá mềm (ghi `deleted_at`), và trả 409 nếu kỳ đã có ngày công hoặc bảng công. Lọc `?status=`, `?year=` (kỳ có ngày trong năm đó), `?q=` (tên) |
| POST | `/punches/import` | HR, AD | Tải file của một máy. Server lưu lại file gốc, ghi lượt chấm và trả ngay kết quả đếm |
| GET | `/punches` | NV xem của mình; QL, HR, AD | Lọc `?employee_id=&from=&to=` |
| GET | `/punches/unmapped` | HR, AD | Lượt chấm chưa biết của ai, gom theo máy và mã |
| GET | `/attendance-days` | NV xem của mình; QL, HR, AD | Lọc `?branch_id=&employee_id=&from=&to=&is_exception=` |
| GET | `/attendance-days/:id` | như trên | Kèm lượt chấm vào, ra và các đơn đã áp |
| POST | `/attendance-days/:id/confirm` | QL | Xác nhận một ngày bất thường |
| POST | `/attendance/recalculate` | HR, AD | Tính lại theo `{branch_id, employee_ids, from, to}` |
| POST | `/attendance-periods/:id/review` | HR, AD | `open` sang `manager_review` |
| POST | `/attendance-periods/:id/close` | HR, AD | Chốt kỳ; yêu cầu mọi bảng công đã được QL xác nhận |
| POST | `/attendance-periods/:id/reopen` | AD | Bắt buộc có `reason` |
| POST | `/attendance-periods/:id/timesheets/generate` | HR, AD | Tổng hợp bảng công từ ngày công |
| GET | `/attendance-periods/:id/timesheets` | NV xem của mình; QL, HR, AD | Lọc `?branch_id=` |
| POST | `/timesheets/:id/confirm` | QL | `draft` sang `manager_confirmed` |

Công ty làm giờ cố định, nên không có ca và không xếp lịch. Mỗi nhân viên có nhiều nhất một ngày công cho một ngày: lượt chấm đầu tiên trong ngày là giờ vào, lượt cuối là giờ ra; các lượt ở giữa được lưu nhưng không ảnh hưởng kết quả. Trễ được so với giờ bắt đầu của chi nhánh nơi chấm vào, về sớm được so với giờ kết thúc của chi nhánh nơi chấm ra (cộng số phút cho phép `late_grace_minutes`, `early_leave_grace_minutes` của chi nhánh đó).

Giờ làm việc là thuộc tính của chi nhánh: một khung giờ cho mọi ngày làm việc trong tuần, chỉ khác nhau giữa các chi nhánh. Đọc qua `GET /branches/:id`, đổi qua `PATCH /branches/:id`:

```json
{ "code": "Q7", "name": "Aura Quận 7",
  "work_start_time": "09:00:00", "work_end_time": "18:00:00", "break_minutes": 60,
  "work_weekdays": [1, 2, 3, 4, 5, 6] }
```

`work_weekdays` là các thứ làm việc, từ 1 (thứ Hai) đến 7 (Chủ nhật); thứ không có trong danh sách là ngày nghỉ. Mỗi ngày làm việc tính một công.

Một nhân viên làm ở chi nhánh khác, kể cả hai chi nhánh trong cùng một ngày, thì không cần khai báo gì: chỉ cần mã của họ đã được ánh xạ trên máy chấm công ở những nơi đó. Ví dụ nhân viên của Gò Vấp làm sáng ở Quận 7, chiều ở Quận 1:

```json
{
  "work_date": "2027-01-12",
  "branch": { "code": "GV", "name": "Aura Gò Vấp" },
  "check_in":  { "at": "2027-01-12T01:00:00Z", "branch": { "code": "Q7", "name": "Aura Quận 7" } },
  "check_out": { "at": "2027-01-12T10:00:00Z", "branch": { "code": "Q1", "name": "Aura Quận 1" } },
  "late_minutes": 0, "early_leave_minutes": 0, "work_units": 1, "status": "normal"
}
```

`branch` luôn là chi nhánh của nhân viên: quản lý chi nhánh đó xem và xác nhận ngày công, và bảng công cuối kỳ chỉ có một dòng cho nhân viên, tính về chi nhánh đó. Giờ vào so với giờ bắt đầu của Quận 7, giờ ra so với giờ kết thúc của Quận 1. Thời gian di chuyển giữa hai nơi nằm giữa giờ vào và giờ ra nên được tính là giờ làm.

Không có endpoint tạo, sửa hay xoá `attendance_days`. Theo tài liệu DDD, ngày công luôn là kết quả tính toán; muốn đổi thì tạo đơn, duyệt, rồi hệ thống tính lại.

Kết quả trả về của `POST /punches/import`:

```json
{ "source_file": "20261207-0915_q7-2026-12.csv",
  "total_rows": 480, "inserted_rows": 455, "duplicate_rows": 22, "error_rows": 3 }
```

Không có bảng riêng cho từng lần import. File gốc được lưu lại nguyên vẹn trong hệ thống; mỗi lượt chấm ghi `source_file` là tên file đã mang nó vào, và ghi máy (`device`) nơi nó phát sinh; máy gắn với chi nhánh. Cần đối chiếu thì mở lại file gốc. Ai tải lên, lúc nào và kết quả đếm được ghi một dòng trong `audit_logs`.

Import lại cùng một file là an toàn: ràng buộc `UNIQUE (device_serial, device_user_id, punched_at)` biến dòng trùng thành `duplicate_rows`.
