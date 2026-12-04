# DailyDictation Vocab & Luyện Nghe Khi Lái Xe

Hệ thống tự học từ vựng từ **DailyDictation.com** gồm 3 phần miễn phí 100%, không cần thuê server hay API key trả phí:

1. **Google Sheets + Apps Script (`apps-script/Code.gs`)**: Lưu trữ từ vựng, tự động tra phiên âm IPA, nghĩa tiếng Việt, câu ví dụ hội thoại thực tế (Tatoeba + ngữ cảnh DailyDictation), và tải audio MP3 Anh/Việt.
2. **Chrome Extension (`chrome-extension/`)**: Cài thủ công không cần publish. Khi luyện nghe trên `dailydictation.com`, chỉ cần bôi đen từ mới để lưu ngay kèm câu ngữ cảnh.
3. **Web App / PWA Luyện Nghe (`web-app/`)**: Chạy mượt trên cả máy tính và điện thoại.
   - Mở ra hiện ngay từ **mới thêm gần nhất**.
   - **Tự nhớ (Active Recall)**: Nút `🧠 Tự nhớ` trên thanh dưới giúp nghỉ 2,5 giây sau khi đọc từ tiếng Anh để bạn tự nhớ nghĩa trước khi máy đọc đáp án; thêm nút `🙈 Ẩn` nghĩa để tự đoán khi nhìn màn hình.
   - **Lọc từ thông minh**: Chọn `🆕 Chưa thuộc` để chỉ nghe các từ chưa nắm, bấm 1 chạm `✓ Thuộc` khi đã nhớ, hoặc `☆ Luyện nghe nhiều` cho các từ khó.
   - **Nghe tắt màn hình & ngoại tuyến**: Ghép âm thanh cả từ thành 1 file WAV duy nhất (kèm nhắc lại từ tiếng Anh cuối bài để chốt trí nhớ), hỗ trợ **Tải sẵn 15 từ offline** (`📥` trong Cài đặt) trước khi lên xe.
   - **Thao tác cực ít**: Vuốt trái/phải trên điện thoại để đổi từ; phím `Space` / `←` / `→` / `R` / `S` trên máy tính.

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

> **Lưu ý khi cập nhật `Code.gs`**: Mỗi lần sửa code Apps Script, cần bấm **Triển khai (Deploy)** → **Quản lý các bản triển khai (Manage deployments)** → biểu tượng bút chì ✏️ → chọn **Phiên bản mới (New version)** → **Triển khai** thì thay đổi mới có hiệu lực (URL vẫn giữ nguyên).

> *(Tùy chọn bảo mật)*: Nếu muốn đặt mã PIN/token riêng để chỉ bạn mới ghi/đọc được API, vào **Cài đặt dự án (Project Settings)** trong Apps Script → **Thuộc tính tập lệnh (Script Properties)** → thêm key `API_SECRET` với giá trị mật khẩu của bạn.

---

## Bước 2: Build trang Web trên GitHub Pages từ thư mục `web-app`

Vì bạn đã upload cả thư mục lớn (gồm `apps-script`, `chrome-extension`, `web-app`) lên GitHub, mà mặc định GitHub Pages chỉ chọn được thư mục gốc `/` hoặc `/docs`, tôi đã tạo sẵn file workflow **`.github/workflows/deploy-pages.yml`** để GitHub tự động build và chỉ xuất bản thư mục `web-app/`.

### Các bước bật trên GitHub (chỉ làm 1 lần):
1. Push (đẩy) đầy đủ các file mới nhất lên GitHub — đặc biệt là thư mục `.github/workflows/deploy-pages.yml` và `web-app/`.
2. Vào repo của bạn trên GitHub → chọn tab **Settings** (bánh răng ở thanh trên).
3. Ở menu bên trái, chọn **Pages**.
4. Tại mục **Build and deployment** → phần **Source**, đổi từ *Deploy from a branch* sang **`GitHub Actions`**.
5. Chuyển sang tab **Actions** trên repo để kiểm tra:
   - Nếu thấy workflow **Deploy web-app to GitHub Pages** đang chạy hoặc có tích xanh ✅ là thành công!
   - *(Nếu chưa thấy tự chạy, bấm vào tên workflow ở cột trái → nhấn **Run workflow** → **Run workflow**).*
6. Quay lại **Settings → Pages** (hoặc nhìn ngay trong log bước `deploy` của Actions), bạn sẽ thấy link trang web của mình dạng:
   `https://<ten-github-cua-ban>.github.io/<ten-repo>/`

> Lưu ý: Mọi đường dẫn trong `web-app` đã dùng đường dẫn tương đối (`./`), nên chạy hoàn hảo dưới dạng link repo con này!

---

## Bước 3: Cài Icon App lên Điện thoại để mở nhanh (1 chạm)

Sau khi có link GitHub Pages ở Bước 2:

### 1. Kết nối Google Sheets trước khi ghim icon
1. Trên máy tính, mở link Web App → bấm **⚙️ Cài đặt** → dán **URL Google Apps Script** vào → nhấn **Lưu & Đồng bộ ngay**.
2. Bấm nút **📱 Copy link mở nhanh trên điện thoại**, rồi gửi link đó cho chính mình (qua Zalo / Messenger / Telegram).
3. Mở link đó trên điện thoại để app tự lưu URL Google Sheets vào máy trước khi tạo icon.

### 2. Tạo icon trên **iPhone (Safari)**
> Bắt buộc mở link bằng trình duyệt **Safari** (không dùng trình duyệt mở sẵn trong Zalo/Facebook).
1. Mở link Web App trong **Safari** (nếu đã lỡ mở trong Zalo/Messenger, bấm biểu tượng `⋯` hoặc Safari ở góc để chuyển sang Safari).
2. Chạm nút **Chia sẻ (Share)** — hình ô vuông có mũi tên hướng lên ở thanh dưới cùng.
3. Cuộn xuống và chọn **Thêm vào MH chính (Add to Home Screen)**.
4. Đặt tên ngắn gọn (mặc định là `DD Vocab`) → chạm **Thêm (Add)** ở góc trên phải.
5. Xong! Icon **DD Vocab** sẽ nằm ngay trên màn hình chính như app thật, bấm mở toàn màn hình cực nhanh.
   *(Mẹo nhỏ trên iOS: nếu lần đầu mở từ icon ngoài màn hình chính mà thấy hiện "Chế độ dùng thử", chỉ cần bấm **Kết nối Sheets** dán link Apps Script 1 lần trong app độc lập là từ đó về sau lưu vĩnh viễn).*

### 3. Tạo icon trên **Android (Chrome)**
1. Mở link Web App bằng trình duyệt **Google Chrome**.
2. Chạm dấu **3 chấm (`⋮`)** ở góc trên bên phải.
3. Chọn **Thêm vào màn hình chính (Add to Home screen)** hoặc **Cài đặt ứng dụng (Install app)**.
4. Nhấn **Cài đặt / Thêm**. Icon **DD Vocab** sẽ xuất hiện ngay trên màn hình chính và trong danh sách ứng dụng.

---

## Bước 4: Cài Chrome Extension trên máy tính (không cần publish)

1. Mở Chrome, truy cập `chrome://extensions/`.
2. Bật **Chế độ dành cho nhà phát triển (Developer mode)** ở góc trên bên phải.
3. Nhấn **Tải tiện ích đã giải nén (Load unpacked)** và chọn thư mục `chrome-extension/` trong dự án của bạn.
4. Nhấn vào icon **DailyDictation Vocab Saver** trên thanh công cụ Chrome → sang tab **Cài đặt**:
   - Dán **Google Apps Script Web App URL**
   - Dán **URL Trang Web Luyện Nghe** (link GitHub Pages ở Bước 2)
   - Nhấn **Lưu cài đặt**.

---

## Mẹo học từ vựng hiệu quả nhất khi đi xe máy
1. **Chuẩn hóa từ gốc, đa nghĩa, Collocations & Gia đình từ**: Khi lưu `examinations`, `studies`, `figured out`..., hệ thống tự đưa về từ gốc (`examination`, `study`, `figure out`), tổng hợp đủ nghĩa theo từ loại (`(n)`, `(v)`, `(adj)`), lấy thêm **cụm từ hay dùng đi kèm (Collocations)** (VD: `medical examination`, `reach a compromise`) và **gia đình từ (Word Family)** (VD: `examine`, `examiner`) cùng 3–4 ví dụ đa hoàn cảnh. Với từ đã lưu trước đây, bấm **`☰ → 🩺 Bổ sung`** hoặc **✏️ → 🔄 Lấy lại ví dụ thực tế** để cập nhật.
2. **Lúc rảnh / trước khi lên xe**: Mở **⚙️ Cài đặt** → bấm **📥 Tải sẵn 15 từ nghe offline** để lưu sẵn âm thanh vào bộ nhớ máy, đi qua hầm hay chỗ sóng yếu vẫn nghe trơn tru.
3. **Khi đang đi xe máy (1 lần bấm)**: Chọn danh sách **`🎯 Cần ôn hôm nay`** (tự động ưu tiên từ mới + từ sắp quên theo lặp lại ngắt quãng SRS) hoặc `⭐ Luyện nghe nhiều`, bật **`🧠 Tự nhớ`**, bấm **▶ Phát** rồi tắt màn hình bỏ túi:
   - Máy đọc từ tiếng Anh → **dừng 2,5 giây** để bạn tự nhớ nghĩa (Active Recall) → đọc đầy đủ các nghĩa phổ biến → đọc **cụm từ đi kèm (Collocations)** → đọc câu ví dụ tiếng Anh (dừng nhẹ ~0,85s để bạn **nhẩm theo trong mũ bảo hiểm - Shadowing**) → đọc nghĩa tiếng Việt của ví dụ → đọc **gia đình từ** → **nhắc lại từ tiếng Anh lần cuối** rồi tự chuyển sang từ tiếp theo!
   - Điều khiển nhanh bằng nút tai nghe (Next / Prev / Play-Pause).
4. **Lúc đã thuộc từ nào**: Bấm 1 chạm **`✓ Thuộc`** trên thẻ từ đó để tập trung thời gian cho các từ còn yếu.
