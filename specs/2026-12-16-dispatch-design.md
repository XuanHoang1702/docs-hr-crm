# Đặc tả module Điều phối nhân viên (RC\_CRM)

Dec 16, 2026 · @Dev Aura

## Mục tiêu và phạm vi

Module Điều phối giúp các chi nhánh Aura Clinic luôn đủ người theo từng chuyên môn mỗi ngày, thay cho việc xếp lịch và gọi người hỗ trợ bằng Excel. Module xây trong RC\_CRM (`rc_crm_be` + `cr_crm_fe`), dùng lại nhân viên, chi nhánh, máy chấm công, luồng duyệt, RBAC và nhật ký đã có.

**Bối cảnh đã chốt**

- Hệ thống nội bộ cho Aura Clinic, nhiều chi nhánh. Hiện quản lý bằng Excel; việc khó nhất là xếp lịch và phân công người.
- Giờ làm cố định theo chi nhánh, không có ca. "Lịch" là ai đi làm, ai nghỉ vào ngày nào trong tuần.
- Mỗi chi nhánh có các team theo chuyên môn (Bác sĩ, Kỹ thuật viên, Lễ tân...), mỗi team có một Team Lead. Mỗi chi nhánh có một Quản lý đứng trên các Team Lead.
- Web app dùng tốt trên điện thoại; thông báo gửi qua Zalo.

**Trong phạm vi**

1. Team, Team Lead và mức nhân sự tối thiểu theo team.
2. Lịch tuần: đăng ký ngày nghỉ, gợi ý lịch, cảnh báo thiếu người.
3. Yêu cầu hỗ trợ người giữa các chi nhánh, gợi ý người, xác nhận đến bằng máy chấm công.
4. Đơn xin đi trễ, về sớm.
5. Thông báo Zalo và tự động cảnh báo đi trễ.

**Ngoài phạm vi lần này:** lương, hợp đồng, nghỉ phép có quỹ phép, ca làm, ứng dụng di động riêng.

**Thất bại dù chạy được:** Team Lead vẫn phải mở Excel để xếp lịch; nhân viên bị điều sang chi nhánh khác mà không được báo; chi nhánh cho người đi rồi tự rơi xuống dưới mức tối thiểu.

## Vai trò và phân quyền

Module dùng nguyên RBAC đang có: vai trò là dữ liệu do admin quản lý qua `/roles`, mỗi vai trò gồm tập quyền `<tài nguyên>.<hành động>` và phạm vi dữ liệu. Vai trò hệ thống `admin` luôn có mọi quyền, kể cả quyền mới thêm, nên đây chính là tài khoản cấp cao nhất mặc định. Mọi endpoint mới kiểm tra token, quyền, phạm vi và rate limit như các endpoint hiện có.

**Phần thêm vào RBAC**

- Phạm vi mới `team`: thấy nhân viên thuộc các team mà tài khoản làm Team Lead. Thêm vào cạnh `own`, `branch`, `all`.
- Vai trò mặc định mới `team_lead` (phạm vi `team`), tạo bằng migration, admin sửa được.
- Nhóm quyền mới `dispatch` trong danh mục quyền (`pkg/entities/permission.rs`), kèm nhãn tiếng Việt ở FE.

| Vai trò | Phạm vi | Quyền mặc định trong module Điều phối |
| --- | --- | --- |
| `admin` | `all` | Toàn quyền (vai trò hệ thống) |
| `hr` | `all` | Xem và ghi: team, mức tối thiểu, lịch tuần, yêu cầu hỗ trợ, cấu hình thông báo |
| `branch_manager` (Quản lý) | `branch` | Chỉ xem: team, lịch, yêu cầu hỗ trợ, cảnh báo của chi nhánh mình |
| `team_lead` | `team` | Xếp và chốt lịch team; tạo, nhận, điều người cho yêu cầu hỗ trợ; xác nhận người đến; duyệt đơn đi trễ, về sớm; đặt mức tối thiểu của team |
| `employee` | `own` | Xem lịch của mình, đăng ký ngày nghỉ, tạo đơn đi trễ, về sớm |

**Danh mục quyền mới:** `team.read`, `team.write`, `staffing_rule.read`, `staffing_rule.write`, `schedule.read`, `schedule.write`, `schedule.publish`, `day_off_request.read`, `day_off_request.write`, `support_request.read`, `support_request.write`, `support_request.respond`, `support_request.confirm_arrival`, `notification.read`, `notification_setting.read`, `notification_setting.write`. Theo quy tắc hiện có, quyền nào cũng phải kèm `.read` của cùng tài nguyên.

## Chức năng chi tiết

### 1. Team và mức tối thiểu

- HR tạo team trong từng chi nhánh, gắn với một chuyên môn (chức danh có sẵn ở `positions`, ví dụ Bác sĩ, KTV, Lễ tân) và một Team Lead (một tài khoản có vai trò `team_lead`).
- Một nhân viên thuộc đúng một team tại một thời điểm; team phải cùng chi nhánh với nhân viên.
- Mức tối thiểu: mỗi team có một con số tối thiểu cố định, áp cho mọi ngày làm việc, ví dụ team Kỹ thuật viên Q1 cần ít nhất 3 người mỗi ngày. Muốn đổi thì sửa con số đó ở mục Số người tối thiểu; không đặt riêng theo thứ hay theo ngày.

### 2. Lịch tuần

1. Nhân viên đăng ký ngày muốn nghỉ cho tuần tới, trước hạn chót cấu hình được (mặc định thứ Năm 18:00).
2. Hệ thống dựng bản nháp lịch tuần tới cho từng team: ưu tiên đáp ứng đăng ký, chia đều số ngày nghỉ, không để ngày nào thấp hơn mức tối thiểu. Đăng ký nào không đáp ứng được thì ghi rõ lý do.
3. Team Lead xem lịch dạng bảng người × ngày, sửa tay từng ô. Ngày thiếu người hiện đỏ kèm số người thiếu; ngày một người bị xếp làm ở hai nơi hiện cảnh báo trùng.
4. Team Lead chốt lịch. Nhân viên nhận lịch qua Zalo. Sửa lịch sau khi chốt vẫn được nhưng ghi nhật ký và báo lại người bị ảnh hưởng.

Hàm gợi ý lịch là hàm thuần (không gọi database) để test bằng dữ liệu viết tay, giống cách hàm tính công đang được thiết kế.

### 3. Yêu cầu hỗ trợ giữa chi nhánh

1. Team Lead chi nhánh thiếu người tạo yêu cầu: chuyên môn, ngày, số người, lý do. Hệ thống cũng gợi ý tạo yêu cầu khi lịch đã chốt mà một ngày bị thiếu người (ví dụ có người nghỉ đột xuất).
2. Hệ thống gửi yêu cầu đến Team Lead cùng chuyên môn ở các chi nhánh khác, kèm danh sách người gợi ý: đang đi làm ngày đó theo lịch, đúng chuyên môn, và rút người đó đi không làm chi nhánh của họ xuống dưới mức tối thiểu. Xếp ưu tiên theo số lần đã đi hỗ trợ gần đây (chia đều). Mỗi gợi ý hiện giờ làm của chi nhánh nhận cạnh giờ làm của chi nhánh gốc, vì người hỗ trợ làm theo giờ của chi nhánh nhận và cảnh báo trễ cũng so với giờ đó.
3. Team Lead chi nhánh nào xác nhận trước thì chọn người cụ thể và nhận yêu cầu. Yêu cầu cần nhiều người có thể được nhiều chi nhánh cùng đáp ứng cho đến khi đủ.
4. Nhân viên được điều, hai Team Lead và hai Quản lý nhận thông báo. Lịch của nhân viên ngày đó ghi "hỗ trợ tại chi nhánh B".
5. Khi nhân viên chấm công trên máy của chi nhánh B ngày đó, hệ thống tự đánh dấu "đã đến". Team Lead chi nhánh B cũng có thể xác nhận tay nếu máy lỗi.
6. Hết hạn chờ mà không chi nhánh nào nhận (mặc định 2 giờ, cấu hình được) thì báo Quản lý và HR.

Trạng thái yêu cầu: `open` → `partially_filled` → `filled` → `completed` (mọi người đã đến), hoặc `expired`, `cancelled`. Quản lý chỉ xem, không thao tác.

### 4. Đơn xin đi trễ, về sớm

- Hai loại đơn mới `late_arrival` và `early_leave` thêm vào hệ thống đơn từ và `approval_flows` đã có. Nội dung: ngày, giờ dự kiến đến hoặc về, lý do.
- Mặc định một bước duyệt là `team_lead` (đổi được qua `/approval-flows`).
- Đơn được duyệt thì không bắn cảnh báo trễ cho ngày đó, và được dùng khi tính công.

### 5. Thông báo và cảnh báo trễ tự động

- Mọi sự kiện ở trên tạo một bản ghi thông báo trong hệ thống (xem được trên web) và gửi Zalo nếu nhân viên đã liên kết Zalo.
- Cảnh báo trễ: một tác vụ nền chạy mỗi 5 phút trong giờ làm. Quá giờ vào của chi nhánh cộng số phút cho phép mà người có lịch làm hôm nay chưa chấm công và không có đơn đi trễ được duyệt, thì nhắn cho nhân viên và Team Lead. Mỗi người chỉ nhận một cảnh báo mỗi ngày.
- Cảnh báo trễ chỉ đúng khi lượt chấm về server gần như ngay lập tức (máy kiểu `push` hoặc `pull`). Nếu máy chỉ xuất file thì tính năng này tắt cho chi nhánh đó.

## Dữ liệu và API

Mọi bảng mới theo quy tắc trong `CLAUDE.md`: id nội bộ `bigint`, id công khai `uuid`, cột `deleted_at` để xoá mềm, ràng buộc chống trùng kèm `WHERE deleted_at IS NULL`, mỗi thao tác ghi một dòng `audit_logs`. Mỗi tài nguyên người dùng quản lý có đủ năm thao tác: danh sách có lọc và phân trang, xem một bản ghi, tạo, sửa từng trường (`PATCH`), xoá mềm (`DELETE`, trả 409 nếu đang được tham chiếu).

| Bảng | Nội dung | CRUD |
| --- | --- | --- |
| `teams` | Chi nhánh, chức danh (chuyên môn), Team Lead (`user_id`), tên, `status` | Đủ, `/teams` |
| `team_members` | Nhân viên thuộc team từ ngày nào đến ngày nào | Đủ, `/team-members` |
| `staffing_rules` | Team, số người tối thiểu (mỗi team một dòng) | Đủ, `/staffing-rules` |
| `day_off_requests` | Nhân viên, ngày muốn nghỉ, ghi chú, kết quả xếp | Đủ, `/day-off-requests` (nhân viên sửa, xoá được trước hạn chót) |
| `schedule_weeks` | Team, tuần bắt đầu, `draft` / `published`, người chốt | Đủ, `/schedule-weeks`; thêm `POST /schedule-weeks/:id/generate` (gợi ý), `/publish` |
| `schedule_entries` | Nhân viên, ngày, `work` / `off` / `support` (kèm chi nhánh hỗ trợ) | Đủ, `/schedule-entries` |
| `support_requests` | Chi nhánh và team cần, chức danh, ngày, số người, lý do, trạng thái, hạn chờ | Đủ, `/support-requests`; thêm `GET /:id/suggestions`, `POST /:id/cancel` |
| `support_assignments` | Yêu cầu, nhân viên được điều, chi nhánh cho người, người xác nhận, `arrived_at` (từ lượt chấm hoặc xác nhận tay) | Đủ, `/support-assignments`; thêm `POST /:id/confirm-arrival` |
| `notifications` | Người nhận, loại, nội dung, liên kết, đã đọc, trạng thái gửi Zalo | Xem, đánh dấu đã đọc, xoá mềm; không tạo tay |
| `notification_settings` | Hạn đăng ký nghỉ, hạn chờ hỗ trợ, bật tắt cảnh báo trễ theo chi nhánh, mẫu tin Zalo | Đủ, `/notification-settings` |
| `zalo_links` | Nhân viên và Zalo user id đã liên kết | Đủ, `/zalo-links` |

Ngoại lệ giống phần chấm công hiện có: `notifications` là kết quả do hệ thống sinh ra, không tạo hay sửa nội dung bằng tay.

Thêm vào code dùng chung:

- Phạm vi `team` trong hàm tính phạm vi hiệu lực và `AuthUser.scope`.
- Hai loại đơn `late_arrival`, `early_leave` trong `requests` (payload `{ "work_date", "expected_at" }`).
- Kênh gửi thông báo là một trait `Notifier` với hai cài đặt `InAppNotifier` và `ZaloNotifier`, để thay kênh không đụng nghiệp vụ.
- Nguồn lượt chấm cho cảnh báo trễ và xác nhận đến đọc từ `raw_punches`, không phụ thuộc loại máy; loại máy chỉ quyết định lượt chấm về nhanh hay chậm.
- Tác vụ nền (cảnh báo trễ, hết hạn chờ hỗ trợ, nhắc hạn đăng ký nghỉ) chạy bằng scheduler của Loco.

Mỗi endpoint mới được ghi vào `docs/api/` (một file mới `dispatch.md`), bảng endpoint trong `api-contract.md`, và `assistant_prompt.md`.

## Câu hỏi còn mở và quyết định mặc định

**Câu hỏi còn mở**

- [ ] Loại máy chấm công ở từng chi nhánh và cách lấy dữ liệu (bên vận hành đang kiểm tra). Quyết định cảnh báo trễ chạy được ở chi nhánh nào.
- [ ] Aura đã có Zalo Official Account chưa. Gửi tin tự động cần OA, mẫu tin được Zalo duyệt và có phí theo tin.
- [ ] Hạn chót cho bản đầu tiên.
- [ ] Số nhân viên và số chi nhánh hiện tại (để ước lượng tải và kiểm tra thuật toán gợi ý lịch).

**Quyết định mặc định do Claude đề xuất, sửa được**

| Quyết định | Mặc định |
| --- | --- |
| Người duyệt đơn đi trễ, về sớm | Team Lead, một bước |
| Ngưỡng cảnh báo trễ | Giờ vào của chi nhánh + `late_grace_minutes`, kiểm tra mỗi 5 phút, tối đa một cảnh báo/người/ngày |
| Người nhận cảnh báo trễ | Nhân viên và Team Lead |
| Hạn chờ yêu cầu hỗ trợ | 2 giờ, hết hạn báo Quản lý và HR |
| Hạn đăng ký ngày nghỉ | Thứ Năm 18:00 cho tuần sau |
| Ai được nhận yêu cầu hỗ trợ | Team Lead cùng chuyên môn ở chi nhánh khác |
| Ưu tiên khi gợi ý người hỗ trợ | Ít lần đi hỗ trợ nhất trong 30 ngày gần đây |
| Sửa lịch sau khi chốt | Được, ghi nhật ký và báo người bị ảnh hưởng |

Tất cả các con số trên nằm trong `notification_settings` hoặc dữ liệu cấu hình, không viết cứng trong code.
