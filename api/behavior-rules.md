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
| Không đóng chi nhánh còn nhân viên đang làm, máy đang bật hoặc tài khoản đang hoạt động; không đóng phòng ban còn nhân viên đang làm; không đưa nhân viên hay máy vào chi nhánh, phòng ban đã đóng | Service, đã thử |
| Các bước duyệt của một loại đơn luôn liền nhau từ 1 | Service, đã thử |
| Chỉ kỳ công đang `open` mới sửa hoặc xoá được | Service, đã thử |
| Không ai tự đổi vai trò hay tự khoá tài khoản của chính mình | Service, đã thử |
| Mỗi thao tác ghi để lại một dòng nhật ký, cùng transaction | Service, đã thử |
| Chỉ xoá mềm: xoá là đổi `status` hoặc ghi `deleted_at`, không dòng nào rời database; dòng đã xoá không hiện qua API và không chặn việc tạo lại cùng mã | Câu SQL và database (ràng buộc chống trùng chỉ tính dòng chưa xoá), đã thử |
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
