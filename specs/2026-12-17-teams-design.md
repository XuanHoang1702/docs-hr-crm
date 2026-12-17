# Nhóm, trưởng nhóm và tổng quản lý (giai đoạn 1)

Ngày: 2026-12-17. Đã được duyệt trong cuộc trao đổi cùng ngày ("ok tiến hành code").

## Vì sao

Mỗi chi nhánh có các nhóm chuyên môn (EN, Skin care…), mỗi nhóm có trưởng nhóm lo người của
mình: duyệt đơn, điều người, xếp lịch. Mỗi chi nhánh có một tổng quản lý chỉ xem để giám sát.
Hệ thống hiện chỉ có vai trò theo chi nhánh, chưa có khái niệm nhóm. Mục tiêu cuối là bỏ file
Excel xếp lịch (ví dụ sheet "EN) Lịch đi hỗ trợ các quận"): trưởng nhóm tự lo người của mình,
tổng quản lý nhìn là biết chi nhánh đủ hay thiếu người.

Giai đoạn 1 (tài liệu này) dựng nền: nhóm, trưởng nhóm, tổng quản lý. Xếp lịch là giai đoạn 2,
duyệt đơn là giai đoạn 3 (cần phần tạo đơn, roadmap giai đoạn 6).

## Quyết định của người dùng

- Trưởng nhóm: duyệt đơn của nhân viên trong nhóm, điều chuyển, xếp lịch.
- Tổng quản lý: chỉ xem để giám sát, không thao tác.
- Không có cấp phó: mỗi chi nhánh chỉ có tổng quản lý.
- Một nhóm có thể phục vụ nhiều chi nhánh (nhóm EN đi Q1, Q7, GV), giống sheet hiện tại.
  Chuyển hẳn chi nhánh vẫn do HR làm trên hồ sơ nhân viên.

## Cách làm đã chọn

| Cách | Được | Mất |
|---|---|---|
| **Nhóm = một phòng ban phục vụ một hay nhiều chi nhánh; nhân viên có `team_id`; trưởng nhóm là tài khoản có `team_id` (đã chọn)** | Nhóm EN xoay vòng 3 chi nhánh vẫn là một nhóm; xếp lịch sau này chỉ là sửa ô | Phải thêm phạm vi dữ liệu mới `team` |
| Nhóm cố định trong một chi nhánh (đặc tả 2026-12-16) | Đơn giản hơn về phạm vi | Mỗi lần người EN sang chi nhánh khác là một yêu cầu hỗ trợ, hàng chục yêu cầu mỗi tháng |
| Bảng `team_members` riêng | Một người ở nhiều nhóm | Người dùng nói mỗi người thuộc một nhóm; thêm bảng, thêm CRUD không cần |

## Dữ liệu (migration `0004_teams.sql`)

- `teams`: `code`, `name`, `department_id` (chuyên môn, bắt buộc), `branch_ids bigint[]`
  (các chi nhánh nhóm phục vụ, ít nhất một), `status` (`active`/`inactive`), `created_at`,
  `updated_at`, `deleted_at`. Mã không trùng trong các nhóm chưa xoá.
- `employees.team_id` (có thể trống): nhân viên thuộc nhiều nhất một nhóm. Nhóm phải cùng
  phòng ban với nhân viên và phục vụ chi nhánh của nhân viên.
- `users.team_id` (có thể trống): nhóm mà tài khoản làm trưởng nhóm. Chỉ tài khoản có vai trò
  phạm vi `team` mới có, và bắt buộc có. Mỗi nhóm nhiều nhất một trưởng nhóm (index unique).
- `roles.scope` thêm giá trị `team`.
- Vai trò mặc định:
  - thêm `team_lead` "Trưởng nhóm", phạm vi `team`;
  - `branch_manager` đổi tên thành "Tổng quản lý", chỉ còn quyền xem (chỉ đổi khi vai trò còn
    giữ tên mặc định và không bước duyệt nào dùng nó);
  - `hr` thêm `team.read`, `team.write`.

## Quy tắc

- **Quyền mới** `team.read`, `team.write`. `team.write` chỉ vai trò phạm vi `all` được giữ
  (nhóm trải qua nhiều chi nhánh), như `user.write`.
- **Phạm vi `team`**: tài khoản chỉ thấy nhân viên có `team_id` là nhóm của mình, và chỉ thấy
  nhóm của mình ở `/teams`. Ghi (nếu vai trò có `employee.write`) chỉ trong nhóm của mình,
  không đưa người ra khỏi nhóm.
- **Tổng quản lý**: mỗi chi nhánh nhiều nhất một tài khoản có vai trò phạm vi `branch`. Tạo
  hay sửa tài khoản thành người thứ hai của cùng chi nhánh bị từ chối (409); đổi một vai trò
  sang phạm vi `branch` mà làm một chi nhánh có hai người cũng bị từ chối. `GET /branches` trả
  thêm `manager` (tài khoản đó, hoặc `null`).
- **Nhóm**:
  - Đóng (`inactive`) hay xoá nhóm còn nhân viên đang làm hoặc còn trưởng nhóm: 409.
  - Đổi phòng ban hay bỏ một chi nhánh mà nhân viên trong nhóm không còn khớp: 409.
  - Chi nhánh hay phòng ban đang được nhóm dùng thì không đóng, không xoá được (409).
- **Nhân viên**: `team_id` trên `POST`/`PATCH /employees` (gửi `null` để rời nhóm), lọc
  `?team_id=`. Đổi phòng ban hay chi nhánh mà không còn khớp nhóm: 400, kèm hướng dẫn đổi
  `team_id` cùng lúc hoặc gửi `null`.
- **Tài khoản**: `team_id` trên `POST`/`PATCH /users`. Phạm vi `team` không nhận `branch_id`.
  Đổi vai trò sang hay ra khỏi phạm vi `team` khi còn tài khoản không khớp: 409.

## API

`GET/POST /teams`, `GET/PATCH/DELETE /teams/:id`, theo khuôn `department`:

```json
{
  "id": "uuid", "code": "SKIN_Q1", "name": "Skin care Quận 1",
  "department": { "id": "uuid", "code": "SKIN", "name": "Chăm sóc da (Skin care)" },
  "branches": [{ "id": "uuid", "code": "Q1", "name": "Aura Clinic Quận 1" }],
  "lead": { "id": "uuid", "name": "Nguyễn Thị Mai Anh", "email": "…" },
  "member_count": 5, "status": "active",
  "created_at": "…", "updated_at": "…"
}
```

- Tạo: `{ code, name, department_id, branch_ids[] }`.
- Sửa: các trường đó cộng `status`.
- Lọc: `?department_id=&branch_id=&status=&q=`.

Trưởng nhóm được gán qua tài khoản (`team_id` trên `/users`), không qua `/teams`.

## Giao diện

- Màn **Nhóm** (Danh mục): danh sách, tạo, sửa, xoá; cột phòng ban, chi nhánh, trưởng nhóm,
  số người.
- **Nhân viên**: cột và bộ lọc Nhóm; ô chọn nhóm trong form (lọc theo phòng ban và chi nhánh).
- **Tài khoản**: ô chọn nhóm khi vai trò có phạm vi `team`, thay cho ô chi nhánh.
- **Chi nhánh**: cột Tổng quản lý.
- **Vai trò**: phạm vi "Nhóm".

## Không làm ở giai đoạn này

- Xếp lịch tuần, điều người trong ngày, yêu cầu hỗ trợ (giai đoạn 2).
- Duyệt đơn (giai đoạn 3, sau phần tạo đơn).
- Thông báo Zalo.

## Để người làm tự quyết

Thông báo lỗi (tiếng Anh, theo các module khác), thứ tự cột, nhãn trên màn hình.
