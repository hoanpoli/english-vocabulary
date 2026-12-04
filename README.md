# DailyDictation Vocab & Luyện Nghe Khi Lái Xe

Hệ thống tự học từ vựng từ **DailyDictation.com** gồm 3 phần miễn phí 100%, không cần thuê server hay API key trả phí:

1. **Google Sheets + Apps Script (`apps-script/Code.gs`)**: Lưu trữ từ vựng, tự động tra phiên âm IPA, nghĩa tiếng Việt, câu ví dụ hội thoại thực tế (Tatoeba + ngữ cảnh DailyDictation), và tải audio MP3 Anh/Việt.
2. **Chrome Extension (`chrome-extension/`)**: Cài thủ công không cần publish. Khi luyện nghe trên `dailydictation.com`, chỉ cần bôi đen từ mới để lưu ngay kèm câu ngữ cảnh.
3. **Web App / PWA Luyện Nghe (`web-app/`)**: Chạy mượt trên cả máy tính và điện thoại. Mở ra hiện ngay từ **mới thêm gần nhất**, phát âm thanh liên tục (từ mới → nghĩa tiếng Việt → các câu ví dụ), **tự động chuyển sang từ tiếp theo**, quản lý danh sách **Luyện nghe nhiều**, và **vẫn phát âm thanh khi tắt màn hình điện thoại** lúc đang lái xe.

---

## Bước 1: Tạo Database Google Sheets (2 phút)

1. Tạo một file **Google Sheets** mới trên Google Drive của bạn (ví dụ đặt tên `DailyDictation Vocab`).
2. Trên thanh menu của Sheets, chọn **Tiện ích mở rộng (Extensions)** → **Apps Script**.
3. Xóa code mặc định trong file `Code.gs`, dán toàn bộ nội dung của file `apps-script/Code.gs` vào và nhấn **Lưu (Ctrl + S)**.
4. Nhấn **Triển khai (Deploy)** → **Triển khai mới (New deployment)**:
   - Chọn loại (Select type): **Ứng dụng web (Web app)**
   - Thực thi dưới dạng (Execute as): **Tôi (Me)**
   - Người có quyền truy cập (Who has access): **Bất kỳ ai (Anyone)**
5. Nhấn **Triển khai (Deploy)**, cấp quyền cho script truy cập Google Sheets của bạn, rồi copy **URL Ứng dụng web** (dạng `https://script.google.com/macros/s/.../exec`).

> *(Tùy chọn bảo mật)*: Nếu muốn đặt mã PIN/token riêng để chỉ bạn mới ghi/đọc được API, vào **Cài đặt dự án (Project Settings)** trong Apps Script → **Thuộc tính tập lệnh (Script Properties)** → thêm key `API_SECRET` với giá trị mật khẩu của bạn.

---

## Bước 2: Đưa Web App lên mạng để mở trên Điện thoại

Thư mục `web-app/` là web tĩnh thuần (HTML/CSS/JS), bạn có thể đưa lên miễn phí trong 30 giây bằng một trong các cách sau:
- **Cách nhanh nhất (Netlify Drop)**: Kéo thả nguyên thư mục `web-app` vào https://app.netlify.com/drop để có link HTTPS ngay lập tức.
- **Hoặc GitHub Pages / Cloudflare Pages / Vercel**: Push thư mục `web-app` lên GitHub và bật GitHub Pages.
- **Hoặc test nhanh trên máy tính**: Chạy lệnh sau trong thư mục `web-app/`:
  ```powershell
  python -m http.server 8080
  ```
  Sau đó mở `http://localhost:8080` (lưu ý: muốn cài PWA & dùng trên điện thoại ngoài đường thì cần link HTTPS như Netlify Drop / GitHub Pages).

### Kết nối Web App với Google Sheets
1. Mở Web App trên máy tính → nhấn biểu tượng **⚙️ Cài đặt**.
2. Dán **URL Google Apps Script Web App** ở Bước 1 vào → nhấn **Lưu & Đồng bộ ngay**.
3. Nhấn nút **📱 Copy link mở nhanh trên điện thoại**, gửi link đó qua Zalo/Messenger cho chính mình để mở trên điện thoại là tự động kết nối luôn không cần gõ lại URL!
4. Trên điện thoại:
   - **Android (Chrome)**: Menu `⋮` → **Thêm vào màn hình chính (Add to Home screen)**.
   - **iPhone (Safari)**: Nút **Chia sẻ (Share)** → **Thêm vào MH chính (Add to Home Screen)**.

---

## Bước 3: Cài Chrome Extension (không cần publish)

1. Mở Chrome, truy cập `chrome://extensions/`.
2. Bật **Chế độ dành cho nhà phát triển (Developer mode)** ở góc trên bên phải.
3. Nhấn **Tải tiện ích đã giải nén (Load unpacked)** và chọn thư mục `d:\Hoan\English\chrome-extension`.
4. Nhấn vào icon **DailyDictation Vocab Saver** trên thanh công cụ Chrome → sang tab **Cài đặt**:
   - Dán **Google Apps Script Web App URL**
   - Dán **URL Trang Web Luyện Nghe** (link Netlify/GitHub Pages ở Bước 2)
   - Nhấn **Lưu cài đặt**.

---

## Cách sử dụng hằng ngày

### Khi luyện trên DailyDictation.com (máy tính)
- Khi gặp từ mới trong bài nghe chép chính tả, **bôi đen từ đó** (hoặc nhấn `Alt + S` nếu đang bôi đen trong ô nhập liệu).
- Popover hiện ngay phiên âm + nghĩa tiếng Việt + nút nghe thử, tự lấy luôn câu đang học làm ngữ cảnh.
- Tích chọn **"Thêm vào danh sách Luyện nghe nhiều"** nếu muốn nghe lặp lại từ đó thường xuyên, rồi nhấn **Lưu từ mới**.
- *(Mẹo)*: Trên các trang web khác ngoài DailyDictation, bạn cũng có thể bôi đen từ → **Chuột phải** → **Lưu "..." vào DailyDictation Vocab**.

### Khi lái xe / luyện nghe trên điện thoại
1. Mở Web App: tự động hiện ngay **từ mới thêm gần nhất**.
2. Chọn danh sách cần nghe ở góc trên (`Tất cả` hoặc `⭐ Luyện nghe nhiều` hoặc danh sách riêng bạn tạo).
3. Nhấn **▶ Phát** và có thể **tắt màn hình điện thoại** (hoặc kết nối Bluetooth xe hơi):
   - App tự động ghép âm thanh của cả từ (Đọc từ tiếng Anh 2 lần → Đọc nghĩa tiếng Việt → Đọc các câu ví dụ Anh & Việt) thành một track liên tục và tự động chuyển sang từ kế tiếp.
   - Hỗ trợ nút **Next / Prev / Play / Pause** ngay trên màn hình khóa điện thoại và vô-lăng xe hơi.
