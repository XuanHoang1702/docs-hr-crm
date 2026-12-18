# Máy chấm công giả lập và bảng "Hôm nay"

Ngày 18/12/2026. Bước chuẩn bị cho Điều phối (lịch tuần, số người tối thiểu, hỗ trợ giữa chi nhánh): phải phát hiện được ai trễ, ai vắng trong ngày thì mới báo và xin người được.

## Vì sao

Chưa có máy chấm công thật nối vào hệ thống, nên không thử được việc phát hiện trễ hay nghỉ đột xuất. Cần một máy giả để bấm chấm công như thật, và một bảng cho thấy ngay hệ thống hiểu ngày hôm đó thế nào.

## Đã quyết

- **Máy giả đi đúng đường của máy thật.** Mỗi chi nhánh có một máy ảo `SIM-<mã>`. Mã nhân viên được gán lên máy như máy thật. Lượt chấm ghi vào `raw_punches` qua cùng câu nhận lượt chấm (`IngestPunch`), với `source` = `push`.
- **Chỉ ở máy dev và server thử.** Route chỉ được đăng ký khi `PUNCH_SIMULATOR=true`. `docker-compose.prod.yml` ghim giá trị này là `"false"`. Frontend chỉ có trang giả lập khi build ở chế độ dev hoặc có `VITE_PUNCH_SIMULATOR=true`.
- **Ngưỡng.** Chi nhánh 09:00–18:00, cho phép trễ 10 phút.
  - Chấm trước 09:11 là đúng giờ; sau đó là trễ, tính phút từ 09:00.
  - Chưa chấm lúc 09:11 là "chưa đến".
  - Chưa chấm quá `absent_after_minutes` là "vắng, có thể nghỉ đột xuất". Đây là trường mới của chi nhánh, mặc định 60, phải lớn hơn số phút cho phép trễ và không quá 720.
  - Lượt cuối (khi có từ hai lượt) trước 17:50 là về sớm.
- **Ai phải làm.**
  - Khi chưa có lịch tuần: mọi nhân viên đang làm của chi nhánh, vào thứ làm việc không phải ngày lễ.
  - Khi có lịch: người được xếp "Làm" hoặc "hỗ trợ tại".
- **Ai xem gì.** Trưởng phòng chỉ thấy phòng ban mình ở chi nhánh mình. Tổng quản lý thấy chi nhánh mình. HR và Admin chọn chi nhánh.
- **Sinh ngày giả lập.**
  - Mỗi người một kế hoạch cố định, sinh từ chi nhánh, ngày và nhân viên: khoảng 10% vắng, 20% trễ, còn lại đúng giờ. Giờ ra có người về sớm, có người quên chấm.
  - Chỉ ghi lượt đã tới giờ, nên bấm lại trong ngày chỉ thêm lượt mới.

## Cách khác đã cân nhắc

- **Ghi thẳng lượt chấm, bỏ qua máy và gán mã.** Nhanh hơn, nhưng không thử được đúng đường đi của máy thật. Không chọn.
- **Seed dữ liệu chấm công sẵn.** Không bấm được theo thời gian thực, và trái quy tắc "seed không thay cho tính năng". Không chọn.

## Để sau

- **Xác nhận "Nghỉ đột xuất"** trên ô lịch, và nút "Báo nghỉ hôm nay". Làm cùng lịch tuần.
- **Báo trong web** cho Trưởng phòng và Tổng quản lý, và **tự tạo yêu cầu hỗ trợ** khi phòng ban ở chi nhánh xuống dưới số người tối thiểu. Còn chờ chốt mốc: báo lúc trễ, tạo yêu cầu lúc vắng.
