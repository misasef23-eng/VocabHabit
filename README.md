# SAMEE Quiz (v4.0)

Ứng dụng web (hỗ trợ cài đặt PWA & làm bài offline) kiểm tra kiến thức sau mỗi buổi học, phân loại theo **Khối lớp (ưu tiên Lớp 12) → Môn học (Toán, Hóa, Sinh) → Chương/Chủ đề**, tích hợp **Hệ thống quản lý & chia sẻ file đề trực tiếp qua Zalo / Messenger** và trang **Kết quả** xuất báo cáo PDF khổ A4.

---

## 1. Luồng sử dụng khép kín (không cần đụng code hay GitHub)

### Giáo viên tạo & gửi đề
1. Chọn vai trò **Giáo viên** → mở mục **Quản lý đề** trên thanh Header.
2. Soạn đề bằng **Dán nhanh cả đề** (gõ công thức LaTeX 1 dấu `\` bình thường, đánh dấu `*` trước đáp án đúng) hoặc nhập từng câu kèm **xem trước KaTeX**.
3. Bấm **Lưu vào kho đề** hoặc **Lưu & Chia sẻ (Zalo / Mess)**:
   - Trên **iPhone / Android:** Mở thẳng bảng Share Sheet để gửi file đề `.json` vào nhóm **Zalo / Messenger / AirDrop**.
   - Trên **máy tính:** Tự tải file `.json` về máy để kéo thả thẳng vào Zalo / Messenger.
4. Trong danh sách **Quản lý kho đề**, giáo viên có thể **Chia sẻ**, **Tải file**, **Sửa**, **Xóa**, **Chia sẻ cả bộ đề** hoặc **Nhập file đề (.json)** bất cứ lúc nào.

### Học sinh nhập đề & gửi kết quả
1. Tải file đề `.json` giáo viên gửi trên Zalo / Messenger về điện thoại hoặc máy tính.
2. Mở **SAMEE Quiz** → nhập **Mã số học sinh** → bấm **+ Nhập đề từ GV** → chọn file đề vừa tải.
3. Hệ thống tự động đưa đề vào đúng Khối / Môn / Chương và chuyển thẳng tới đề đó → bấm **Làm bài →**.
4. Làm xong bấm **Chia sẻ kết quả** để gửi lại file điểm cho giáo viên qua Zalo / Messenger / AirDrop.

### Giáo viên tổng kết tuần / tháng
1. Vào mục **Kết quả** → bấm **Nhập dữ liệu HS** (chọn 1 hoặc nhiều file học sinh gửi cùng lúc, hệ thống tự lọc trùng).
2. Lọc theo **Khối**, **Môn học**, **Mã HS**, **Bài kiểm tra** và **kỳ báo cáo** (Tuần này / Tuần trước theo lịch T2–CN, Tháng này / Tháng trước, 7 hoặc 30 ngày gần nhất, hoặc chọn khoảng ngày bất kỳ); bấm vào từng dòng để xem chi tiết từng câu làm (hỗ trợ cả đề tự tạo).
3. Gõ **Nhận xét của giáo viên** → bấm **Xuất PDF** gửi phụ huynh.

---

## 2. Cấu trúc thư mục
```text
samee-quiz/
├── .nojekyll                    # Đảm bảo GitHub Pages phục vụ đầy đủ file tĩnh
├── manifest.json                # Cấu hình cài đặt PWA ra màn hình chính
├── sw.js                        # Service Worker hỗ trợ làm bài offline
├── index.html                   # Trang làm bài & nút "+ Nhập đề từ GV"
├── dashboard.html               # Trang Kết quả: biểu đồ, xem chi tiết, nhận xét & xuất PDF
├── editor.html                  # Trang Quản lý & Tạo đề (chỉ hiện với Giáo viên)
├── assets/                      # Logo & bộ 5 App Icon PWA (#a23c3e)
├── css/style.css                # Giao diện đỏ đô – giấy ấm (#f6f5f3) + @media print A4
├── js/
│   ├── config.js                # Cấu hình Khối, Môn, thông tin liên hệ
│   ├── layout.js                # Header, Footer, Modal chọn vai trò & hướng dẫn
│   ├── pwa.js                   # Đăng ký Service Worker & cài ứng dụng
│   ├── util.js                  # Escape HTML an toàn, chuẩn hóa Mã HS (HS01 = hs01 = "HS 01")
│   ├── analytics.js             # Tính kỳ báo cáo theo lịch, tỷ lệ đúng theo chuyên đề
│   ├── api.js                   # Quản lý kho đề cục bộ, chia sẻ file (Web Share API) & kết quả
│   ├── quiz.js                  # Kho đề 3 tầng (gộp đề sẵn + đề nhập từ GV) & chấm điểm KaTeX
│   ├── dashboard.js             # Thống kê tuần/tháng, biểu đồ Chart.js & xuất PDF
│   └── editor.js                # Quản lý file đề + Trình soạn đề dán nhanh / KaTeX
├── tests/                       # Bộ đề mẫu đi kèm sẵn (Lớp 12 & Lớp 11 — Toán, Hóa, Sinh)
└── backend/Code.gs              # Google Apps Script (trạng thái chờ, bật khi cần đồng bộ online)
```

---

## 3. Chạy thử & Deploy
- **Chạy thử trên máy:**
  ```bash
  cd samee-quiz
  python3 -m http.server 8000
  ```
  Truy cập `http://localhost:8000/`.
- **Deploy GitHub Pages / Cloudflare Pages:** Đẩy toàn bộ nội dung **bên trong** thư mục `samee-quiz/` lên thư mục gốc của repo (chỉ cần deploy web 1 lần, từ đó về sau giáo viên tạo và chia sẻ đề hoàn toàn qua giao diện web).


---

## 4. Ghi chú bản v3.9
- **Sửa lỗi hiển thị công thức:** ký tự `<` `>` trong đề (vd. `$a<b$`) không còn làm mất nội dung ở phía học sinh và dashboard; tên/mã học sinh trong file nhập cũng được xử lý an toàn.
- **Soạn đề:** báo lỗi khi câu nào chưa chọn đáp án đúng (không còn mặc định A); báo khi đáp án trống; dòng kiểu `2) ...` nằm trong đề bài không còn bị nhận nhầm là câu mới.
- **Mã học sinh** tự chuẩn hóa (bỏ khoảng trắng, chữ hoa).
- **An toàn dữ liệu:** xin trình duyệt lưu dữ liệu bền; nhắc học sinh gửi kết quả khi có ≥ 3 bài chưa gửi hoặc đã quá 7 ngày chưa gửi.
- **Dashboard:** kỳ báo cáo theo tuần/tháng lịch (so sánh với kỳ liền trước), xu hướng điểm từng học sinh (kèm trung bình các bạn), tỷ lệ đúng theo chuyên đề, bảng tổng hợp theo học sinh.
- Lưu ý: thống kê theo chuyên đề cần đối chiếu bài làm với đề; nếu đề đã bị sửa số câu hoặc bị xóa thì bài làm đó được bỏ qua ở biểu đồ chuyên đề (dashboard có ghi chú số bài bị bỏ qua).


---

## 5. Ghi chú bản v4.0: gửi đề bằng link, nhận kết quả bằng tin nhắn
**Giáo viên**
1. Soạn đề → bấm **Lưu & Gửi link cho HS** (hoặc **Gửi link** trong kho đề) → bấm **Chia sẻ** để mở Zalo/Messenger, hoặc **Sao chép tin nhắn** rồi dán vào nhóm lớp.
2. Lần đầu: mở mục **Địa chỉ web lớp học** và nhập địa chỉ web đã đưa lên mạng (GitHub Pages, Netlify, Cloudflare Pages...). Nếu đang mở web trên máy cá nhân (localhost) thì học sinh không mở được link.
3. Khi học sinh gửi kết quả: vào **Kết quả → Dán kết quả từ tin nhắn**, sao chép các tin nhắn học sinh gửi (dán nhiều tin một lúc được) rồi bấm **Nhập kết quả**. Bài trùng tự bỏ qua; mã bị cắt/thiếu ký tự được báo lỗi.

**Học sinh**
1. Bấm link giáo viên gửi → màn hình "Đã nhận đề" → nhập Mã HS (một lần) → **Làm bài ngay**.
2. Làm xong bấm **Gửi cho thầy/cô** → chọn Zalo/Messenger → gửi. Nếu máy không có khung chia sẻ, tin nhắn được sao chép để dán vào.
3. Lưu ý: link mở trong Zalo/Messenger sẽ chạy trong trình duyệt riêng của app đó; app có cảnh báo và gợi ý mở bằng Safari/Chrome. Luôn bấm **Gửi cho thầy/cô** ngay sau khi làm xong.

**Kỹ thuật**
- Đề được nén vào phần `#t=...` của link (không gửi lên máy chủ nào). Kết quả là chuỗi `SQR1.<dữ liệu nén>.<mã kiểm tra>`.
- Link/tin nhắn dài: đề 15 đến 20 câu nhiều công thức có thể dài 3 đến 5 nghìn ký tự. Messenger nhận được; Zalo có thể giới hạn độ dài tin nhắn. Trang Soạn đề hiển thị số ký tự và cảnh báo; luôn còn nút **Tải file** và **Nhập file đề** làm phương án dự phòng.
- Gửi file (.json) vẫn dùng được như trước.
