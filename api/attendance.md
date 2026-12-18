# Attendance: ngày lễ, lượt chấm, ngày công, kỳ công, bảng công

[← Tổng quan API](api-contract.md)

Cột "Ai" dùng: NV = `employee`, TP = `department_head`, QL = `branch_manager`, HR = `hr`, AD = `admin`. Phạm vi dữ liệu của từng vai trò ở [auth.md](auth.md#xác-thực-và-phân-quyền).

Bảng: `holidays`, `raw_punches`, `attendance_periods`, `attendance_days`, `timesheets`.

| Method | Đường dẫn | Ai | Ý nghĩa |
|---|---|---|---|
| CRUD | `/holidays` | HR, AD | **Đã có.** Ngày lễ theo luật Việt Nam, chung cho mọi chi nhánh, luôn hưởng lương. Tạo với `holiday_date`, `name`; một ngày chỉ có một dòng (trùng trả 409). Lọc `?year=`, `?from=&to=` (khoảng ngày), `?q=` (tên). `DELETE` là xoá mềm (ghi `deleted_at`); sau đó tạo lại được cùng ngày. HR nhập mỗi năm vì Tết, Giỗ Tổ theo âm lịch và ngày nghỉ bù do Chính phủ công bố |
| CRUD | `/attendance-periods` | HR, AD | **Đã có.** Kỳ công: tạo với `name`, `start_date`, `end_date`; kỳ mới ở trạng thái `open`. Hai kỳ chồng ngày trả 409. Chỉ kỳ `open` mới sửa hoặc xoá được (kỳ khác trả 409); `DELETE` là xoá mềm (ghi `deleted_at`), và trả 409 nếu kỳ đã có ngày công hoặc bảng công. Lọc `?status=`, `?year=` (kỳ có ngày trong năm đó), `?q=` (tên) |
| POST | `/punches/import` | HR, AD | Tải file của một máy. Server lưu lại file gốc, ghi lượt chấm và trả ngay kết quả đếm |
| GET | `/punches` | NV xem của mình; TP phòng ban mình; QL, HR, AD | **Đã có.** Lượt chấm thô như máy gửi, mới nhất trước. `?from=&to=` bắt buộc, cách nhau tối đa 62 ngày (ngày tại chi nhánh của máy); lọc `?branch_id=` (chi nhánh của máy), `?employee_id=`; phân trang. Thu hẹp theo nhân viên trong phạm vi của tài khoản; lượt chấm chưa gán nhân viên chỉ phạm vi `all` thấy. Xem [Lượt chấm](#lượt-chấm) |
| GET | `/attendance/today` | NV chỉ mình; TP, QL, HR, AD | **Đã có.** Bảng chấm công trong ngày của một chi nhánh, kèm người được điều đi, điều đến và số người từng phòng ban so với mức tối thiểu. Xem [Bảng "Hôm nay"](#bảng-hôm-nay) |
| POST | `/simulator/punches`, `/simulator/days`, `/simulator/watch` | HR, AD | **Đã có, chỉ máy dev và server thử.** Máy chấm công giả lập, và nút chạy ngay tác vụ theo dõi chấm công. Xem [Máy chấm công giả lập](#máy-chấm-công-giả-lập) |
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

## Lượt chấm

Một lượt chấm thô (`raw_punches`) đi vào hệ thống như máy gửi: máy được tìm theo `device_serial`, nhân viên được tìm qua mã trên máy (`device_user_id`) đang có hiệu lực vào ngày đó ở chi nhánh của máy ([gán mã trên máy](organization.md)). Chưa tìm được thì `device` hoặc `employee` là null, lượt chấm vẫn được lưu. Cùng máy, cùng mã, cùng thời điểm chỉ lưu một lần. Lượt chấm không bao giờ bị sửa hay xoá.

```json
{ "id": "…", "device_serial": "SIM-Q1", "device_user_id": "SKIN0001",
  "punched_at": "2026-12-18T02:05:00Z", "verify_type": "fingerprint", "source": "push", "source_file": null,
  "device": { "id": "…", "code": "SIM-Q1", "name": "Máy chấm công giả lập Q1" },
  "branch": { "id": "…", "code": "Q1", "name": "Aura Clinic Quận 1" },
  "employee": { "id": "…", "code": "SKIN0001", "name": "Nguyễn Mai Anh" } }
```

## Bảng "Hôm nay"

`GET /attendance/today?branch_id=&department_id=&date=` trả bảng của một chi nhánh trong một ngày (mặc định hôm nay tại chi nhánh), không phân trang. Tài khoản phạm vi `all` phải gửi `branch_id`; Tổng quản lý luôn xem chi nhánh mình, Trưởng phòng luôn xem phòng ban mình ở chi nhánh mình (gửi nơi khác trả 403); nhân viên chỉ thấy dòng của mình.

Ai phải làm: nhân viên đang làm (`active`) của chi nhánh, đã vào làm trước hoặc đúng ngày đó, vào các thứ làm việc không phải ngày lễ. Khi có lịch tuần, danh sách này sẽ lấy theo lịch.

Trạng thái lúc vào (`arrival`), với chi nhánh 09:00–18:00, cho phép trễ 10 phút, `absent_after_minutes` 60:

| Trạng thái | Khi nào |
|---|---|
| `on_time` | Lượt chấm đầu tiên trước 09:11 (trễ không quá 10 phút) |
| `late` | Lượt chấm đầu tiên từ 09:11; `late_minutes` tính từ 09:00 |
| `pending` | Chưa chấm, còn trong 10 phút cho phép |
| `not_arrived` | Chưa chấm, đã quá 10 phút cho phép |
| `absent` | Chưa chấm khi đã quá 60 phút (từ 10:01), hoặc ngày đã qua: có thể nghỉ đột xuất |
| `day_off` | Ngày nghỉ của chi nhánh hoặc ngày lễ |

Lúc ra (`departure`): `none` khi chưa chấm; `working` khi mới chấm vào và ngày chưa hết; `left` hoặc `left_early` (kèm `early_leave_minutes`) theo lượt chấm cuối khi có từ hai lượt; `missing_out` khi chỉ có một lượt và ngày đã hết (quá giờ kết thúc thêm `absent_after_minutes`, hoặc ngày đã qua). Trễ và về sớm so với giờ của chi nhánh nơi chấm, như ngày công.

```json
{ "date": "2026-12-18", "branch": { "id": "…", "code": "Q1", "name": "Aura Clinic Quận 1" },
  "working_day": true, "holiday": null,
  "work_start_time": "09:00:00", "work_end_time": "18:00:00",
  "late_grace_minutes": 10, "early_leave_grace_minutes": 10, "absent_after_minutes": 60,
  "summary": { "expected": 8, "pending": 0, "on_time": 5, "late": 1, "not_arrived": 0, "absent": 2, "day_off": 0 },
  "rows": [{ "employee": { "id": "…", "code": "SKIN0001", "name": "Nguyễn Mai Anh" },
             "department": { "id": "…", "code": "SKIN", "name": "Chăm sóc da" },
             "check_in_at": "2026-12-18T02:21:00Z", "check_out_at": null, "punch_count": 1,
             "arrival": "late", "late_minutes": 21, "departure": "working", "early_leave_minutes": 0,
             "support": null }],
  "staffing": [{ "department": { "id": "…", "code": "SKIN", "name": "Chăm sóc da" }, "min_staff": 3,
                 "expected": 6, "absent": 2, "lent_out": 1, "borrowed": 1, "available": 4, "shortfall": 0,
                 "request": { "id": "…", "headcount": 1, "assigned": 1, "status": "filled" } }] }
```

`absent_after_minutes` là của từng chi nhánh, sửa ở `PATCH /branches/:id`.

**Người được điều đi hỗ trợ** ([dispatch.md](dispatch.md#điều-động)): mỗi dòng có `support`, là `null` hoặc `{ "direction": "out" | "in", "branch": { id, code, name } }`.

- `out`: người của chi nhánh được điều đi chi nhánh khác ngày đó; `branch` là nơi họ đến giúp. Dòng vẫn nằm trên bảng của chi nhánh mình.
- `in`: người chi nhánh khác được điều đến giúp; `branch` là nơi họ từ đó đến. Họ có thêm một dòng trên bảng của chi nhánh nhận, sau các dòng của chi nhánh, và được đếm trong `summary`. Trạng thái lúc vào tính theo lượt chấm của họ trong ngày, ở bất kỳ máy nào.
- Nhân viên (phạm vi `own`) chỉ thấy `out` của chính mình.

**Số người từng phòng ban** (`staffing`): mỗi phòng ban có mức tối thiểu ở chi nhánh, hoặc có người trên bảng, một dòng, xếp theo mã phòng ban; chỉ phòng ban trong phạm vi xem (TP chỉ phòng ban mình; lọc `department_id` thì chỉ phòng ban đó). Phạm vi `own` nhận `[]`.

- `available` = `expected` − `lent_out` − `absent` + `borrowed`; `shortfall` = max(0, `min_staff` − `available`).
- `min_staff` là 0 khi phòng ban không có mức tối thiểu. Ngày nghỉ hay ngày lễ: mọi số đếm và `shortfall` là 0.
- `request` là yêu cầu hỗ trợ mới nhất của đơn vị trong ngày còn `open`, `partially_filled` hoặc `filled`, hoặc `null`.

Ý nghĩa từng trường ở [Số người của đơn vị trong ngày](dispatch.md#số-người-của-đơn-vị-trong-ngày).

## Máy chấm công giả lập

Để thử các màn chấm công khi chưa có máy thật. Chỉ có khi API chạy với `PUNCH_SIMULATOR=true` (mặc định bật ở `docker-compose.yml` cho máy dev); `docker-compose.prod.yml` luôn tắt, nên ở production ba đường dẫn này trả 404. Cần quyền `punch.import`.

- `POST /simulator/punches` `{ employee_id, punched_at?, verify_type?, branch_id? }`: chấm cho một nhân viên, mặc định là bây giờ, ở máy ảo của chi nhánh nhân viên. `branch_id` là chi nhánh khác có máy ảo nhận lượt chấm, để thử người được điều đi hỗ trợ chấm công ở nơi nhận; chi nhánh không tồn tại hoặc đang tạm ngừng trả 400 `branch_id does not exist, or the branch is inactive`. Lần đầu, server tạo máy ảo `SIM-<mã chi nhánh>` cho chi nhánh đó và gán mã nhân viên lên máy (cả hai ghi nhật ký), rồi ghi lượt chấm qua cùng đường nhận như máy thật. Trả lượt chấm vừa ghi (201). Trùng thời điểm trả 409; thời điểm ở tương lai hoặc quá 62 ngày, nhân viên đã nghỉ hoặc chưa vào làm trả 400.
- `POST /simulator/days` `{ branch_id, date }`: sinh một ngày cho mọi người phải làm của chi nhánh: khoảng 70% đúng giờ, 20% trễ, 10% vắng; giờ ra có người về sớm, có người quên chấm ra. Chỉ ghi các lượt đã tới giờ. Cùng chi nhánh, cùng ngày luôn sinh đúng các lượt đó, nên bấm lại sau vài giờ chỉ thêm các lượt mới tới giờ (`duplicates` đếm các lượt đã có). Trả `{ employees, punches, duplicates, absent }`. Ngày ở tương lai, quá 62 ngày hoặc không phải ngày làm việc trả 400.
- `POST /simulator/watch`, không có body: chạy ngay một lượt [tác vụ theo dõi chấm công](dispatch.md#tác-vụ-theo-dõi-chấm-công) (báo trễ, vắng, tự xin người, ghi người được điều đã đến, cho yêu cầu quá hạn hết hạn), để thử mà không phải chờ lượt chạy kế tiếp. Chạy được cả khi tác vụ nền đang tắt (`ATTENDANCE_WATCH` không bật). Việc nào đã làm trong ngày thì không làm lại, nên bấm nhiều lần không gửi trùng thông báo. Trả 200:

  ```json
  { "branches": 3, "notifications": 4, "requests_created": 1, "requests_adjusted": 0,
    "requests_cancelled": 0, "requests_expired": 0, "arrivals": 0 }
  ```

  | Trường | Ý nghĩa |
  |---|---|
  | `branches` | Số chi nhánh được theo dõi (đang hoạt động, có máy `push` hoặc `pull` đang bật) |
  | `notifications` | Số thông báo đã gửi về trễ, vắng, yêu cầu hệ thống tự tạo và yêu cầu hết hạn |
  | `requests_created` | Số yêu cầu hỗ trợ hệ thống tự tạo |
  | `requests_adjusted` | Số yêu cầu tự tạo được sửa lại `headcount` |
  | `requests_cancelled` | Số yêu cầu tự tạo bị hệ thống tự huỷ vì đơn vị đã đủ người |
  | `requests_expired` | Số yêu cầu hết hạn |
  | `arrivals` | Số người được điều được ghi đã đến nhờ lượt chấm ở chi nhánh nhận |
