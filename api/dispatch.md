# Điều phối: mức tối thiểu, yêu cầu hỗ trợ, điều động, thông báo

[← Tổng quan API](api-contract.md)

Cột "Ai" ghi năm vai trò có sẵn: NV = `employee`, TP = `department_head` (Trưởng phòng), QL = `branch_manager` (Tổng quản lý), HR = `hr`, AD = `admin`. Đó là mặc định: endpoint kiểm tra theo **quyền** của vai trò (`<tài nguyên>.read` để xem, `.write` để ghi), và admin đổi được quyền của từng vai trò. Chi tiết ở [auth.md](auth.md#xác-thực-và-phân-quyền).

"Đơn vị" là **một phòng ban tại một chi nhánh**, ví dụ phòng Chăm sóc da ở Q1. Người phụ trách đơn vị là Trưởng phòng ở đó; Tổng quản lý phụ trách cả chi nhánh (xem [Trưởng phòng và Tổng quản lý](auth.md#trưởng-phòng-và-tổng-quản-lý)).

Bảng: `staffing_rules`, `support_requests`, `support_assignments`, `notifications`, và `watch_marks` (bảng nội bộ của tác vụ theo dõi, không có API). Chi nhánh có thêm `support_wait_minutes` ([organization.md](organization.md)).

Tất cả các dòng trong bảng này **đã có**. Mọi endpoint cần access token và có rate limit như mọi endpoint khác.

| Method | Đường dẫn | Ai | Ý nghĩa |
|---|---|---|---|
| CRUD | `/staffing-rules` | HR, AD; TP đơn vị mình; QL chỉ xem chi nhánh mình | Số người ít nhất một đơn vị cần mỗi ngày làm việc. Xem [Mức tối thiểu](#mức-tối-thiểu) |
| CRUD | `/support-requests` | HR, AD; TP xem yêu cầu của phòng ban mình ở mọi chi nhánh, tạo và sửa cho đơn vị mình; QL chỉ xem | Một đơn vị xin người từ chi nhánh khác cho một ngày. Xem [Yêu cầu hỗ trợ](#yêu-cầu-hỗ-trợ) |
| POST | `/support-requests/:id/cancel` | HR, AD; TP của đơn vị cần người | Huỷ yêu cầu; người đã điều mà chưa đến được rút về |
| GET | `/support-requests/:id/suggestions` | HR, AD (gửi `branch_id`); TP, QL cho chi nhánh mình | Người một chi nhánh có thể cho đi, ai ít đi hỗ trợ nhất đứng trước. Xem [Gợi ý người](#gợi-ý-người) |
| GET | `/support-assignments`, `/support-assignments/:id` | HR, AD, QL; TP phòng ban mình; NV chỉ của mình | Ai được điều đi đâu. Xem [Điều động](#điều-động) |
| POST | `/support-assignments` | HR, AD; TP của đơn vị cho người | Cho 1 đến 20 người đi hỗ trợ một yêu cầu |
| PATCH | `/support-assignments/:id` | HR, AD; TP của đơn vị nhận người | Xác nhận tay người được điều đã đến, hoặc gỡ xác nhận đó |
| DELETE | `/support-assignments/:id` | HR, AD; TP của đơn vị cho người | Rút người về khi người đó chưa đến |
| GET | `/notifications`, `/notifications/:id` | đã đăng nhập, chỉ của mình | Hộp thông báo trong web. Xem [Thông báo](#thông-báo) |
| GET | `/notifications/unread-count` | đã đăng nhập | Số thông báo chưa đọc |
| PATCH | `/notifications/:id` | đã đăng nhập | Đánh dấu đã đọc hay chưa đọc |
| POST | `/notifications/read-all` | đã đăng nhập | Đánh dấu đã đọc mọi thông báo |
| DELETE | `/notifications/:id` | đã đăng nhập | Xoá mềm một thông báo |

Ngoài các endpoint trên: [tác vụ theo dõi chấm công](#tác-vụ-theo-dõi-chấm-công) chạy nền trong API; `GET /attendance/today` có thêm số người từng phòng ban (`staffing`) và người được điều đi, điều đến (`support`) ([attendance.md](attendance.md#bảng-hôm-nay)); `POST /simulator/watch` chạy ngay một lượt tác vụ theo dõi ([attendance.md](attendance.md#máy-chấm-công-giả-lập)).

## Quyền và phạm vi

Migration `0010_dispatch_support.sql` thêm quyền mặc định cho các vai trò có sẵn. Vai trò đã có một trong các quyền này (admin đã sửa tay) thì không bị đụng.

| Vai trò | Quyền thêm |
|---|---|
| `hr`, `department_head` | `staffing_rule.read`, `staffing_rule.write`, `support_request.read`, `support_request.write`, `support_assignment.read`, `support_assignment.write` |
| `branch_manager` | `staffing_rule.read`, `support_request.read`, `support_assignment.read` (chỉ xem) |
| `employee` | `support_assignment.read`: xem mình được điều đi đâu |
| `admin` | Vai trò hệ thống, luôn có mọi quyền |

Quyền cho biết làm được loại việc nào; phạm vi dữ liệu của tài khoản quyết định làm ở đâu:

| Việc | `all` (HR, AD) | `branch` (QL) | `department` (TP) | `own` (NV) |
|---|---|---|---|---|
| Xem mức tối thiểu | mọi đơn vị | chi nhánh mình | đơn vị mình | 403 |
| Tạo, sửa, xoá mức tối thiểu | mọi đơn vị | chi nhánh mình, nếu vai trò có `.write` (mặc định không) | đơn vị mình | không |
| Xem yêu cầu hỗ trợ | mọi yêu cầu | mọi yêu cầu: QL giám sát cả việc nhận lẫn cho người | yêu cầu của phòng ban mình, ở mọi chi nhánh | 403 |
| Tạo, sửa, huỷ, xoá yêu cầu | mọi đơn vị | chi nhánh mình, nếu vai trò có `.write` | đơn vị mình (bên cần người) | không |
| Cho người, rút người | mọi đơn vị | chi nhánh mình, nếu vai trò có `.write` | đơn vị mình (bên cho người) | không |
| Xác nhận đã đến | mọi đơn vị | chi nhánh mình, nếu vai trò có `.write` | đơn vị mình (bên nhận người) | không |
| Xem điều động | mọi điều động | mọi điều động | điều động của phòng ban mình | của chính mình |

Bản ghi ngoài phạm vi xem trả 404. Bản ghi thấy được nhưng không phải của mình để ghi trả 403. Lọc `branch_id`, `department_id` ra ngoài phạm vi trả 403.

**Thông báo** không cần quyền nào, chỉ cần đăng nhập: tài khoản nào cũng phải đọc được thứ hệ thống gửi cho mình, giống `/auth/me` và trợ lý AI. Không ai đọc được thông báo của người khác.

**Nhật ký:** mọi thao tác ghi trên `staffing_rules`, `support_requests`, `support_assignments` tạo một dòng `audit_logs` trong cùng transaction. Hành động: `create`, `update`, `delete`, thêm `cancel` (huỷ yêu cầu) và `expire` (yêu cầu hết hạn). Việc tác vụ theo dõi tự làm có `via = "system"` và `actor` là `null`. Đánh dấu đã đọc và xoá thông báo không ghi nhật ký.

## Mức tối thiểu

`/staffing-rules`: số người ít nhất đơn vị cần có mặt mỗi ngày làm việc của chi nhánh.

```json
{
  "id": "…",
  "branch": { "id": "…", "code": "Q1", "name": "Aura Clinic Quận 1" },
  "department": { "id": "…", "code": "SKIN", "name": "Chăm sóc da" },
  "min_staff": 3
}
```

Đơn vị không có mức tối thiểu thì coi như 0: hệ thống không bao giờ tự xin người cho nó, và nó cho đi được mọi người đang có mặt. Mỗi đơn vị có nhiều nhất một dòng chưa xoá.

| Thao tác | Chi tiết |
|---|---|
| `GET /staffing-rules` | Lọc `?branch_id=&department_id=`, phân trang; xếp theo mã chi nhánh rồi mã phòng ban. QL chỉ thấy chi nhánh mình, TP chỉ thấy đơn vị mình |
| `GET /staffing-rules/:id` | Ngoài phạm vi xem trả 404 |
| `POST /staffing-rules` | **`branch_id`**, **`department_id`**, **`min_staff`** (1 đến 500). Trả 201 |
| `PATCH /staffing-rules/:id` | Chỉ **`min_staff`**. Chi nhánh và phòng ban của một dòng không đổi được (gửi trường khác trả 400) |
| `DELETE /staffing-rules/:id` | Xoá mềm (ghi `deleted_at`). Luôn được, vì không gì trỏ tới dòng này. Yêu cầu tạo tay và yêu cầu đã có người được điều giữ nguyên; yêu cầu `auto` hôm đó còn chờ mà chưa ai đụng tới thì tác vụ theo dõi tự huỷ ở lượt kế tiếp, vì đơn vị không còn cần người. Sau đó tạo lại được cho cùng đơn vị |

| HTTP | `message` | Khi nào |
|---|---|---|
| 400 | `min_staff must be between 1 and 500` | `min_staff` ngoài khoảng |
| 400 | `branch_id or department_id does not exist, or the branch or the department is inactive` | Chi nhánh hay phòng ban không tồn tại, đã xoá hoặc đang tạm ngừng |
| 400 | `no field to update` | `PATCH` không có trường nào |
| 403 | | Đơn vị ngoài phạm vi ghi của tài khoản; tài khoản phạm vi `own` |
| 404 | | Không có dòng đó, hoặc dòng ngoài phạm vi xem |
| 409 | `the department already has a minimum at this branch` | Đơn vị đã có mức tối thiểu |

## Số người của đơn vị trong ngày

Hệ thống đếm số người của từng đơn vị trong một ngày để: hiện trên bảng "Hôm nay" (`staffing` của `GET /attendance/today`), tự xin người khi thiếu, và chặn cho người đi quá tay. Mỗi phòng ban có mức tối thiểu ở chi nhánh, hoặc có người trên bảng, là một dòng, xếp theo mã phòng ban:

```json
{
  "department": { "id": "…", "code": "SKIN", "name": "Chăm sóc da" },
  "min_staff": 3,
  "expected": 6, "absent": 2, "lent_out": 1, "borrowed": 1, "available": 4, "shortfall": 0,
  "request": { "id": "…", "headcount": 1, "assigned": 1, "status": "filled" }
}
```

| Trường | Ý nghĩa |
|---|---|
| `min_staff` | Mức tối thiểu; 0 khi đơn vị không có |
| `expected` | Người của đơn vị phải đi làm ngày đó, kể cả người được điều đi |
| `absent` | Người của đơn vị bị tính vắng (`arrival` là `absent`), không tính người được điều đi |
| `lent_out` | Người của đơn vị được điều đi chi nhánh khác ngày đó |
| `borrowed` | Người chi nhánh khác được điều đến giúp đơn vị ngày đó |
| `available` | `expected − lent_out − absent + borrowed` |
| `shortfall` | `max(0, min_staff − available)`: còn thiếu bao nhiêu người |
| `request` | Yêu cầu hỗ trợ mới nhất của đơn vị trong ngày còn `open`, `partially_filled` hoặc `filled`: `{ id, headcount, assigned, status }`; `null` khi không có |

- Người chưa chấm mà chưa tới mốc vắng (`pending`, `not_arrived`) vẫn được tính là có mặt. Người được điều đến được tính vào `borrowed` dù đã chấm hay chưa.
- Ngày nghỉ của chi nhánh hoặc ngày lễ: mọi số đếm là 0, `shortfall` là 0.
- "Người phải đi làm" là mọi nhân viên đang làm của đơn vị, đã vào làm trước hoặc đúng ngày đó, vào ngày làm việc không phải ngày lễ. Chưa có lịch tuần, nên người nghỉ theo lịch riêng (Excel) vẫn bị tính vắng.
- Người giữ chức danh quản lý (trưởng nhóm, `is_manager`) cũng được đếm như mọi người, vì trưởng nhóm cũng trực tiếp làm dịch vụ cho khách: có mặt thì tính vào `available`, vắng thì tính vào `absent`. Họ chỉ không được cho mượn (xem [Điều động](#điều-động)).
- Số người một đơn vị cho đi được mà vẫn giữ mức tối thiểu: `can_lend = max(0, available − min_staff)`.

## Yêu cầu hỗ trợ

`/support-requests`: một đơn vị xin người từ chi nhánh khác cho một ngày. Trưởng phòng cùng phòng ban ở chi nhánh khác xem yêu cầu và chọn người cho đi; nhiều chi nhánh có thể cùng góp người cho đến khi đủ.

```json
{
  "id": "…",
  "branch": { "id": "…", "code": "Q1", "name": "Aura Clinic Quận 1" },
  "department": { "id": "…", "code": "SKIN", "name": "Chăm sóc da" },
  "position": null,
  "work_date": "2026-12-18",
  "headcount": 2, "assigned": 1, "arrived": 0,
  "reason": "Hai kỹ thuật viên nghỉ ốm",
  "status": "partially_filled",
  "origin": "manual",
  "expires_at": "2026-12-18T05:00:00Z",
  "created_at": "2026-12-18T03:00:00Z",
  "created_by": { "id": "…", "name": "Nguyễn Thị Mai Anh", "email": "maianh@example.com" },
  "cancel_reason": null,
  "assignments": [
    { "id": "…", "request_id": "…",
      "employee": { "id": "…", "code": "SKIN-7C1D20", "name": "Trần Thị Bích" },
      "from_branch": { "id": "…", "code": "Q7", "name": "Aura Quận 7" },
      "to_branch": { "id": "…", "code": "Q1", "name": "Aura Clinic Quận 1" },
      "department": { "id": "…", "code": "SKIN", "name": "Chăm sóc da" }, "work_date": "2026-12-18",
      "assigned_by": { "id": "…", "name": "Lê Văn Hùng", "email": "hung.le@example.com" },
      "assigned_at": "2026-12-18T03:10:00Z", "arrived_at": null, "arrival_source": null }
  ]
}
```

| Trường | Ý nghĩa |
|---|---|
| `branch`, `department` | Đơn vị cần người |
| `position` | Chức danh cần; `null` là chức danh nào của phòng ban cũng được |
| `headcount` | Số người cần, 1 đến 20 |
| `assigned`, `arrived` | Số người đang được điều tới yêu cầu (chưa bị rút), và số người trong đó đã đến |
| `origin` | `manual`: người tạo. `auto`: hệ thống tự tạo khi đơn vị thiếu người |
| `expires_at` | Lúc hết hạn chờ: đợi `support_wait_minutes` của chi nhánh cần người (mặc định 120, sửa ở `PATCH /branches/:id`), tính từ lúc tạo, hoặc từ giờ bắt đầu làm của ngày `work_date` nếu lúc tạo chưa tới giờ đó (xin trước cho một ngày sau thì chờ tới ngày đó mới tính); không quá giờ kết thúc làm việc của ngày `work_date` |
| `created_by` | Tài khoản tạo `{ id, name, email }`; `null` khi hệ thống tự tạo, hoặc tài khoản đó đã bị xoá |
| `cancel_reason` | Lý do huỷ; `null` khi chưa huỷ hoặc huỷ không ghi lý do |
| `assignments` | Những người đang được điều tới yêu cầu, theo thứ tự điều (xem [Điều động](#điều-động)); người đã rút không có ở đây |

### Trạng thái

| `status` | Khi nào |
|---|---|
| `open` | Chưa ai được điều |
| `partially_filled` | Đã điều một phần: `assigned` lớn hơn 0 và nhỏ hơn `headcount` |
| `filled` | Đủ người, nhưng chưa phải ai cũng đã đến |
| `completed` | Đủ người và mọi người đã đến |
| `expired` | Tới `expires_at` mà chưa đủ người. Người đã điều vẫn đi, và lượt đến của họ vẫn được ghi |
| `cancelled` | Đã huỷ, bằng tay hay hệ thống tự huỷ |

```
open ⇄ partially_filled ⇄ filled ⇄ completed
open, partially_filled ──tới expires_at──▶ expired
open, partially_filled, filled ──huỷ (chưa ai đến)──▶ cancelled
```

Trạng thái được tính lại mỗi khi có người được điều, bị rút, đến hay gỡ xác nhận đến, và khi sửa `headcount`: rút người làm `filled` lùi về `partially_filled` hay `open`; gỡ xác nhận tay làm `completed` lùi về `filled`. `expired` và `cancelled` không đổi nữa. `completed`, `expired`, `cancelled` là yêu cầu đã kết thúc: không sửa, không huỷ, không nhận thêm người.

### Danh sách và xem một

`GET /support-requests` lọc `?status=&branch_id=&department_id=&date_from=&date_to=&direction=`, phân trang; xếp theo `work_date` mới nhất trước, rồi theo lúc tạo mới nhất trước. `date_from`, `date_to` so với `work_date`.

| `direction` | Trả về |
|---|---|
| bỏ trống | Mọi yêu cầu trong phạm vi xem |
| `outgoing` | Yêu cầu của nơi mình: đơn vị mình với TP, chi nhánh mình với QL. Kèm `branch_id` khác chi nhánh mình trả 403 |
| `incoming` | Yêu cầu của các chi nhánh khác (với TP: của phòng ban mình), tức những yêu cầu mình có thể cho người |

- Tài khoản phạm vi `all` gửi `direction` trả 400: nó không gắn với chi nhánh nào.
- TP lọc `department_id` khác phòng ban mình trả 403. Tài khoản phạm vi `own` trả 403.
- `GET /support-requests/:id`: yêu cầu ngoài phạm vi xem trả 404.

### Tạo

`POST /support-requests` → 201, yêu cầu vừa tạo, `origin` là `manual`.

| Trường | Ý nghĩa |
|---|---|
| `branch_id`, `department_id` | Đơn vị cần người. TP bỏ trống thì lấy đơn vị mình; gửi đơn vị khác trả 403. Tài khoản khác phải gửi cả hai |
| **`work_date`** | Ngày cần người: ngày làm việc của chi nhánh (không phải thứ nghỉ, không phải ngày lễ), từ hôm nay đến 14 ngày tới (theo ngày tại chi nhánh), và giờ làm của ngày đó chưa hết |
| **`headcount`** | 1 đến 20 |
| `position_id` | Chức danh cần: phải tồn tại và là chức danh của phòng ban, hoặc chức danh dùng chung; không được là chức danh quản lý (`is_manager`), vì yêu cầu chỉ xin nhân viên dưới quyền. Khi sửa, chức danh yêu cầu đang có được giữ nguyên dù sau đó nó thành chức danh quản lý |
| `reason` | Lý do, văn bản tối đa 255 ký tự |

Một đơn vị tạo được nhiều yêu cầu cho cùng một ngày. Tạo xong, hệ thống báo `support_requested` (xem [Thông báo](#thông-báo)).

### Sửa

`PATCH /support-requests/:id` `{ "headcount"?, "position_id"?, "reason"? }`; gửi `null` để xoá chức danh hay lý do.

- Chỉ sửa được yêu cầu đang `open` hoặc `partially_filled`.
- `headcount` không được nhỏ hơn số người đã điều (`assigned`). Hạ `headcount` bằng `assigned` thì yêu cầu thành `filled` (hoặc `completed` nếu mọi người đã đến).
- Từ lúc có người sửa tay, hệ thống thôi tự chỉnh và tự huỷ yêu cầu đó, kể cả khi nó là yêu cầu `auto`.
- Không gửi thông báo.

### Huỷ

`POST /support-requests/:id/cancel` `{ "reason"? }` → 200, yêu cầu sau khi huỷ. Body phải là JSON: gửi `{}` khi không ghi lý do.

- Huỷ được yêu cầu `open`, `partially_filled`, `filled` khi chưa ai đến.
- Người đã điều (chưa đến) được rút về: điều động của họ bị xoá mềm.
- Hệ thống báo `support_cancelled` cho Trưởng phòng cùng phòng ban ở các chi nhánh khác, bên cần người và những người vừa bị rút.
- Yêu cầu `auto` bị huỷ thì hôm đó hệ thống không tự tạo lại cho đơn vị.

### Xoá

`DELETE /support-requests/:id`: xoá mềm (ghi `deleted_at`), ở trạng thái nào cũng được, miễn không còn người được điều. Còn người thì huỷ trước (huỷ rút người về). Yêu cầu `auto` bị xoá thì hôm đó hệ thống cũng không tự tạo lại.

### Gợi ý người

`GET /support-requests/:id/suggestions?branch_id=`: người một chi nhánh có thể cho đi hỗ trợ yêu cầu.

- `branch_id` là chi nhánh cho người. TP và QL luôn dùng chi nhánh mình: bỏ trống được, gửi chi nhánh khác trả 403. Tài khoản phạm vi `all` phải gửi.
- Không được là chi nhánh cần người (400).
- Người giữ chức danh quản lý (`is_manager`) không có trong danh sách.

```json
{
  "branch": { "id": "…", "code": "Q7", "name": "Aura Quận 7" },
  "min_staff": 3, "expected": 6, "available": 5, "can_lend": 2,
  "employees": [
    { "employee": { "id": "…", "code": "SKIN-7C1D20", "name": "Trần Thị Bích" },
      "position": { "id": "…", "code": "KTV", "name": "Kỹ thuật viên" },
      "arrival": "on_time", "recent_supports": 0 }
  ]
}
```

| Trường | Ý nghĩa |
|---|---|
| `branch` | Chi nhánh cho người |
| `min_staff`, `expected`, `available` | Của đơn vị cho người (cùng phòng ban, ở `branch`) vào ngày `work_date`, như trên bảng "Hôm nay"; 0 khi đơn vị không có ai và không có mức tối thiểu |
| `can_lend` | Số người cho đi được mà đơn vị vẫn giữ mức tối thiểu: `max(0, available − min_staff)` |
| `employees` | Người của đơn vị cho người: có trên bảng ngày đó, không `absent`, `not_arrived` hay `day_off`, chưa được điều đi đâu trong ngày, không phải người được điều đến; đúng chức danh nếu yêu cầu có ghi |
| `employees[].arrival` | Trạng thái lúc vào của người đó trên bảng ngày `work_date` (ngày sau hôm nay là `pending`) |
| `employees[].recent_supports` | Số lần được điều đi trong 30 ngày tính đến `work_date` (điều động đã rút không tính). Danh sách xếp theo số này tăng dần, rồi theo tên |

Danh sách có thể dài hơn `can_lend`; cho nhiều hơn `can_lend` người thì `POST /support-assignments` trả 409.

### Lỗi

| HTTP | `message` | Khi nào |
|---|---|---|
| 400 | `branch_id is required`, `department_id is required` | Tạo: tài khoản không phải TP mà thiếu đơn vị. Gợi ý: tài khoản phạm vi `all` thiếu `branch_id` |
| 400 | `headcount must be between 1 and 20` | Tạo, sửa |
| 400 | `work_date cannot be in the past` | Tạo |
| 400 | `work_date must be within the next 14 days` | Tạo |
| 400 | `work_date is not a working day at this branch` | Tạo: thứ nghỉ của chi nhánh hoặc ngày lễ |
| 400 | `the work day of work_date is already over at this branch` | Tạo: đã qua giờ kết thúc làm việc của ngày đó |
| 400 | `branch_id does not exist, or the branch is inactive` | Tạo |
| 400 | `department_id does not exist, or the department is inactive` | Tạo |
| 400 | `position_id does not exist, or is not a position of the department` | Tạo, sửa |
| 400 | `position_id is a manager's position, which a request cannot ask for` | Tạo, sửa: chức danh quản lý (sửa: chỉ khi đổi sang chức danh đó) |
| 400 | `direction needs an account tied to a branch` | Danh sách: tài khoản phạm vi `all` gửi `direction` |
| 400 | `status must be one of: open, partially_filled, filled, completed, expired, cancelled`, `direction must be one of: outgoing, incoming` | Danh sách: giá trị lọc sai |
| 400 | `date_to must not be before date_from` | Danh sách: khoảng ngày ngược |
| 400 | `branch_id must be another branch than the request's` | Gợi ý cho chính chi nhánh cần người |
| 400 | `branch_id does not exist` | Gợi ý: chi nhánh không tồn tại |
| 400 | `no field to update` | `PATCH` không có trường nào |
| 403 | | Đơn vị ngoài phạm vi ghi; lọc ngoài phạm vi; gợi ý cho chi nhánh không phải của mình; tài khoản phạm vi `own` |
| 404 | | Không có yêu cầu đó, hoặc yêu cầu ngoài phạm vi xem |
| 409 | `the request no longer takes changes` | Sửa yêu cầu không còn `open`, `partially_filled` |
| 409 | `headcount is below the people already assigned` | Sửa `headcount` nhỏ hơn `assigned` |
| 409 | `the request is already over` | Huỷ yêu cầu `completed`, `expired` hoặc `cancelled` |
| 409 | `people already arrived for the request` | Huỷ khi đã có người đến |
| 409 | `people are assigned to the request` | Xoá khi còn người được điều |

## Điều động

`/support-assignments`: một người được điều đi hỗ trợ một yêu cầu. Bên cho người chọn và rút người; bên nhận người xác nhận người đã đến, hoặc lượt chấm ở máy của chi nhánh nhận tự xác nhận.

```json
{
  "id": "…",
  "request_id": "…",
  "employee": { "id": "…", "code": "SKIN-7C1D20", "name": "Trần Thị Bích" },
  "from_branch": { "id": "…", "code": "Q7", "name": "Aura Quận 7" },
  "to_branch": { "id": "…", "code": "Q1", "name": "Aura Clinic Quận 1" },
  "department": { "id": "…", "code": "SKIN", "name": "Chăm sóc da" },
  "work_date": "2026-12-18",
  "assigned_by": { "id": "…", "name": "Lê Văn Hùng", "email": "hung.le@example.com" },
  "assigned_at": "2026-12-18T03:10:00Z",
  "arrived_at": null,
  "arrival_source": null
}
```

| Trường | Ý nghĩa |
|---|---|
| `from_branch` | Chi nhánh cho người: chi nhánh của nhân viên lúc được điều |
| `to_branch`, `department`, `work_date` | Của yêu cầu |
| `assigned_by` | Tài khoản đã cho người đi; `null` khi tài khoản đó đã bị xoá |
| `arrived_at` | Lúc đến: lượt chấm đầu tiên ở máy của chi nhánh nhận trong ngày, hoặc lúc bên nhận xác nhận tay; `null` khi chưa đến |
| `arrival_source` | `punch` (lượt chấm) hoặc `manual` (xác nhận tay); `null` khi chưa đến |

Mỗi nhân viên có nhiều nhất một điều động chưa rút mỗi ngày.

### Danh sách và xem một

`GET /support-assignments` lọc `?request_id=&employee_id=&from_branch_id=&date_from=&date_to=`, phân trang; chỉ điều động chưa rút; xếp theo `work_date` mới nhất trước, rồi theo lúc điều. `date_from`, `date_to` so với `work_date`. HR, AD, QL thấy mọi điều động; TP thấy điều động của phòng ban mình ở mọi chi nhánh; nhân viên (`own`) chỉ thấy của chính mình. `GET /support-assignments/:id` ngoài phạm vi xem trả 404.

### Cho người

`POST /support-assignments` `{ "request_id", "employee_ids": ["…", "…"] }` → 201, trả lại **cả yêu cầu hỗ trợ** sau khi điều (kèm `assignments`).

- Mỗi lần chọn 1 đến 20 người, mỗi người một lần, và không quá số người yêu cầu còn thiếu (`headcount − assigned`).
- Yêu cầu phải đang `open` hoặc `partially_filled`.
- Mọi người phải cùng phòng ban của yêu cầu và cùng một chi nhánh, khác chi nhánh cần người. Chi nhánh đó phải trong phạm vi ghi của người gọi: TP chỉ cho người của đơn vị mình.
- Mỗi người phải đang làm (`active`: không nghỉ việc, không `on_leave`) và đã vào làm trước hoặc đúng `work_date`; đúng chức danh nếu yêu cầu có ghi; chưa được điều đi đâu ngày đó; và có trên bảng của chi nhánh cho người ngày đó mà không `absent`, `not_arrived`, `day_off`. Tức là hôm nay thì người đó đã đến, hoặc chưa quá phút cho phép trễ.
- Cho đi xong, đơn vị cho người không được rơi xuống dưới mức tối thiểu: số người cho không quá `can_lend` của đơn vị đó ngày đó. Hai lần cho người cùng lúc từ một đơn vị chờ nhau, nên không lần nào lấy lố người.
- Trạng thái yêu cầu tính lại. Hệ thống báo `support_assigned` cho bên cần người, Tổng quản lý bên cho người và từng người được điều (xem [Thông báo](#thông-báo)).

### Xác nhận đã đến

`PATCH /support-assignments/:id` `{ "arrived": true | false }` (bắt buộc) → 200, điều động sau khi sửa. Chỉ bên nhận người (đơn vị cần người).

- `true`: ghi `arrived_at` là bây giờ, `arrival_source` là `manual`. Đã ghi đến rồi (bằng gì cũng vậy) thì giữ nguyên. Chưa tới `work_date` (theo ngày tại chi nhánh nhận) thì trả 409; ngày đã qua thì vẫn xác nhận được (quên bấm hôm trước).
- `false`: gỡ xác nhận tay. Lượt đến do lượt chấm ghi thì không gỡ được (409). Chưa đến thì không đổi gì.
- Trạng thái yêu cầu tính lại (`filled` ⇄ `completed`). Yêu cầu đã `expired` vẫn nhận xác nhận, trạng thái giữ `expired`.

Tác vụ theo dõi tự ghi đã đến khi người được điều chấm công ở máy của chi nhánh nhận trong ngày (xem [Tác vụ theo dõi chấm công](#tác-vụ-theo-dõi-chấm-công)).

### Rút người

`DELETE /support-assignments/:id` → 200, điều động vừa rút. Chỉ bên cho người. Người đã đến thì không rút được (409). Điều động bị xoá mềm, trạng thái yêu cầu tính lại, và hệ thống báo `support_withdrawn` cho bên cần người và người bị rút. Rút xong, người đó lại được điều đi nơi khác trong ngày.

### Lỗi

| HTTP | `message` | Khi nào |
|---|---|---|
| 400 | `employee_ids must list 1 to 20 employees, each once` | Danh sách rỗng, quá 20 người, hoặc có id lặp |
| 400 | `request_id does not exist` | Yêu cầu không có, hoặc ngoài phạm vi xem |
| 400 | `employee_ids: an employee does not exist` | Có id không phải nhân viên |
| 400 | `employee_ids must all be of the request's department at one other branch` | Có người khác phòng ban của yêu cầu, người thuộc nhiều chi nhánh, hoặc người của chính chi nhánh cần người |
| 400 | `an employee has left the company, is on leave, or is not hired yet that day` | Có người đã nghỉ việc, đang `on_leave`, hoặc chưa vào làm vào `work_date` |
| 400 | `an employee does not hold the position the request asks for` | Có người sai chức danh |
| 400 | `an employee is not at work today` | Có người `absent`, `not_arrived` hay `day_off` trên bảng của chi nhánh cho người ngày đó |
| 400 | `an employee holds a manager's position and cannot be lent` | Có người giữ chức danh quản lý |
| 403 | | Cho người của chi nhánh ngoài phạm vi ghi; xác nhận đến khi không phải bên nhận; rút người khi không phải bên cho |
| 404 | | Không có điều động đó, hoặc điều động ngoài phạm vi xem (`PATCH`, `DELETE`, xem một) |
| 409 | `the request no longer takes people` | Yêu cầu không còn `open`, `partially_filled`, hoặc đã quá `expires_at` (kể cả khi tác vụ nền tắt nên chưa ai đổi nó thành `expired`) |
| 409 | `more people than the request still needs` | Nhiều người hơn `headcount − assigned` |
| 409 | `an employee is already sent somewhere that day` | Có người đã được điều đi chỗ khác trong ngày |
| 409 | `lending them would leave your department below its minimum` | Số người cho vượt `can_lend` của đơn vị cho người |
| 409 | `an arrival seen on a punch cannot be taken back` | `arrived: false` khi lượt đến do lượt chấm ghi |
| 409 | `the person already arrived` | Rút người đã đến |
| 409 | `an arrival can be confirmed from the request's day on` | `arrived: true` trước ngày `work_date` |

## Thông báo

`/notifications`: hộp thông báo trong web của tài khoản đang đăng nhập. Chỉ hệ thống tạo thông báo, nên không có `POST /notifications`. Chưa gửi qua email, Zalo hay đẩy về trình duyệt: chuông trong web tự hỏi `unread-count` mỗi 30 giây.

```json
{
  "id": "…",
  "kind": "absent",
  "title": "2 người vắng · Chăm sóc da Q1",
  "body": "Quá 10:00 chưa chấm công: Nguyễn Văn A, Trần Thị B.",
  "subject": { "type": "branch_day", "id": "…", "date": "2026-12-18" },
  "read_at": null,
  "created_at": "2026-12-18T03:00:05Z"
}
```

`subject` cho biết bấm vào thông báo thì mở gì:

| `subject.type` | `subject.id` | FE mở |
|---|---|---|
| `branch_day` | Chi nhánh | Bảng "Hôm nay": `/attendance/today?branch_id=<id>&date=<date>` |
| `support_request` | Yêu cầu hỗ trợ | Yêu cầu đó; `date` là `work_date` của nó |

| `kind` | Khi nào | Ai nhận | `subject.type` |
|---|---|---|---|
| `not_arrived` | Tác vụ theo dõi: quá giờ bắt đầu cộng `late_grace_minutes` mà còn người chưa chấm. Mỗi chi nhánh một lần mỗi ngày | TP của các phòng ban có người chưa đến (chỉ người phòng mình) và QL của chi nhánh (cả chi nhánh, kèm tên phòng ban), trong số tài khoản có `attendance.read` | `branch_day` |
| `absent` | Như trên, khi quá giờ bắt đầu cộng `absent_after_minutes` | Như trên | `branch_day` |
| `support_requested` | Có yêu cầu hỗ trợ mới, tạo tay hay hệ thống tự tạo | TP cùng phòng ban ở các chi nhánh khác đang hoạt động; TP của đơn vị cần người và QL chi nhánh đó. Chỉ tài khoản có `support_request.read` | `support_request` |
| `support_assigned` | Có người được cho đi | TP và QL bên cần người, QL bên cho người (tài khoản có `support_request.read`); và từng người được điều, với tiêu đề "Bạn được điều sang hỗ trợ …" | `support_request` |
| `support_withdrawn` | Bên cho người rút một người về | TP và QL bên cần người; người bị rút | `support_request` |
| `support_cancelled` | Yêu cầu bị huỷ, bằng tay hay hệ thống tự huỷ | TP cùng phòng ban ở các chi nhánh khác; TP và QL bên cần người; những người vừa bị rút | `support_request` |
| `support_expired` | Yêu cầu hết hạn khi chưa đủ người | TP và QL bên cần người; HR, AD (tài khoản phạm vi `all` không gắn chi nhánh, có `support_request.write`) | `support_request` |

- Người gây ra việc không nhận thông báo về việc của chính mình. Mỗi tài khoản nhận một bản. Tài khoản đang khoá hay đã xoá không nhận.
- Nhân viên chỉ nhận thông báo khi có tài khoản gắn với mình (`employee_id` trên `/users`).
- Thông báo trễ, vắng liệt kê tối đa 8 tên rồi "và N người khác". Giờ trong nội dung là giờ của chi nhánh.

| Thao tác | Chi tiết |
|---|---|
| `GET /notifications` | Mới nhất trước, phân trang. `?unread=true`: chỉ thông báo chưa đọc |
| `GET /notifications/unread-count` | `{ "unread": 3 }` |
| `GET /notifications/:id` | Thông báo của tài khoản khác, hoặc đã xoá, trả 404 |
| `PATCH /notifications/:id` | **`read`** (`true` hoặc `false`, bắt buộc). `true` ghi `read_at`, giữ lúc đọc lần đầu; `false` đưa `read_at` về `null`. Trả thông báo sau khi sửa |
| `POST /notifications/read-all` | Không có body. Đánh dấu đã đọc mọi thông báo chưa đọc của mình; trả `{ "updated": 5 }`: số thông báo vừa đổi |
| `DELETE /notifications/:id` | Xoá mềm (ghi `deleted_at`); trả thông báo vừa xoá |

Lỗi: 400 khi body sai (thiếu `read`, có trường lạ, `unread` không phải `true`/`false`), 404 khi không có thông báo đó trong hộp của mình.

## Tác vụ theo dõi chấm công

Một tác vụ nền chạy trong tiến trình API: báo trễ, báo vắng, tự xin người khi đơn vị thiếu, ghi người được điều đã đến, và cho yêu cầu quá hạn hết hạn.

**Bật tắt:** biến `ATTENDANCE_WATCH=true`; không đặt là tắt. Máy dev bật sẵn (`docker-compose.yml`). Production mặc định tắt (`docker-compose.prod.yml`) cho đến khi có lượt chấm thật; khi đó bật trong `.env` của server. Khi bật, tác vụ chạy một lượt mỗi 60 giây. Ở máy dev và server thử, `POST /simulator/watch` chạy ngay một lượt, kể cả khi tác vụ nền đang tắt ([attendance.md](attendance.md#máy-chấm-công-giả-lập)).

**Chi nhánh được theo dõi:** đang hoạt động và có ít nhất một máy chấm công chưa xoá, đang bật, kiểu `push` hoặc `pull` (lượt chấm về ngay). Chi nhánh chỉ có máy xuất file (`file_import`) hay `vendor_db` thì không theo dõi được. Máy giả lập là kiểu `push`.

Mỗi lượt, với từng chi nhánh được theo dõi, trên ngày hôm nay tại chi nhánh:

1. **Người được điều đã đến.** Người được điều tới chi nhánh hôm nay, chưa ghi đến, mà có lượt chấm ở máy của chi nhánh này trong ngày: ghi `arrived_at` là lượt chấm đầu tiên đó, `arrival_source` là `punch`. Trạng thái yêu cầu tính lại (đủ người và mọi người đã đến thì thành `completed`). Không gửi thông báo.
2. Các bước sau chỉ chạy vào ngày làm việc của chi nhánh (không phải thứ nghỉ, không phải ngày lễ) và trước giờ kết thúc làm việc: hết giờ thì không còn ai trễ, cũng không ai kịp đến hỗ trợ. Máy chủ chạy lần đầu trong ngày sau giờ làm thì ngày đó không có thông báo trễ, vắng hay yêu cầu tự tạo.
3. **Báo trễ.** Khi đã quá giờ bắt đầu cộng `late_grace_minutes`: gửi `not_arrived` về những người đang `not_arrived`. Gồm cả người chi nhánh khác được điều đến, không gồm người của chi nhánh đã được điều đi. Mỗi chi nhánh một lần mỗi ngày: lượt chạy đầu tiên qua mốc quyết định, lúc đó không ai trễ thì cả ngày không báo trễ nữa.
4. **Báo vắng.** Khi đã quá giờ bắt đầu cộng `absent_after_minutes`: gửi `absent` về những người đang `absent`, theo đúng cách trên.
5. **Tự xin người.** Từ mốc vắng, mỗi lượt tính lại [số người](#số-người-của-đơn-vị-trong-ngày) của từng phòng ban trên bảng (phòng ban không có mức tối thiểu cần 0 người, nên chỉ có thể bị huỷ yêu cầu `auto` cũ, ví dụ khi mức vừa bị xoá):
   - Số cần = `shortfall` trừ đi số người các yêu cầu khác của đơn vị hôm đó còn thiếu (`headcount − assigned` của các yêu cầu `open`, `partially_filled`, `filled`), tối đa 20.
   - Đơn vị chưa có yêu cầu `auto` nào còn chờ và số cần lớn hơn 0: tạo yêu cầu `auto` với `headcount` là số cần, `position` là `null` (người nào của phòng ban cũng được, trừ người giữ chức danh quản lý), `created_by` là `null`, rồi báo `support_requested` với nội dung như "Tự động: 2 người vắng, còn 1/3 người tối thiểu.". Mỗi đơn vị chỉ được tự tạo một yêu cầu mỗi ngày: yêu cầu đó bị huỷ hay xoá, bởi người hay bởi hệ thống, thì hôm đó không tạo lại.
   - Yêu cầu `auto` của hôm đó còn `open`, chưa ai được điều và chưa ai sửa tay: số cần về 0 (người vắng đã đến muộn) thì hệ thống tự huỷ nó, lý do "Hệ thống tự huỷ: đơn vị đã đủ người.", và báo `support_cancelled`; số cần khác `headcount` thì sửa `headcount` theo số cần, tăng hay giảm. Yêu cầu tạo tay, yêu cầu đã có người được điều và yêu cầu đã bị sửa tay thì hệ thống không đụng tới.
6. **Hết hạn.** Sau khi xem hết các chi nhánh: mọi yêu cầu còn `open` hay `partially_filled` đã tới `expires_at` thành `expired`, của mọi chi nhánh chứ không chỉ chi nhánh được theo dõi. Hệ thống báo `support_expired`. Người đã được điều vẫn đi. Tác vụ nền tắt thì yêu cầu không tự đổi thành `expired`, nhưng quá `expires_at` thì vẫn không nhận thêm người. Yêu cầu của chi nhánh hay phòng ban đã xoá thì bỏ qua; một yêu cầu lỗi thì ghi log và bỏ qua, không chặn các yêu cầu khác.

`expires_at` của mọi yêu cầu, tạo tay hay tự tạo: đợi `support_wait_minutes` của chi nhánh cần người (mặc định 120, sửa ở `PATCH /branches/:id`), tính từ lúc tạo, hoặc từ giờ bắt đầu làm của ngày `work_date` nếu lúc tạo chưa tới giờ đó (xin trước cho một ngày sau thì chờ tới ngày đó mới tính); không quá giờ kết thúc làm việc của ngày `work_date`.

**Nhật ký:** việc hệ thống tự làm ghi `audit_logs` với `via = "system"`, `actor` là `null`: trên `support_requests` là tạo yêu cầu `auto` (`create`), sửa số người (`update`), tự huỷ (`cancel`), hết hạn (`expire`); trên `support_assignments` là ghi đã đến theo lượt chấm (`update`). Xem bằng `GET /audit-logs?via=system`. Trạng thái yêu cầu đổi theo người (cho người, rút người, người đến) được ghi `update` trên `support_requests` dưới tên người làm việc đó; người bị rút khi yêu cầu bị huỷ được ghi `delete` trên `support_assignments`.

**Chạy nhiều bản API:** mỗi phần việc của một chi nhánh trong ngày (báo trễ, báo vắng, tự tạo yêu cầu cho từng phòng ban) được đánh dấu trong bảng `watch_marks` trước khi làm, nên dù nhiều bản API cùng chạy, mỗi việc chỉ làm một lần. Một chi nhánh lỗi thì chỉ ghi log, các chi nhánh khác vẫn chạy.
