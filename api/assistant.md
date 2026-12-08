# Trợ lý AI

[← Tổng quan API](api-contract.md)

Người dùng mở khung chat trong hệ thống, nói việc cần làm bằng lời của mình ("thêm ngày lễ 01/01/2027", "chi nhánh Quận 7 có bao nhiêu nhân viên"), trợ lý AI (Claude của Anthropic) làm giúp. Dành cho người không có thời gian tìm hiểu từng màn hình.

## Cách hoạt động

```
Người dùng ──câu hỏi──▶ FE ──POST /assistant/messages──▶ BE ──▶ Claude
                        FE ◀── "hãy gọi GET /employees?q=lan" ──┘
                        FE ──GET /employees?q=lan (token của người dùng)──▶ BE
                        FE ──kết quả──▶ BE ──▶ Claude ──▶ câu trả lời
```

- **Backend chỉ là cầu nối** tới Claude và là nơi duy nhất giữ `CLAUDE_API_KEY`. Nó không tự gọi endpoint nào thay người dùng.
- **FE thực thi** từng lời gọi API mà trợ lý yêu cầu, bằng chính phiên đăng nhập của người dùng. Vì vậy trợ lý **không thể làm gì vượt quyền và phạm vi dữ liệu của tài khoản**: mọi kiểm tra quyền, validate, nhật ký (`audit_logs`) và rate limit áp y như khi người dùng tự bấm.
- **Thiếu quyền thì từ chối ngay.** Trước mỗi lời gọi, FE so quyền cần (`<tài nguyên>.read` / `.write`) với `permissions` của tài khoản; thiếu thì không gọi API, không hỏi xác nhận, và trợ lý báo người dùng là họ không được phép. Backend vẫn kiểm tra lại ở mọi request (403), nên sửa FE cũng không vượt được quyền.
- **Người dùng ra lệnh, người dùng chịu trách nhiệm, và truy được.** Mỗi lời gọi do trợ lý thực hiện mang header `X-Client-Via: assistant`. Thao tác ghi tạo dòng `audit_logs` với `actor` là tài khoản của người dùng và `via: "assistant"`; xem ở màn hình "Nhật ký thao tác" hoặc `GET /audit-logs?via=assistant` ([chi tiết](auth.md#nhật-ký-thao-tác)).
- **Xem thì chạy ngay; ghi thì hỏi trước.** `GET` chạy tự động. `POST`, `PATCH`, `DELETE` hiện thành một thẻ có nút "Đồng ý" / "Từ chối"; chỉ chạy khi người dùng đồng ý.
- **Không lưu hội thoại.** Mỗi request gửi lại toàn bộ cuộc trò chuyện; tải lại trang là mất. Không có bảng nào, nên không có CRUD.
- **Những gì trợ lý không được đụng** (FE chặn trước khi gọi, kể cả khi trợ lý yêu cầu): mọi đường dẫn `/auth` trừ `GET /auth/me`, chính `/assistant`, đường dẫn ngoài API, và mọi body có trường chứa chữ `password`. Tạo tài khoản và đặt lại mật khẩu vẫn làm ở màn hình "Tài khoản".
- Trợ lý biết các endpoint **đã có** của Organization, ngày lễ, kỳ công, luồng duyệt, vai trò, tài khoản và nhật ký thao tác. Danh sách đó nằm trong `hr_crm_be/src/service/assistant_prompt.md`: **thêm hay đổi endpoint thì sửa file này** để trợ lý dùng được.

Nội dung trò chuyện và dữ liệu trợ lý tra cứu (kể cả thông tin nhân viên) được gửi tới API của Anthropic để xử lý. Khung chat có ghi rõ điều này.

## Endpoint

| Method | Đường dẫn | Ai | Ghi chú |
|---|---|---|---|
| POST | `/assistant/messages` | đã đăng nhập | **Đã có.** Gửi cả cuộc trò chuyện, nhận lượt kế tiếp của trợ lý |

Gửi lên:

```json
{ "messages": [
  { "role": "user", "content": "Thêm chức danh Điều dưỡng, mã DD" }
] }
```

- `messages`: 1 đến 200 phần tử, bắt đầu và kết thúc bằng `role: "user"`. Quá 200 trả 400 (bắt đầu cuộc trò chuyện mới).
- `content` là **chuỗi** khi người dùng gõ (cắt khoảng trắng, không rỗng, tối đa 4000 ký tự, được xuống dòng), hoặc **mảng khối nội dung** của các lượt trước: lượt của trợ lý gửi lại **nguyên vẹn** như đã nhận, và kết quả các lời gọi API.

Trả về:

```json
{ "success": true, "status": 200, "data": {
  "content": [
    { "type": "text", "text": "Mình sẽ thêm chức danh Điều dưỡng (mã DD)." },
    { "type": "tool_use", "id": "toolu_01…", "name": "api_request",
      "input": { "method": "POST", "path": "/positions", "body": { "code": "DD", "name": "Điều dưỡng" } } }
  ],
  "stop_reason": "tool_use"
} }
```

| `stop_reason` | FE làm gì |
|---|---|
| `tool_use` | Chạy từng khối `tool_use` theo thứ tự (hỏi người dùng nếu là thao tác ghi), rồi gọi lại endpoint với hai phần tử nối thêm: lượt của trợ lý vừa nhận, và một lượt `user` chứa **tất cả** kết quả |
| `end_turn` | Xong; chờ người dùng gõ tiếp |
| `refusal`, `max_tokens` | Dừng và báo người dùng (trợ lý từ chối, hoặc câu trả lời bị cắt). `content` có thể rỗng |

Kết quả một lời gọi, trong lượt `user` kế tiếp:

```json
{ "role": "user", "content": [
  { "type": "tool_result", "tool_use_id": "toolu_01…", "content": "{\"data\":{…}}", "is_error": false }
] }
```

Lời gọi bị API từ chối, bị FE chặn hoặc bị người dùng từ chối đều trả `is_error: true` kèm lý do, để trợ lý giải thích lại cho người dùng. Các loại khối khác trong `content` (ví dụ `thinking`) FE không hiển thị nhưng vẫn phải gửi lại nguyên vẹn.

## Lỗi

| HTTP | `code` | Khi nào |
|---|---|---|
| 400 | `COMMON_BAD_REQUEST` | `messages` rỗng, quá dài, sai thứ tự vai, tin nhắn rỗng hoặc quá 4000 ký tự, hoặc cuộc trò chuyện Claude không đọc được |
| 401 | `COMMON_UNAUTHORIZED` | Chưa đăng nhập |
| 429 | `COMMON_TOO_MANY_REQUESTS` | Vượt rate limit chung của `/api/v1` |
| 503 | `COMMON_SERVICE_UNAVAILABLE` | Chưa cấu hình `CLAUDE_API_KEY`, key sai, hoặc Claude quá tải hay không trả lời. Chi tiết chỉ ghi vào log |

## Cấu hình

| Biến trong `hr_crm_be/.env` | Ý nghĩa |
|---|---|
| `CLAUDE_API_KEY` | Key của Claude API. Để trống thì trợ lý trả 503, phần còn lại của hệ thống chạy bình thường |

Model (`claude-opus-5-5`) và số token tối đa mỗi lượt đặt trong `hr_crm_be/src/service/assistant.rs`. Log của API ghi số token mỗi lần gọi (`claude usage`) để theo dõi chi phí.
