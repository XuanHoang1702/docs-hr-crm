# Điều phối bước 2: số người tối thiểu, thông báo, yêu cầu hỗ trợ

18/12/2026 · sau máy chấm công giả lập và bảng "Hôm nay"

## Vì sao

Khi có người trễ hay vắng, Trưởng phòng và Tổng quản lý phải biết ngay. Nếu phòng ban ở chi nhánh đó còn ít người hơn mức tối thiểu, hệ thống tự xin người từ chi nhánh khác. Trưởng phòng cùng phòng ban ở chi nhánh khác xem yêu cầu và chọn người cho đi.

"Đơn vị" trong tài liệu này là **một phòng ban tại một chi nhánh**. Người phụ trách đơn vị là Trưởng phòng ở đó (vai trò phạm vi `department`, gắn phòng ban và chi nhánh). Tổng quản lý là vai trò phạm vi `branch` của chi nhánh đó.

## Luồng

1. **Trễ:** đến giờ vào cộng số phút cho phép trễ mà chưa chấm công thì báo trong web cho Trưởng phòng của đơn vị, kèm tên người. Tổng quản lý cũng nhận một thông báo, gộp mọi phòng ban của chi nhánh. Mỗi chi nhánh chỉ gửi một lần mỗi ngày.
2. **Vắng:** đến giờ vào cộng `absent_after_minutes` mà vẫn chưa chấm công thì báo "vắng" cho đúng những người nhận trên.
3. **Tự xin người:** từ lúc tính vắng, mỗi phút hệ thống tính lại số người của từng đơn vị có mức tối thiểu. Thiếu người thì tạo một yêu cầu hỗ trợ `auto`, ghi sẵn số người thiếu, rồi báo cho Trưởng phòng cùng phòng ban ở các chi nhánh khác, Trưởng phòng của đơn vị và Tổng quản lý. Mỗi đơn vị chỉ tự tạo một yêu cầu mỗi ngày. Trưởng phòng huỷ hay xoá yêu cầu đó thì hệ thống không tạo lại.
4. **Người vắng đến muộn:** yêu cầu tự tạo mà chưa ai nhận và chưa ai sửa tay thì tự giảm số người cần, hết thiếu thì tự huỷ.
5. **Nhận:** Trưởng phòng cùng phòng ban ở chi nhánh khác mở yêu cầu và xem danh sách người có thể cho đi:
   - người đang làm ngày đó: hôm nay thì chưa bị tính vắng hay chưa đến;
   - đúng chức danh, nếu yêu cầu có ghi chức danh;
   - chưa được điều đi chỗ khác trong ngày.

   Cho người đi mà đơn vị cho người rơi xuống dưới mức tối thiểu thì bị từ chối. Ai ít đi hỗ trợ nhất trong 30 ngày qua được xếp trước. Nhiều chi nhánh có thể cùng góp người cho đến khi đủ.
6. **Đến nơi:** người được điều chấm công ở máy của chi nhánh nhận trong ngày đó thì hệ thống tự ghi "đã đến". Trưởng phòng bên nhận cũng xác nhận tay được.
7. **Hết hạn:** quá `support_wait_minutes` của chi nhánh cần người (mặc định 120, sửa ở trang Chi nhánh; tính từ lúc tạo, hoặc từ giờ bắt đầu làm của ngày cần người nếu xin trước cho ngày sau; không quá giờ kết thúc làm việc của ngày đó) mà yêu cầu chưa đủ người thì nó thành `expired`. Hệ thống báo Trưởng phòng, Tổng quản lý và HR. Người đã được điều vẫn đi.

Trước khi có lịch tuần, "người phải đi làm" là mọi nhân viên đang làm của đơn vị vào ngày làm việc không phải ngày lễ. Vì vậy người nghỉ theo lịch Excel vẫn bị tính vắng. Bước lịch tuần sẽ sửa điều này.

**Chi nhánh nào được theo dõi:** đang hoạt động và có ít nhất một máy chấm công còn dùng, kiểu `push` hoặc `pull` (lượt chấm về ngay). Máy chỉ xuất file thì không theo dõi được. Máy giả lập là kiểu `push`.

**Bật tắt:** biến `ATTENDANCE_WATCH`, tắt khi không đặt.
- Máy dev bật sẵn.
- Production tắt cho đến khi có lượt chấm thật. Khi đó bật bằng `.env` của server.

Máy giả lập có thêm nút "Chạy kiểm tra ngay" để thử mà không phải chờ đến lượt chạy tiếp theo.

## Cách đã cân nhắc

| Cách | Được | Mất | Chọn |
|---|---|---|---|
| Tác vụ nền trong tiến trình API, chạy mỗi phút, có khoá Postgres | Không thêm service hay container; dễ thử ở máy dev | Chạy nhiều bản API thì phải khoá (đã có khoá) | ✓ |
| Scheduler riêng của Loco | Tách khỏi API | Thêm một container ở dev và prod | |
| Tính lúc có người mở trang | Không cần tác vụ nền | Không ai mở trang thì không ai được báo, đúng lúc cần báo nhất | |

| Mốc tự tạo yêu cầu | Chọn |
|---|---|
| Lúc trễ: nhanh nhưng nhiều yêu cầu phải huỷ | |
| Lúc vắng; lúc trễ chỉ báo; Trưởng phòng có nút "Xin hỗ trợ" để xin sớm | ✓ (đề xuất, người dùng cho làm tiếp) |

## Quyền

| Vai trò mặc định | Thêm |
|---|---|
| `hr` | `staffing_rule.read/write`, `support_request.read/write`, `support_assignment.read/write` |
| `department_head` (Trưởng phòng) | như `hr`, nhưng phạm vi chỉ là đơn vị mình |
| `branch_manager` (Tổng quản lý) | `staffing_rule.read`, `support_request.read`, `support_assignment.read` (chỉ xem) |
| `employee` | `support_assignment.read`: xem mình được điều đi đâu |

**Thông báo** là hộp thư riêng của từng tài khoản: chỉ cần đăng nhập, không cần quyền. Đây là ngoại lệ có chủ ý, giống `/auth/me` và trợ lý AI: tài khoản nào cũng phải đọc được thứ hệ thống gửi cho mình. Không ai đọc được thông báo của người khác. Đánh dấu đã đọc và xoá thông báo không ghi nhật ký, vì đó chỉ là trạng thái hộp thư của một người.

**Phạm vi:**
- Mức tối thiểu:
  - `all` thấy và sửa mọi đơn vị;
  - `branch` chỉ xem chi nhánh mình;
  - `department` xem và sửa đơn vị mình;
  - `own` bị chặn (403).
- Yêu cầu hỗ trợ:
  - `all` và `branch` thấy mọi yêu cầu: Tổng quản lý giám sát cả việc nhận và cho người;
  - `department` thấy mọi yêu cầu của phòng ban mình, ở mọi chi nhánh;
  - `own` bị chặn (403).
- Ai làm được gì:
  - tạo, sửa, huỷ, xoá yêu cầu: bên cần người;
  - cho người, rút người: bên cho người;
  - xác nhận đã đến: bên nhận người;
  - `all` làm được mọi việc trên.
- Điều động: nhân viên `own` chỉ thấy điều động của chính mình.

## API

Mọi đường dẫn bắt đầu bằng `/api/v1`. Mọi phản hồi dùng phong bì chuẩn. `Ref` là `{ id, code, name }`, `Account` là `{ id, name, email }`.

### Mức tối thiểu `/staffing-rules`

```json
{ "id": "uuid", "branch": Ref, "department": Ref, "min_staff": 3 }
```

- `GET /staffing-rules?branch_id&department_id&page&page_size`
- `GET /staffing-rules/:id`
- `POST /staffing-rules { "branch_id", "department_id", "min_staff" }` → 201. Trả lỗi khi:
  - `min_staff` ngoài khoảng 1–500: 400;
  - chi nhánh hay phòng ban không tồn tại hoặc ngừng hoạt động: 400;
  - đơn vị đã có mức tối thiểu: 409 `the department already has a minimum at this branch`;
  - đơn vị ngoài phạm vi của mình: 403.
- `PATCH /staffing-rules/:id { "min_staff" }`
- `DELETE /staffing-rules/:id`: xoá mềm. Đơn vị không có mức tối thiểu thì coi như 0 và không bao giờ tự xin người.

### Thông báo `/notifications` (chỉ cần đăng nhập, chỉ thông báo của mình)

```json
{
  "id": "uuid",
  "kind": "not_arrived | absent | support_requested | support_assigned | support_withdrawn | support_cancelled | support_expired",
  "title": "2 người vắng · Chăm sóc da Q1",
  "body": "Quá 10:00 chưa chấm công: Nguyễn Văn A, Trần Thị B.",
  "subject": { "type": "branch_day | support_request", "id": "uuid", "date": "2026-12-18" },
  "read_at": null,
  "created_at": "2026-12-18T03:00:05Z"
}
```

`subject.type = branch_day` thì `id` là chi nhánh: FE mở `/attendance/today?branch_id=<id>&date=<date>`. `subject.type = support_request` thì FE mở yêu cầu đó.

- `GET /notifications?unread=true&page&page_size`: mới nhất trước.
- `GET /notifications/unread-count` → `{ "unread": 3 }`.
- `GET /notifications/:id`
- `PATCH /notifications/:id { "read": true | false }`
- `POST /notifications/read-all` → `{ "updated": 5 }`
- `DELETE /notifications/:id`: xoá mềm. Không có `POST /notifications`, vì chỉ hệ thống tạo thông báo.

### Yêu cầu hỗ trợ `/support-requests`

```json
{
  "id": "uuid",
  "branch": Ref, "department": Ref, "position": Ref | null,
  "work_date": "2026-12-18",
  "headcount": 2, "assigned": 1, "arrived": 0,
  "reason": "..." | null,
  "status": "open | partially_filled | filled | completed | expired | cancelled",
  "origin": "manual | auto",
  "expires_at": "...", "created_at": "...",
  "created_by": Account | null,
  "cancel_reason": null,
  "assignments": [Assignment]
}
```

- `created_by` là `null` khi hệ thống tự tạo yêu cầu.
- Trạng thái:
  - `open`: chưa ai được điều.
  - `partially_filled`: đã điều một phần.
  - `filled`: đủ người.
  - `completed`: đủ người và mọi người đã đến.
  - `expired`: hết hạn chờ khi chưa đủ người.
  - `cancelled`: đã huỷ.

**Endpoint:**

- `GET /support-requests?status&branch_id&department_id&date_from&date_to&direction=incoming|outgoing&page&page_size`
  - `outgoing`: yêu cầu của đơn vị mình, hoặc của chi nhánh mình với Tổng quản lý.
  - `incoming`: yêu cầu từ chi nhánh khác mà mình có thể cho người.
  - Tài khoản `all` gửi `direction` thì nhận 400.
- `GET /support-requests/:id`
- `POST /support-requests { "branch_id"?, "department_id"?, "work_date", "headcount", "position_id"?, "reason"? }` → 201.
  - Trưởng phòng bỏ trống `branch_id` và `department_id` thì lấy đơn vị của mình. Tài khoản `all` phải ghi cả hai.
  - `work_date` phải là ngày làm việc của chi nhánh, từ hôm nay đến 14 ngày tới, và giờ làm của ngày đó chưa hết.
  - `headcount` từ 1 đến 20.
  - Chức danh, nếu có, phải tồn tại và thuộc phòng ban hoặc dùng chung.
- `PATCH /support-requests/:id { "headcount"?, "position_id"?, "reason"? }`
  - Chỉ sửa được khi trạng thái là `open` hoặc `partially_filled`. `headcount` không được nhỏ hơn số người đã điều (409).
  - Từ lúc sửa tay, hệ thống thôi tự chỉnh yêu cầu.
- `POST /support-requests/:id/cancel { "reason"? }`
  - Có người đã đến thì trả 409. Yêu cầu đã kết thúc (`completed`, `expired`, `cancelled`) cũng trả 409.
  - Người đã điều nhưng chưa đến được rút về, và được báo.
- `DELETE /support-requests/:id`: xoá mềm. Còn người được điều thì trả 409.
- `GET /support-requests/:id/suggestions?branch_id`: người có thể cho đi.
  - `branch_id` là chi nhánh cho người. Trưởng phòng thì luôn là chi nhánh mình; tài khoản `all` phải ghi.
  - Hỏi cho chính chi nhánh cần người thì trả 400.

  ```json
  {
    "branch": Ref, "min_staff": 3, "expected": 6, "available": 5, "can_lend": 2,
    "employees": [ { "employee": Ref, "position": Ref | null, "arrival": "on_time" | "pending" | ..., "recent_supports": 0 } ]
  }
  ```

### Điều động `/support-assignments`

```json
Assignment = {
  "id": "uuid", "request_id": "uuid",
  "employee": Ref, "from_branch": Ref, "to_branch": Ref, "department": Ref, "work_date": "2026-12-18",
  "assigned_by": Account | null, "assigned_at": "...",
  "arrived_at": null, "arrival_source": null | "punch" | "manual"
}
```

- `GET /support-assignments?request_id&employee_id&from_branch_id&date_from&date_to&page&page_size`
- `GET /support-assignments/:id`
- `POST /support-assignments { "request_id", "employee_ids": ["uuid", ...] }` → 201, trả lại cả yêu cầu hỗ trợ.
  - Mỗi lần chọn 1–20 người. Tất cả phải cùng đơn vị cho người (cùng phòng ban, khác chi nhánh với bên cần người).
  - Trả 409 khi:
    - quá số người còn thiếu;
    - người đã được điều đi chỗ khác trong ngày;
    - đơn vị cho người rơi xuống dưới mức tối thiểu;
    - yêu cầu đã kết thúc.
  - Trả 400 khi:
    - người đó không thuộc đơn vị mình;
    - người đó đã nghỉ việc, hoặc ngày đó chưa vào làm;
    - người đó sai chức danh;
    - hôm nay người đó đã bị tính vắng hoặc chưa đến.
- `PATCH /support-assignments/:id { "arrived": true | false }`
  - Bên nhận người xác nhận tay.
  - `arrived: false` chỉ gỡ được xác nhận tay. Đến bằng lượt chấm thì không gỡ được (409).
- `DELETE /support-assignments/:id`
  - Bên cho người rút người về; dòng điều động bị xoá mềm.
  - Người đã đến thì trả 409.

### Thay đổi ở API đã có

- Chi nhánh thêm `support_wait_minutes` (mặc định 120, từ 15 đến 1440), giống `absent_after_minutes`. Không có trong danh sách rút gọn.
- `GET /attendance/today` thêm `staffing: [Staffing]`, mỗi phòng ban trong phạm vi xem một dòng:

  ```json
  {
    "department": Ref, "min_staff": 3,
    "expected": 6, "absent": 2, "lent_out": 1, "borrowed": 1, "available": 4, "shortfall": 0,
    "request": { "id", "headcount", "assigned", "status" } | null
  }
  ```

  - `available` = `expected` − `lent_out` − `absent` + `borrowed`.
  - `shortfall` = max(0, `min_staff` − `available`).
  - `request` là yêu cầu hỗ trợ đang mở của đơn vị trong ngày, nếu có.

  Mỗi dòng nhân viên thêm `support: null | { "direction": "out" | "in", "branch": Ref }`. Người được điều đến (`in`) cũng có dòng trên bảng của chi nhánh nhận.
- `POST /simulator/punches` thêm `branch_id?`: chấm ở máy giả lập của chi nhánh khác, mặc định là chi nhánh của nhân viên.
- `POST /simulator/watch`: chạy kiểm tra ngay một lượt, chỉ có ở dev và staging. Trả về:

  ```json
  { "branches": 3, "notifications": 4, "requests_created": 1, "requests_adjusted": 0, "requests_cancelled": 0, "requests_expired": 0, "arrivals": 0 }
  ```

- Nhật ký có thêm `via = "system"` cho việc hệ thống tự làm. Người làm (`actor`) là `null`.

## Dữ liệu

- `branches.support_wait_minutes`.
- `staffing_rules`: chi nhánh, phòng ban, `min_staff`. Có `deleted_at`, mỗi đơn vị một dòng còn hiệu lực.
- `support_requests`: gồm các cột
  - chi nhánh, phòng ban, chức danh, ngày;
  - `headcount`, lý do, trạng thái, `origin`;
  - `expires_at`;
  - `created_by` (null = hệ thống), `edited_at` (đã sửa tay);
  - lý do huỷ, `deleted_at`.
- `support_assignments`: gồm các cột
  - yêu cầu, nhân viên, chi nhánh cho người, người điều;
  - `arrived_at`, `arrival_source`, `deleted_at`.

  Mỗi nhân viên chỉ có một điều động còn hiệu lực mỗi ngày.
- `notifications`: người nhận, `kind`, `title`, `body`, `subject`, `read_at`, `deleted_at`. Chỉ hệ thống ghi.
- `watch_marks`: chi nhánh, ngày, loại việc (`late`, `absent`, `support:<phòng ban>`). Bảng này ghi lại việc tác vụ nền đã làm để không làm hai lần. Đây là bảng nội bộ, người dùng không quản lý, nên không có `deleted_at` và không có API.

## Ngoài phạm vi

- Thông báo Zalo.
- Đơn xin đi trễ, về sớm.
- Lịch tuần, ô "Nghỉ đột xuất", nút "Báo nghỉ hôm nay" (bước 3).
- Gửi thông báo qua email hay đẩy về trình duyệt: chuông trong web tự hỏi server mỗi 30 giây.
