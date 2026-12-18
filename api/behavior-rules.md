# Quy tắc hành vi

[← Tổng quan API](api-contract.md)

Các bất biến lấy từ tài liệu DDD. Cột "Ai giữ" cho biết database đã chặn hay tầng service phải tự kiểm tra.

| Quy tắc | Ai giữ |
|---|---|
| Nhân viên luôn thuộc đúng một phòng ban; phòng ban không đổi khi chuyển chi nhánh | Database (`NOT NULL` và khoá ngoại trên `employees`), đã thử |
| Nhân viên luôn thuộc đúng một chi nhánh | Database (`employees.branch_id NOT NULL` và khoá ngoại), đã thử |
| Làm ở chi nhánh khác (kể cả hai chi nhánh trong một ngày): lượt chấm ở máy bên đó vẫn được nhận; ngày công và bảng công vẫn tính về chi nhánh của nhân viên; giờ vào so với chi nhánh nơi chấm vào, giờ ra so với chi nhánh nơi chấm ra | Service (tính công) |
| Một mã trên máy chỉ ứng với một nhân viên tại một thời điểm | Database (`EXCLUDE`); API trả 409, đã thử |
| Hai kỳ công không chồng ngày | Database (`EXCLUDE`); API trả 409, đã thử |
| Chi nhánh: giờ ra sau giờ vào, có ít nhất một thứ làm việc, nghỉ trưa và phút cho phép nằm gọn trong ngày làm, múi giờ có thật | Service và database (`CHECK`), đã thử |
| Không đóng chi nhánh còn nhân viên đang làm, máy đang bật hoặc tài khoản đang hoạt động; không đóng phòng ban còn nhân viên đang làm, còn chức danh hoặc còn trưởng phòng; không đưa nhân viên hay máy vào chi nhánh, phòng ban đã đóng | Service, đã thử |
| Chức danh thuộc một phòng ban hoặc dùng chung; nhân viên chỉ giữ chức danh của phòng ban mình hoặc chức danh dùng chung; không chuyển chức danh vào phòng ban khác khi còn nhân viên chưa nghỉ việc của phòng ban khác giữ nó | Câu SQL (ghi nhân viên) và service |
| Mỗi phòng ban ở mỗi chi nhánh nhiều nhất một trưởng phòng; chỉ tài khoản có vai trò phạm vi `department` mới làm trưởng phòng, và phải có đúng một phòng ban và một chi nhánh | Database (unique index trên `users (department_id, branch_id)`) và service |
| Mỗi chi nhánh nhiều nhất một tài khoản có vai trò phạm vi `branch` (Tổng quản lý) | Service (vai trò nằm ở bảng khác) |
| Các bước duyệt của một loại đơn luôn liền nhau từ 1 | Service, đã thử |
| Chỉ kỳ công đang `open` mới sửa hoặc xoá được | Service, đã thử |
| Không ai tự đổi vai trò hay tự khoá tài khoản của chính mình | Service, đã thử |
| Không tự nâng quyền: chỉ cấp cho vai trò những quyền mình đang có; chỉ tạo, sửa, xoá tài khoản có vai trò không nhiều quyền hơn mình | Service, đã thử |
| Không tự nới phạm vi: `user.read`, `user.write`, `role.write` chỉ thuộc vai trò phạm vi `all`, và tài khoản không thấy mọi chi nhánh thì mất ba quyền đó; tài khoản có vai trò mang chúng không gắn chi nhánh | Service, đã thử |
| Luôn còn ít nhất một tài khoản admin (vai trò hệ thống) đang hoạt động | Service, đã thử |
| Vai trò hệ thống giữ nguyên mã, phạm vi và mọi quyền; chỉ có một vai trò hệ thống | Service và database (unique index), đã thử |
| Tập quyền của vai trò: mã có trong danh mục, không lặp, quyền nào cũng kèm quyền xem của cùng tài nguyên | Service, đã thử |
| Vai trò phạm vi `branch` cần tài khoản có chi nhánh, phạm vi `department` cần tài khoản có phòng ban và chi nhánh, phạm vi `own` cần tài khoản gắn nhân viên; đổi phạm vi của vai trò không được làm tài khoản đang dùng thiếu thứ đó | Service, đã thử |
| Không xoá vai trò còn tài khoản hoặc bước duyệt đang dùng | Câu SQL, đã thử |
| Người duyệt của một bước duyệt là vai trò có `request.approve` và phạm vi khác `own`; vai trò đang là người duyệt không được mất hai điều đó | Service, đã thử |
| Dữ liệu nhân viên ngoài phạm vi của tài khoản không xem, không sửa được | Service, đã thử cho `/employees` |
| Mỗi thao tác ghi để lại một dòng nhật ký, cùng transaction | Service, đã thử |
| Chỉ xoá mềm: xoá là ghi `deleted_at`, không dòng nào rời database; dòng đã xoá không hiện qua API và không chặn việc tạo lại cùng mã | Câu SQL và database (ràng buộc chống trùng chỉ tính dòng chưa xoá), đã thử |
| Lượt chấm thô chỉ thêm, không sửa, không xoá, không `TRUNCATE` | Database (trigger), đã thử |
| Không ghi, không rút, không đưa ngày công vào kỳ đã chốt | Database (trigger), đã thử |
| Nhân viên đã nghỉ việc không được đổi chi nhánh, không cho nghỉ lần nữa; ngày nghỉ không ở tương lai và không trước ngày vào làm | Service, đã thử |
| Lượt chấm không ở tương lai quá 10 phút | Service |
| Ngày công không sửa tay | Service: không có endpoint ghi |
| Chỉ đơn `pending` mới được duyệt hoặc từ chối | Service |
| Người duyệt đúng vai trò của bước hiện tại; không tự duyệt đơn của mình | Service |
| Từ chối phải có lý do; mở lại kỳ phải có lý do | Service |
| Chỉ người tạo được huỷ đơn, khi chưa duyệt xong | Service |

Chuyển trạng thái:

```
Đơn:       draft → pending → approved
                    pending → rejected
           draft | pending → cancelled

Kỳ công:   open → manager_review → closed
           closed → open              (mở lại, bắt buộc có lý do)

Bảng công: draft → manager_confirmed → closed
```

Luồng xuyên suốt, từ máy chấm công tới bảng công:

1. HR tải file máy chấm công lên `POST /punches/import`. Server lưu lại file gốc, ghi lượt chấm, bỏ dòng trùng, dò máy ra chi nhánh và mã ra nhân viên.
2. Server tính lại ngày công cho từng cặp (nhân viên, ngày) bị ảnh hưởng.
3. Ngày bất thường (`is_exception`) hiện ở `GET /attendance-days?is_exception=true`. Nhân viên tạo đơn giải trình.
4. Người có quyền duyệt đơn. Ở bước cuối, server tính lại các ngày công liên quan.
5. Cuối kỳ: HR chuyển kỳ sang `manager_review`, tổng hợp bảng công, QL xác nhận từng bảng, HR chốt kỳ.
