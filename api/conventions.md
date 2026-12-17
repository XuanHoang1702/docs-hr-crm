# Quy ước chung cho mọi endpoint

[← Tổng quan API](api-contract.md)

## Địa chỉ và định danh

- Mọi endpoint nghiệp vụ nằm dưới `/api/v1`. `GET /health` nằm ngoài.
- **Đã có:** trường `id` trong JSON là giá trị cột `uuid`. Cột `id` kiểu bigint không bao giờ xuất hiện trong request, response hay đường dẫn.
- **Đã có:** trường tham chiếu như `branch_id`, `employee_id` cũng mang uuid của bản ghi được trỏ tới. Câu SQL đổi uuid sang id nội bộ.
- **Đã có:** bản ghi được trỏ tới đi kèm dạng rút gọn `{ "id", "code", "name" }` để FE không phải gọi thêm.

## Khuôn response (Đã có)

Thành công:

```json
{ "success": true, "status": 201, "data": { "id": "ae338847-53d9-4334-b69d-605cfc47e27e", "code": "NV900" } }
```

Lỗi:

```json
{ "success": false, "status": 409, "code": "COMMON_CONFLICT", "message": "already exists" }
```

FE rẽ nhánh theo `code`, không theo `message`. Danh sách trả mảng trong `data` và thêm `"pagination": { "page", "page_size", "total" }` (xem [CRUD, phân trang và tìm kiếm dùng chung](conventions.md#crud-phân-trang-và-tìm-kiếm-dùng-chung-đã-có)).

## Mã lỗi

| HTTP | `code` | Khi nào | Trạng thái |
|---|---|---|---|
| 400 | `COMMON_BAD_REQUEST` | JSON hỏng, thiếu trường, có trường lạ, giá trị sai, `:id` không phải uuid, bản ghi được tham chiếu không tồn tại, `PATCH` không có trường nào | Đã có |
| 401 | `COMMON_UNAUTHORIZED` | Chưa đăng nhập; sai email hoặc mật khẩu; token hết hạn, đã bị thay bằng token mới, phiên đã đăng xuất, hoặc tài khoản bị khoá | Đã có |
| 403 | `COMMON_FORBIDDEN` | Vai trò của tài khoản không được làm việc này | Đã có. Phần "dữ liệu ngoài chi nhánh được phép" còn là đề xuất |
| 404 | `COMMON_NOT_FOUND` | Không có bản ghi với uuid đó; đường dẫn không tồn tại | Đã có |
| 405 | `COMMON_METHOD_NOT_ALLOWED` | Đường dẫn có nhưng không nhận method này | Đã có |
| 409 | `COMMON_CONFLICT` | Trùng mã (UNIQUE); xoá bản ghi đang được dùng; khoảng ngày chồng lên bản ghi khác; trạng thái hiện tại không cho phép. `message` nói rõ trường hợp nào | Đã có |
| 409 | `EMPLOYEE_TERMINATED` | Đổi chi nhánh, hoặc cho nghỉ lần nữa, một nhân viên đã nghỉ việc | Đã có |
| 429 | `COMMON_TOO_MANY_REQUESTS` | Một địa chỉ IP gọi quá số request cho phép, hoặc một email đăng nhập sai quá số lần cho phép; chờ hết khoảng thời gian rồi thử lại | Đã có |
| 503 | `COMMON_SERVICE_UNAVAILABLE` | Dịch vụ bên ngoài mà request cần (AI của trợ lý) chưa được cấu hình hoặc không trả lời; thử lại sau | Đã có |
| 500 | `COMMON_INTERNAL_SERVER_ERROR` | Lỗi server; chi tiết chỉ ghi vào log | Đã có |

Mã lỗi nghiệp vụ (Đề xuất). Mỗi mã ứng với một bất biến ở [Quy tắc hành vi](behavior-rules.md).

| HTTP | `code` | Bất biến bị vi phạm |
|---|---|---|
| 400 | `PUNCH_IN_FUTURE` | Lượt chấm ở tương lai quá 10 phút |
| 409 | `PERIOD_CLOSED` | Ghi ngày công vào kỳ đã chốt |
| 400 | `REOPEN_REASON_REQUIRED` | Mở lại kỳ mà không có lý do |
| 409 | `REQUEST_NOT_PENDING` | Duyệt hoặc từ chối đơn không ở trạng thái `pending` |
| 403 | `REQUEST_WRONG_APPROVER` | Người duyệt không đúng vai trò của bước hiện tại |
| 403 | `REQUEST_SELF_APPROVAL` | Tự duyệt đơn của mình |
| 400 | `REJECT_REASON_REQUIRED` | Từ chối mà không có lý do |

## Kiểu dữ liệu trên đường truyền

| Kiểu trong database | JSON | Ví dụ |
|---|---|---|
| `uuid` | chuỗi | `"96e83fff-9135-4702-bc23-2c4e11b0a3d7"` |
| `timestamptz` | chuỗi RFC 3339, giờ UTC | `"2026-12-07T06:50:31.519896Z"` |
| `date` | chuỗi `YYYY-MM-DD` | `"2026-12-07"` |
| `time` | chuỗi `HH:MM:SS`; khi gửi lên `HH:MM` cũng được nhận | `"08:00:00"` |
| `numeric` (số công) | số | `0.5` (Đề xuất, xem quyết định 5) |
| `jsonb` | object | `{ "work_date": "2026-12-05" }` |
| cột trạng thái | chuỗi, đúng giá trị trong `CHECK` | `"active"` |

Server luôn trả giờ UTC. FE đổi sang múi giờ của chi nhánh (`branches.timezone`) khi hiển thị. `work_date` là ngày theo múi giờ chi nhánh, không phải ngày UTC.

## Quy tắc ghi dữ liệu (Đã có)

- **Xoá.** Hệ thống chỉ xoá mềm: không dòng nào bị xoá khỏi database. `DELETE` ghi thời điểm xoá vào cột `deleted_at`, và trả `409` nếu bản ghi đang được dùng: chi nhánh còn nhân viên đang làm, còn máy, tài khoản hoặc nhóm chưa xoá; phòng ban còn nhân viên đang làm hoặc còn nhóm chưa xoá; nhóm còn nhân viên chưa nghỉ việc hoặc còn trưởng nhóm; máy còn ánh xạ mã; chức danh còn nhân viên giữ. Cột `status` (`inactive` của `branches`, `departments`, `teams`, `devices`; `locked` của `users`) chỉ là tạm ngừng: bản ghi vẫn hiện, đổi qua lại bằng `PATCH`. Nhân viên không có `DELETE`: cho nghỉ việc bằng `POST /employees/:id/terminate`. Dòng đã xoá không còn hiện qua API: không có trong danh sách, và xem, sửa hay xoá lại đều trả `404`. Nó cũng không còn chặn việc tạo mới, nên tạo lại được cùng mã, cùng ngày hay cùng khoảng ngày. Chưa có endpoint để xem hay khôi phục dòng đã xoá. `DELETE` trả về bản ghi vừa bị xoá.
- **Sửa bằng `PATCH`**, chỉ gửi các trường cần đổi. Trường không gửi giữ nguyên giá trị. Với trường được phép trống (`phone`, `email`, `position_id`, `hired_on`, `address`, `effective_to`…), gửi `null` là xoá giá trị. Gửi trường không có trong danh sách trả 400. Giá trị mới được kiểm tra cùng với các giá trị đang lưu (ví dụ chỉ đổi giờ ra thì vẫn so với giờ vào hiện tại).
- **Validate.** Mọi trường văn bản được cắt khoảng trắng, tối đa 255 ký tự, không chứa ký tự điều khiển. Ngày phải nằm trong các năm 1900 đến 2100. Bản ghi được tham chiếu (`branch_id`, `employee_id`…) phải tồn tại, nếu không trả 400.
- **`updated_at`**: database tự đặt bằng trigger trên `branches`, `employees`, `requests`.
- **Nhật ký**: mỗi thao tác ghi tạo một dòng `audit_logs` trong cùng transaction với thao tác đó: ai làm (`actor_id`), bảng nào, bản ghi nào, hành động (`create`, `update`, `delete`, `terminate`), dữ liệu trước và sau theo đúng hình dạng API trả ra (không có id nội bộ, không có mật khẩu). Lịch sử điều chuyển chi nhánh của nhân viên nằm ở đây.
- **Hai người sửa cùng một bản ghi cùng lúc**: lần ghi sau chờ lần ghi trước xong rồi mới đọc và ghi, nên hai lần sửa hai trường khác nhau không ghi đè lên nhau.

## CRUD, phân trang và tìm kiếm dùng chung (Đã có)

Mỗi tài nguyên có đúng một bộ endpoint, cùng một cách dùng:

| Thao tác | Endpoint | Kết quả |
|---|---|---|
| Danh sách | `GET /<tên>` | 200, mảng trong `data`, kèm `pagination` |
| Một bản ghi | `GET /<tên>/:id` | 200; không có trả 404 |
| Tạo | `POST /<tên>` | 201, bản ghi vừa tạo |
| Sửa | `PATCH /<tên>/:id` | 200, bản ghi sau khi sửa |
| Xoá | `DELETE /<tên>/:id` | 200, bản ghi vừa xoá hoặc vừa đổi trạng thái |

**Phân trang** giống nhau ở mọi danh sách: `?page=` (từ 1, mặc định 1) và `?page_size=` (mặc định 20, tối đa 100). Giá trị ngoài khoảng trả 400.

```json
{ "success": true, "status": 200, "data": [ { "id": "…", "code": "NV001" } ],
  "pagination": { "page": 1, "page_size": 20, "total": 3 } }
```

**Tìm kiếm gần đúng** bằng `?q=` có ở các danh sách: chi nhánh, phòng ban, chức danh (theo mã và tên), nhân viên (mã, họ tên, số điện thoại, email), máy chấm công (serial, tên), tài khoản (email, tên). Người dùng không cần gõ đúng hết:

| Gõ | Tìm ra |
|---|---|
| `hong anh` (không dấu, một phần tên) | Nguyễn Thị Hồng Ánh |
| `nguyen thi hogn anh` (gõ sai thứ tự chữ) | Nguyễn Thị Hồng Ánh |
| `090123` (một đoạn số điện thoại) | nhân viên có số đó |
| `nv002` (không phân biệt hoa thường) | NV002 |

Kết quả khớp nhất đứng đầu; không tìm thì xếp theo mã. Phía database: hàm `search_text` bỏ dấu và đổi về chữ thường, `search_match` so khớp theo trigram (`pg_trgm`), và hai bảng lớn dần là `employees`, `users` có cột `search_doc` cùng index GIN để tìm nhanh. Các bộ lọc khác (`status`, `branch_id`…) ghi ở từng endpoint; bỏ tham số nếu không lọc.

## Ba lớp contract

1. **Contract dữ liệu** là schema: bảng, cột, ràng buộc. Đã cố định bằng migration.
2. **Contract API** là những gì FE thấy: đường dẫn, dữ liệu gửi và nhận, mã lỗi. Các file [conventions.md](conventions.md), [organization.md](organization.md), [attendance.md](attendance.md), [requests.md](requests.md), [auth.md](auth.md).
3. **Contract hành vi** là các bất biến trong tài liệu DDD, ví dụ "không tự duyệt đơn của mình". Database chỉ giữ được một phần; phần còn lại tầng service phải giữ. Các file [behavior-rules.md](behavior-rules.md) và [schema-verification.md](schema-verification.md).
