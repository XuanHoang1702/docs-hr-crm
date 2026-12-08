# HRM – Thiết kế Domain-Driven Design

Phạm vi: **Quản lý chi nhánh** và **Chấm công**. Database: PostgreSQL (`hr_crm_be/src/db/migrations/0001_init.sql`).

---

## 1. Ngôn ngữ chung (Ubiquitous Language)

Dùng thống nhất trong tài liệu, code, và khi trao đổi với HR.

| Tiếng Việt | Trong code | Ý nghĩa |
|---|---|---|
| Chi nhánh | `Branch` | Nơi làm việc, có múi giờ và giờ làm việc riêng |
| Phòng ban | `Department` | Đơn vị của toàn công ty, độc lập với chi nhánh |
| Nhân viên | `Employee` | Người được chấm công. Luôn thuộc đúng một phòng ban và giữ nguyên phòng ban đó khi chuyển chi nhánh |
| Điều chuyển | `TransferTo` | Chuyển hẳn sang chi nhánh khác: đổi chi nhánh của nhân viên, có hiệu lực ngay; lịch sử ghi trong nhật ký. Sang chi nhánh khác làm tạm một ngày không phải là điều chuyển |
| Máy chấm công | `Device` | Thiết bị tại chi nhánh |
| Mã trên máy | `DeviceUserID` | Mã nhân viên được khai báo trong máy |
| Lượt chấm | `Punch` | Một lần chấm thô trên máy, không bao giờ sửa |
| Giờ làm việc | `WorkingHours` | Giờ vào, giờ ra chuẩn của chi nhánh: một khung giờ cho mọi ngày làm việc trong tuần, chỉ khác nhau giữa các chi nhánh. Kèm danh sách các thứ làm việc; thứ không có trong danh sách là ngày nghỉ. Công ty làm giờ cố định nên không có ca và không xếp lịch |
| Ngày lễ | `Holiday` | Ngày nghỉ lễ theo luật Việt Nam: chung cho mọi chi nhánh, luôn hưởng nguyên lương. HR nhập mỗi năm vì Tết, Giỗ Tổ theo âm lịch và ngày nghỉ bù do Chính phủ công bố |
| Điều chỉnh | `Adjustment` | Kết quả từ một đơn đã duyệt, áp vào việc tính công |
| Ngày công | `AttendanceDay` | Kết quả tính công 1 nhân viên × 1 ngày: lượt chấm đầu là giờ vào, lượt cuối là giờ ra |
| Kỳ công | `Period` | Chu kỳ tổng hợp và chốt công |
| Bảng công | `Timesheet` | Tổng hợp ngày công của 1 nhân viên trong 1 kỳ |
| Đơn | `Request` | Quên chấm, giải trình trễ, tăng ca. Nghỉ phép chưa đưa lên hệ thống, sẽ làm sau |

---

## 2. Bounded Context & Context Map

```
┌──────────────────────┐         ┌───────────────────────────┐
│   ORGANIZATION       │         │        REQUEST            │
│  Branch, Department, │         │  Request, ApprovalFlow,   │
│  Employee, Device    │         │                           │
└─────────┬────────────┘         └─────────────┬─────────────┘
          │ Upstream                           │ Upstream
          │ (Open Host: chi nhánh, giờ làm,    │ (Domain Event: RequestApproved)
          │  nhân viên, ánh xạ mã máy)         │
          ▼                                    ▼
┌──────────────────────────────────────────────────────────────┐
│                       ATTENDANCE (Core Domain)               │
│  Punch, AttendanceDay, Period, Timesheet                     │
│  Domain service: Calculate (tính ngày công)                   │
│                                                              │
│  Anti-Corruption Layer: Request → Adjustment                 │
│  (Attendance không biết cấu trúc "Request", chỉ biết          │
│   "Adjustment" của riêng nó)                                  │
└──────────────────────────────────────────────────────────────┘
```

- **Attendance là Core Domain**: phần tạo ra giá trị, phức tạp nhất, đáng đầu tư nhất.
- **Organization, Request là Supporting Domain**.
- Code chia theo tầng (`routes → handler → service → repository → db`), mỗi ngữ cảnh là một nhóm file cùng tên ở các tầng. Service của Attendance **không gọi thẳng** service của Request: việc chuyển đổi (ACL) nằm ở một service riêng, `src/service/integration.rs`.

---

## 3. Aggregate & bất biến (invariant)

### Organization

| Aggregate | Bất biến |
|---|---|
| `Branch` (gồm `WorkingHours`) | Mã không rỗng; múi giờ hợp lệ. Có đúng một khung giờ làm việc: giờ ra sau giờ vào, có ít nhất một thứ làm việc; phút nghỉ trưa và các phút cho phép trễ/sớm ≥ 0 và nằm gọn trong ngày làm. Không đóng chi nhánh còn nhân viên đang làm, máy đang bật hoặc tài khoản đang hoạt động |
| `Department` | Mã không rỗng, duy nhất toàn công ty. Không thuộc chi nhánh nào. Không đóng phòng ban còn nhân viên đang làm |
| `Employee` | Luôn thuộc đúng một phòng ban và đúng **một** chi nhánh; phòng ban không đổi theo chi nhánh. Thỉnh thoảng làm một ngày ở chi nhánh khác thì chi nhánh của nhân viên không đổi: lượt chấm bên đó vẫn được nhận và bảng công vẫn tính về chi nhánh của nhân viên. Không xoá nhân viên, chỉ cho nghỉ việc: ngày nghỉ không ở tương lai và không trước ngày vào làm. Nhân viên đã nghỉ việc không được điều chuyển; nhận lại thì ngày nghỉ được xoá. Không đưa nhân viên vào chi nhánh hay phòng ban đã đóng |
| `Device` (gồm các `UserMapping`) | Một mã trên máy tại một thời điểm chỉ ứng với **một** nhân viên. Máy chỉ gắn với chi nhánh đang hoạt động |
| `User` (tài khoản đăng nhập) | Một vai trò mỗi tài khoản; vai trò là dữ liệu do admin quản lý (xem [role-permission.md](role-permission.md)). Vai trò phạm vi chi nhánh bắt buộc tài khoản gắn với một chi nhánh, phạm vi chính mình bắt buộc gắn với một nhân viên. Không ai tự đổi vai trò hay tự khoá chính mình, không ai đụng tới tài khoản có vai trò nhiều quyền hơn mình, và luôn còn một admin đang hoạt động. Không xoá tài khoản, chỉ khoá; khoá hoặc đổi mật khẩu thì mọi phiên đăng nhập của tài khoản kết thúc ngay |

**Chung cho mọi aggregate:** hệ thống chỉ xoá mềm. Xoá là ghi thời điểm xoá (`deleted_at`); không dòng nào bị xoá khỏi database, và dòng đã xoá không còn hiện ra cho người dùng. Trạng thái `inactive`, `locked` chỉ là tạm ngừng, không phải xoá.

**Chung cho mọi aggregate:** mỗi lần tạo, sửa, xoá ghi một dòng nhật ký (ai, lúc nào, trước và sau) trong cùng transaction với thay đổi đó. Không có nhật ký thì không có thay đổi.

### Attendance

| Aggregate / Entity | Bất biến |
|---|---|
| `Punch` | Có máy, có mã, có thời điểm; không ở tương lai quá 10 phút (chống máy lệch giờ). **Sau khi lưu: chỉ thêm, không sửa** |
| `Period` | Hai kỳ không chồng ngày. Chỉ kỳ đang mở mới sửa hoặc xoá được. Kỳ đã chốt: không được ghi/sửa ngày công. Mở lại kỳ bắt buộc có lý do |
| `AttendanceDay` | Luôn là **kết quả tính toán** từ (Giờ làm việc của chi nhánh, Lượt chấm, Điều chỉnh, Ngày lễ). Không sửa tay; muốn thay đổi thì tạo đơn → duyệt → tính lại. Luôn thuộc chi nhánh của nhân viên; nơi chấm vào và nơi chấm ra có thể là hai chi nhánh khác nhau (sáng Quận 7, chiều Quận 1): giờ vào so với giờ bắt đầu của nơi chấm vào, giờ ra so với giờ kết thúc của nơi chấm ra, thời gian di chuyển ở giữa tính là giờ làm |

### Request

| Aggregate | Bất biến |
|---|---|
| `Request` | Chỉ đơn `pending` mới được duyệt/từ chối. Người duyệt phải đúng vai trò của bước hiện tại. **Không tự duyệt đơn của mình**. Từ chối phải có lý do. Chỉ người tạo được hủy, và chỉ khi chưa duyệt xong |
| `ApprovalFlow` (các bước duyệt của một loại đơn) | Các bước luôn liền nhau từ 1: thêm thì thêm vào cuối, xoá thì chỉ xoá bước cuối. Người duyệt của mỗi bước là một vai trò có quyền duyệt đơn và thấy được đơn của người khác |

---

## 4. Domain Events

| Event | Phát ra bởi | Ai xử lý | Kết quả |
|---|---|---|---|
| `EmployeeTransferred` | Employee | (sau này) thông báo, cập nhật quyền | — |
| `RequestSubmitted` | Request | Thông báo người duyệt | — |
| `RequestApproved` | Request | Integration → Attendance | Tính lại các ngày công liên quan |
| `RequestRejected` | Request | Thông báo người tạo | — |
| `PeriodClosedEvent` | Period | (sau này) module Lương | Bảng công thành đầu vào tính lương |
| `PeriodReopenedEvent` | Period | Audit log | Ghi lại lý do mở lại |

---

## 5. Luồng chính trong code

**Import lượt chấm** (`src/service/punch_import.rs`)
```
File tải lên được lưu lại nguyên vẹn (lượt chấm ghi tên file nguồn)
→ Rows từ máy/file → NewPunch (validate) → DeviceDirectory.Resolve (máy→chi nhánh, mã→nhân viên)
→ PunchRepository.Append (ON CONFLICT DO NOTHING = chống trùng)
→ gom các (nhân viên, ngày) bị ảnh hưởng → Recalculator.Recalculate
```

**Tính lại ngày công** (`src/service/attendance_recalculate.rs`)
```
Period.EnsureEditable → lấy Giờ làm việc của chi nhánh → lấy Lượt chấm trong ngày
→ lấy Adjustment (qua ACL) → kiểm tra Ngày lễ → domain.Calculate (thuần, không I/O)
→ AttendanceDayRepository.ReplaceForDate
```

**Duyệt đơn** (`src/service/request_approval.rs`)
```
Request.Approve (kiểm tra vai trò, bước, không tự duyệt) 
→ lưu → publish RequestApproved → Integration gọi Recalculator cho từng ngày
```

**Đăng nhập** (`src/service/auth.rs`; token ở `pkg/token.rs`, phiên ở `src/repository/session.rs`)
```
Login: kiểm tra số lần sai → so mật khẩu (bcrypt) → tạo phiên trong Redis (phiên bản 1) → cấp cặp token
Mỗi request: middleware kiểm tra chữ ký và hạn của access token → phiên bản trong token phải bằng phiên bản của phiên trong Redis
→ đọc lại tài khoản cùng vai trò từ database (bị khoá thì 401, lấy quyền và phạm vi hiện tại) → kiểm tra quyền của endpoint (thiếu thì 403) → service áp phạm vi dữ liệu
Refresh: đổi refresh token, tăng phiên bản (token cũ chết ngay); refresh token cũ bị gửi lại → xoá phiên
Logout: xoá phiên
Đặt lại mật khẩu hoặc khoá tài khoản: xoá mọi phiên của tài khoản đó
```

**Quản lý dữ liệu** (mỗi tài nguyên một file cùng tên ở từng tầng, ví dụ `src/service/employee.rs`)
```
Xem danh sách: validate bộ lọc và trang (pkg/validation.rs) → một câu SQL có lọc, tìm gần đúng, phân trang
Tạo: validate → ghi → ghi nhật ký (cùng transaction)
Sửa / xoá: khoá bản ghi → đọc bản hiện tại → ghép trường được gửi lên bản hiện tại và kiểm tra bất biến (hàm thuần, không I/O)
→ ghi → ghi nhật ký trước/sau (cùng transaction)
```

**Phân quyền:** mỗi tài khoản có một vai trò do admin tự quản lý; vai trò mang tập quyền (`<tài nguyên>.read` / `.write`…) và phạm vi dữ liệu (chính mình, chi nhánh, mọi chi nhánh). Mỗi endpoint kiểm tra quyền; phạm vi đã áp cho nhân viên, sẽ áp cho lượt chấm, ngày công, bảng công, đơn khi các phần đó được làm. Thiết kế đầy đủ: [role-permission.md](role-permission.md).

**Tìm kiếm:** ô tìm kiếm không phân biệt hoa thường, không cần gõ dấu, gõ một phần hoặc gõ sai vài ký tự vẫn ra; kết quả giống nhất xếp trước. Làm bằng `pg_trgm` và `unaccent` của Postgres, không dùng dịch vụ tìm kiếm riêng.

---

## 7. Mở rộng sau này

- **Cắm máy chấm công thật**: viết adapter gọi `Importer.Import` (push: HTTP handler nhận dữ liệu; pull: job định kỳ). Domain và tầng tính công không đổi.
- **Module Lương**: context mới, lắng nghe `PeriodClosed`, đọc `Timesheet`.
- **Thay đổi giờ làm hoặc quy định trễ/sớm**: sửa dữ liệu bảng `branches` (giờ làm việc và các phút cho phép), không sửa code.
