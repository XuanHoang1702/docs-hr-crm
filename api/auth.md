# Đăng nhập, phân quyền và nhật ký

[← Tổng quan API](api-contract.md)

Cột "Ai" dùng: NV = `employee`, QL = `branch_manager`, HR = `hr`, AD = `admin`. Phạm vi dữ liệu của từng vai trò ở [auth.md](auth.md#xác-thực-và-phân-quyền).

## Endpoint

| Method | Đường dẫn | Ai | Ý nghĩa |
|---|---|---|---|
| GET | `/audit-logs` | HR, AD | Lọc `?entity=&entity_id=&actor_id=&from=&to=` |
| POST | `/auth/login` | công khai | **Đã có.** Gửi `email`, `password`; trả cặp token |
| POST | `/auth/refresh` | công khai | **Đã có.** Gửi `refresh_token`; trả cặp token mới, cặp cũ hết hiệu lực ngay |
| POST | `/auth/logout` | đã đăng nhập | **Đã có.** Kết thúc phiên của thiết bị đang gọi; các thiết bị khác không bị ảnh hưởng |
| GET | `/auth/me` | đã đăng nhập | **Đã có.** Tài khoản, vai trò, nhân viên gắn kèm, chi nhánh được xem (`null` là mọi chi nhánh) |
| POST | `/auth/change-password` | đã đăng nhập | Đề xuất |

Mọi endpoint trừ `/auth/login` và `/auth/refresh` yêu cầu header `Authorization: Bearer <access_token>`.

Kết quả của `/auth/login` và `/auth/refresh`:

```json
{
  "access_token": "<JWT>",
  "refresh_token": "<chuỗi ngẫu nhiên>",
  "access_token_expires_at": "2026-12-07T10:00:00Z",
  "refresh_token_expires_at": "2026-12-14T09:45:00Z"
}
```

Kết quả của `/auth/me`:

```json
{ "id": "<uuid>", "email": "admin@example.com", "name": "Admin", "role": "admin", "status": "active",
  "employee": null, "branch": null,
  "last_login_at": "2026-12-07T09:45:00Z", "created_at": "2026-12-07T06:50:31Z" }
```

`/users` trả cùng hình dạng này.

Cách token được quản lý để một token bị lộ không dùng được lâu:

- **Mỗi lần đăng nhập là một phiên** lưu trong Redis, có số phiên bản (`ver`) bắt đầu từ 1. Access token ghi số phiên bản lúc nó được cấp.
- **Mỗi request, server so số phiên bản** trong token với số hiện tại trong Redis. Lệch là từ chối 401, dù token chưa hết hạn.
- **Làm mới token thì phiên bản tăng 1**: access token và refresh token cũ hết hiệu lực ngay lập tức. FE gọi `/auth/refresh` khi access token sắp hết hạn hoặc khi nhận 401, rồi dùng cặp mới.
- **Refresh token chỉ dùng được một lần.** Nếu một refresh token cũ bị gửi lại (dấu hiệu bị lộ), server xoá cả phiên: cả kẻ lấy trộm lẫn người dùng thật đều phải đăng nhập lại.
- **Đăng xuất xoá phiên**, nên cả hai token chết ngay.
- **Mỗi request, server đọc lại tài khoản**: tài khoản bị khoá bị từ chối 401 ngay, và vai trò mới có hiệu lực ngay, không cần đăng nhập lại.
- **Admin đặt lại mật khẩu hoặc khoá một tài khoản** thì mọi phiên của tài khoản đó, trên mọi thiết bị, bị xoá.
- **Redis chỉ giữ mã băm của refresh token**, không giữ token gốc. Redis mất dữ liệu thì mọi người phải đăng nhập lại, không token cũ nào sống lại.
- **Sai mật khẩu quá `MAX_LOGIN_FAILURES` lần** trong `LOGIN_FAILURE_WINDOW_SECS` giây thì email đó bị từ chối với 429 cho tới khi hết thời gian.

Thời hạn và giới hạn đặt trong `hr_crm_be/.env`: `ACCESS_TTL_SECS` (hiện 900 = 15 phút), `REFRESH_TTL_SECS` (604800 = 7 ngày), `MAX_LOGIN_FAILURES` (5), `LOGIN_FAILURE_WINDOW_SECS` (900 = 15 phút).

Giới hạn số request (rate limit), đếm theo địa chỉ IP của client trong Redis:

| Phạm vi | Biến trong `.env` | Hiện tại |
|---|---|---|
| Mọi endpoint dưới `/api/v1` cộng lại | `RATE_LIMIT_MAX_REQUESTS` | 300 request mỗi 60 giây |
| Riêng `/auth/login` và `/auth/refresh`, đếm riêng | `RATE_LIMIT_AUTH_MAX_REQUESTS` | 20 request mỗi 60 giây |
| Độ dài khoảng đếm | `RATE_LIMIT_WINDOW_SECS` | 60 giây |

Vượt giới hạn thì trả 429 trước cả bước kiểm tra token. `/health` không bị giới hạn. Cả một văn phòng dùng chung một đường mạng được tính là một IP, nên các con số trên cần đủ rộng cho số người dùng cùng lúc.

Tài khoản admin đầu tiên được tạo khi API khởi động từ `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` trong `.env`, nếu chưa có tài khoản với email đó. Đổi `ADMIN_PASSWORD` sau này không đổi mật khẩu của tài khoản đã tồn tại.

## Xác thực và phân quyền

**Đã có**, bản tối thiểu theo vai trò, áp cho cả xem lẫn ghi:

| Nhóm endpoint | Vai trò được gọi |
|---|---|
| `/auth/logout`, `/auth/me` | Mọi tài khoản đã đăng nhập |
| `/branches`, `/departments`, `/positions`, `/employees`, `/devices`, `/device-user-mappings`, `/holidays`, `/approval-flows`, `/attendance-periods` | `hr`, `admin` |
| `/users` | `admin` |

Vai trò khác nhận 403 `COMMON_FORBIDDEN`. Vai trò được đọc từ database ở mỗi request, nên đổi vai trò có hiệu lực ngay. Tài khoản `employee` và `branch_manager` hiện chỉ gọi được `/auth/...`; quyền xem của họ đi cùng các màn hình của họ (ngày công, đơn).

**Đề xuất**, phần còn lại: phạm vi theo chi nhánh. Schema có `users.role` (một vai trò mỗi tài khoản) và `users.branch_id` (chi nhánh tài khoản được xem; để trống là mọi chi nhánh). Từ đó:

| Vai trò | Thấy dữ liệu của ai |
|---|---|
| `employee` | Chỉ nhân viên gắn với tài khoản (`users.employee_id`) |
| `branch_manager` | Nhân viên của chi nhánh trong `users.branch_id`. Database bắt buộc quản lý chi nhánh phải có giá trị này |
| `hr` | Mọi chi nhánh nếu `branch_id` để trống; chỉ một chi nhánh nếu có gán. Có quyền ghi dữ liệu nhân sự |
| `admin` | Tất cả |

- Phạm vi do server áp, không tin tham số FE gửi. Lọc `?branch_id=` ngoài phạm vi trả `403`.
- Endpoint ghi "NV xem của mình" dùng chung đường dẫn với QL và HR; server tự thu hẹp theo vai trò. Không có nhóm endpoint `/me/...` riêng.
- Đăng nhập đã có; phiên đăng nhập nằm trong Redis, không nằm trong schema.
- Hiện `hr` có gán `branch_id` vẫn thấy mọi chi nhánh: phạm vi chi nhánh chưa được áp.
