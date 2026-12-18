# DeckPulse

**Share HTML proposals & pitch decks in 10 seconds — with DocSend-style engagement & forward detection, live inline editing, and Figma-style anchored review comments.**

*Công cụ mã nguồn mở (tự host miễn phí 0đ) dành cho Agency, Sales B2B và Freelancer hay gửi proposal / báo giá dạng 1 file `.html` (xuất từ AI như Claude, Gemini, Cursor hoặc code tay).*

<p align="center">
  <a href="https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fpmtri-prog%2Fdeckpulse&env=DATABASE_URL,ADMIN_PASSWORD,APP_SECRET&envDescription=PostgreSQL%20URL%20(Neon%2FSupabase)%2C%20admin%20login%20password%2C%20and%20random%20signing%20secret&project-name=deckpulse&repository-name=deckpulse">
    <img src="https://vercel.com/button" alt="Deploy with Vercel" />
  </a>
</p>

![DeckPulse Tracking & Forward Detection](docs/screenshots/tracking-dashboard.jpg)
![DeckPulse Review Studio & Inline HTML Editor](docs/screenshots/review-studio.jpg)

---

## Tính năng chính (Features)

1. **Upload 1 file `.html` → Có link gửi ngay (`/p/<slug>`)**
   - Kéo thả 1 file HTML (≤ 4 MB), tự động lấy `<title>` và sinh URL slug không dấu.
   - Tự động gắn `<meta name="robots" content="noindex,nofollow">` và HTTP header `X-Robots-Tag: noindex, nofollow` để Google không index báo giá hay nội dung pitch.
   - Up lại cùng slug sẽ cập nhật trực tiếp lên **đúng link cũ** (không còn cảnh gửi `Final_v3_chot.pdf`).

2. **Đo độ nóng & Phát hiện khách Forward (`?k=<code>`)**
   - Tạo link tracking riêng cho từng người nhận (gắn kênh Zalo, Email, Facebook, Họp) kèm sẵn **mẫu Email B2B**.
   - **Phát hiện Forward tự động:** Khi 1 link gửi 1 người nhưng được mở trên **≥ 2 thiết bị khác nhau**, hệ thống tự gắn nhãn **`↪ Đã chuyển tiếp`** và đẩy điểm **Heat Score (0–100: Rất nóng / Quan tâm / Đã mở / Chưa mở)**.
   - Đo **thời gian đọc thực** (chỉ tính khi tab đang mở và có tương tác trong 45s gần nhất), **% cuộn trang**, **mục đọc sâu nhất**, **lượt bấm tương tác / CTA / In PDF**, tự nhận diện nguồn mở từ **Zalo / Messenger / Email**.
   - **Bảo mật dữ liệu:** Không lưu địa chỉ IP gốc — mọi visitor ID và IP đều được hash một chiều SHA-256 trên server. Có nút **Tắt đếm lượt xem máy này** (`?me=1`) để team nội bộ mở xem không làm nhiễu số liệu.

3. **Review Studio — Sửa chữ trực tiếp & Ghim góp ý kiểu Figma (`/studio/<slug>`)**
   - **Sửa chữ trực tiếp (Inline WYSIWYG):** Bật chế độ sửa, click thẳng vào tiêu đề, đoạn văn, con số báo giá để chỉnh và bấm **Lưu lên link cũ** (tự động gỡ sạch markup của trình sửa trước khi lưu vào DB).
   - **Ghim góp ý (Pin) & Bôi đen trích dẫn (Quote):** Nhấn phím `C` để ghim comment vào bất kỳ khối nào, hoặc bôi đen đoạn chữ rồi gõ luôn để trích dẫn; hỗ trợ trả lời theo thread và đánh dấu *Đã xong*.
   - **Link Review cho khách/team (`/review/<token>`):** Tạo link duyệt có thời hạn (7–30 ngày), thu hồi bất cứ lúc nào, tuỳ chọn chỉ cho góp ý hoặc cho phép sửa chữ. Link gốc gửi khách vẫn hoàn toàn sạch.
   - **Vòng lặp AI (1-click Copy Prompt):** Copy toàn bộ góp ý đang mở (kèm CSS selector, tên mục và đoạn trích dẫn) để dán thẳng vào Claude / Cursor / Gemini sửa lại file HTML.

---

## Cách cài đặt miễn phí 0đ (Không cần thuê server)

### Cách 1: 1-Click Deploy lên Vercel + Neon/Supabase (Khuyên dùng — mất ~3 phút)

1. Tạo 1 database PostgreSQL miễn phí trên **[Neon.tech](https://neon.tech)** hoặc **[Supabase.com](https://supabase.com)** (gói Free 500 MB chứa thoải mái hàng trăm file HTML) và copy chuỗi kết nối `DATABASE_URL`.
2. Bấm nút **Deploy with Vercel** ở đầu trang.
3. Điền 3 biến môi trường:
   - `DATABASE_URL`: chuỗi PostgreSQL vừa copy.
   - `ADMIN_PASSWORD`: mật khẩu đăng nhập trang quản trị của bạn.
   - `APP_SECRET`: chuỗi ngẫu nhiên bất kỳ (khoảng 32 ký tự).
4. Bấm **Deploy**. Bảng dữ liệu trong PostgreSQL sẽ **tự động khởi tạo** ngay ở lần truy cập đầu tiên — không cần chạy lệnh SQL thủ công!
5. *(Tuỳ chọn)* Vào **Vercel → Settings → Domains** để gắn tên miền riêng miễn phí của Agency (vd: `pitch.tenagency.vn`).

> **Thử nhanh:** Trong thư mục `examples/proposal-nexa-coffee.html` có sẵn 1 file proposal mẫu — đăng nhập xong kéo thả file đó lên để test toàn bộ luồng Tracking, Forward và Review Studio ngay!

---

### Cách 2: Tự chạy trên VPS bằng Docker (1 lệnh)

```bash
git clone https://github.com/pmtri-prog/deckpulse.git
cd deckpulse
cp .env.example .env
# Mở .env sửa ADMIN_PASSWORD và APP_SECRET
docker compose up -d --build
```

Ứng dụng sẽ chạy tại `http://localhost:3000` (kèm sẵn PostgreSQL 16). Đặt sau Caddy hoặc Nginx để bật HTTPS với domain riêng.

---

### Cách 3: Chạy phát triển cục bộ (Local Dev)

Yêu cầu Node.js 20+ và một database PostgreSQL:

```bash
npm install
cp .env.example .env
# Điền DATABASE_URL và ADMIN_PASSWORD vào .env
npm run dev
```

Mở `http://localhost:3000`, đăng nhập bằng `ADMIN_PASSWORD`.

---

## Biến môi trường (Environment Variables)

| Biến | Bắt buộc | Mô tả |
|---|---|---|
| `DATABASE_URL` | Có | Chuỗi kết nối PostgreSQL (`postgres://...`). Cũng tự nhận `POSTGRES_URL`. |
| `ADMIN_PASSWORD` | Có | Mật khẩu đăng nhập vào Dashboard & Review Studio. |
| `APP_SECRET` | Khuyên dùng | Chuỗi bí mật ký cookie phiên đăng nhập & hash dữ liệu tracking. |
| `APP_ORIGIN` | Tuỳ chọn | Domain gốc (vd `https://pitch.agency.vn`). Tự động nhận diện trên Vercel nếu bỏ trống. |
| `BRAND_NAME` | Tuỳ chọn | Tên Agency hiển thị trên giao diện & tiêu đề email mẫu (mặc định: `DeckPulse`). |
| `BRAND_TAGLINE` | Tuỳ chọn | Dòng mô tả phụ trên thanh header. |
| `BRAND_SIGNATURE` | Tuỳ chọn | Chữ ký cuối email mẫu gửi khách. |
| `ADMIN_NAME` | Tuỳ chọn | Tên hiển thị mặc định khi bạn để lại góp ý trong Studio (mặc định: `Admin`). |

---

## Cấu trúc dự án

```text
├── db/schema.sql                 # Schema PostgreSQL 5 bảng (tự động bootstrap khi chạy)
├── examples/                     # File HTML proposal mẫu để upload test ngay
├── public/t.js                   # Script tracking 1st-party siêu nhẹ, zero-dependency
└── src/
    ├── app/
    │   ├── page.tsx              # Dashboard: KPI, Upload HTML, Link Builder, Forward Table
    │   ├── login/page.tsx        # Đăng nhập quản trị
    │   ├── p/[slug]/route.ts     # Render công khai file HTML đã upload
    │   ├── studio/[slug]/        # Review Studio & Sửa chữ trực tiếp (Admin)
    │   ├── review/[token]/       # Review Studio bảo mật cho khách/team (Guest)
    │   └── api/                  # API endpoints (beacons, pages, links, comments, share)
    ├── components/               # UI components (Upload, LinkBuilder, ReviewStudio...)
    └── lib/                      # DB, Auth, Tracking/Heat Score, Review DOM helpers
```

---

## License

MIT — thoải mái sử dụng, tuỳ biến white-label cho Agency hoặc mở rộng thêm tính năng.
