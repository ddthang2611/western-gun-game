# Hướng dẫn review thay đổi theo phân vùng (`Zone A–H`)

Tài liệu này giúp bạn review nhanh các thay đổi mã nguồn bằng cách dựa vào bản mô tả sống trong [README.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/README.md) để hiểu rõ công việc đang diễn ra, không đặt nặng hình thức hành chính hay bắt lỗi vị trí tệp tin.

---

## 1. Cách đọc một thay đổi hoặc pull request trong 4 bước

1. **Xác định phân vùng liên quan**: Xem nhanh danh sách tệp thay đổi rơi vào phân vùng nào trong `Zone A` đến `Zone H` tại [README.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/README.md).
2. **Đọc diff trong `zone/` trước**: Nếu thay đổi có tác động đến thiết kế hoặc luồng chạy, đọc trước phần cập nhật trong `zone/zone-<X>-*.md` để nắm toàn cảnh bằng sơ đồ và chuỗi gọi hàm trước khi xem chi tiết code.
3. **Đối chiếu code với luồng thực tế và bất biến**: Kiểm tra xem mã nguồn vừa sửa có khớp với mô tả trong `zone/zone-<X>-*.md` không và có giữ nguyên các bất biến quan trọng của phân vùng không.
4. **Kiểm tra nhanh rủi ro vận hành**: Chú ý các điểm nhạy cảm như đồng bộ `commandId`/`expectedStateSeq`/`stateSeq`, lọc Fog-of-War, cookie `httpOnly`, truy vấn SQL tham số hóa và việc không ảnh hưởng luồng đăng nhập chuẩn.

---

## 2. Quy ước trao đổi ngắn gọn khi review

- **`[Cần sửa]`**: Lỗi logic, lỗi bảo mật, rò rỉ thông tin ẩn, làm hỏng bất biến lõi, hoặc đổi luồng chạy nhưng chưa cập nhật lại mô tả trong `zone/zone-<X>-*.md`.
- **`[Gợi ý]`**: Ý tưởng làm code rõ ràng hoặc dễ bảo trì hơn, trao đổi linh hoạt theo thực tế.
- **`[Ghi chú]`**: Điểm nhỏ không ảnh hưởng hoạt động.

---

## 3. Trọng tâm kiểm tra thực dụng theo mục tiêu dự án

- Mô tả trong `zone/zone-<X>-*.md` có khớp với cách code đang chạy để người đọc hiểu đúng việc vừa làm hay không.
- Trạng thái lõi trò chơi (bảo toàn lá bài, lượt đi, phản ứng, lọc Fog-of-War) và dữ liệu phiên có giữ ổn định hay không.
- Thay đổi đa phân vùng (nếu có) có ghi rõ điểm nối giữa các zone để dễ theo dõi về sau hay không.
