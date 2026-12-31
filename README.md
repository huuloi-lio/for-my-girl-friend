# A New Year, A New Wish

Một website quà Tết tối giản, mang tính nghệ thuật và cảm xúc — nơi từng lời chúc được dệt nên từ hàng nghìn hạt sáng trong không gian 3D giả lập trên nền đen tuyền `#050505`.

## Điểm nổi bật

- **Màn hình mở đầu — The First Particle**: Một hạt sáng trắng nhỏ xuất hiện giữa bóng tối sau 1 giây, dao động, sáng dần rồi bùng nổ thành hàng nghìn hạt bụi sao.
- **Particle Typography thực tế bằng Canvas 2D**: Mỗi câu chúc tiếng Việt (giữ sắc nét từng dấu thanh) được lấy mẫu trực tiếp từ font *Cormorant Garamond* và *Manrope* sang tọa độ hạt 3D, hội tụ, rung động nhẹ, tương tác theo con trỏ/ngón tay, rồi tan rã thành vệt sáng mờ (motion blur).
- **Tối ưu hiệu suất & Responsive**: Tự động điều chỉnh số lượng hạt theo thiết bị và dùng pre-rendered radial glow sprites thay vì `shadowBlur` nặng để đạt chuyển động mượt mà trên cả điện thoại và máy tính.
- **Nhạc piano Web Audio API**: Nhạc piano lãng mạn nhẹ nhàng được tổng hợp trực tiếp trong trình duyệt (kèm stereo hall reverb và tiếng chuông mảnh khi hạt hội tụ), không cần tải file MP3 bên ngoài, tránh lỗi 404 và tự động phát sau tương tác đầu tiên.
- **Sẵn sàng deploy lên Vercel**: Cấu hình sẵn `vercel.json` với SPA rewrite và cache header cho `dist`.

## Chỉnh sửa nội dung lời chúc

Toàn bộ lời chúc, tiêu đề kết thúc và bức thư cá nhân nằm tại một file duy nhất:

```
src/data/wishes.ts
```

Chỉnh sửa các biến:
- `WISHES`: Mảng các câu chúc (có thể dùng `\n` để ngắt dòng, tùy chỉnh `holdMs`, `fontStyle`, `italic`, `scale`, `dissolveForce`).
- `FINALE`: Dòng chữ lớn (`HAPPY\nNEW YEAR`), phụ đề và nhãn nút bấm.
- `PERSONAL_LETTER`: Toàn bộ nội dung bức thư khi nhấn `[ A LITTLE MESSAGE FOR YOU ]`.

## Cấu trúc thư mục

```text
├── index.html                  # Entry HTML, meta SEO & Google Fonts hỗ trợ tiếng Việt
├── package.json                # Dependencies và script build/dev/lint
├── tsconfig.json               # Cấu hình TypeScript
├── vite.config.ts              # Cấu hình Vite + Tailwind v4
├── vercel.json                 # Cấu hình build & SPA rewrite cho Vercel
└── src/
    ├── main.tsx                # React root entry point
    ├── index.css               # Design tokens & keyframes chuyển động tinh tế
    ├── App.tsx                 # Điều phối full-screen canvas, âm thanh & UI tối giản
    ├── data/
    │   └── wishes.ts           # Dữ liệu lời chúc & bức thư (dễ chỉnh sửa)
    ├── engine/
    │   └── particleEngine.ts   # Engine particle typography 3D & hiệu ứng ánh sáng
    ├── audio/
    │   └── pianoEngine.ts      # Bộ tổng hợp nhạc piano lãng mạn & chuông hội tụ
    └── components/
        └── LetterModal.tsx     # Bức thư tối giản mở ra ở màn hình kết thúc
```

## Chạy thử trên máy

```bash
npm install
npm run dev
```

Build bản production:

```bash
npm run build
npm run preview
```

## Hướng dẫn deploy lên Vercel

1. Đẩy toàn bộ mã nguồn dự án lên một repository GitHub (không cần biến môi trường hay API key).
2. Truy cập [vercel.com](https://vercel.com) → chọn **Add New…** → **Project**.
3. Kết nối và chọn repository GitHub vừa tạo.
4. Kiểm tra các thiết lập (Vercel sẽ tự nhận từ `vercel.json`):
   - **Framework Preset**: `Vite`
   - **Install Command**: Để mặc định (tương thích cả `bun` qua `bun.lock` và `npm install` không lỗi `ERESOLVE`)
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
   - **Environment Variables**: Không cần thiết lập.
5. Nhấn **Deploy** và chờ Vercel build hoàn tất.
6. Mọi đường dẫn con và thao tác tải lại trang (F5) đều hoạt động ổn định nhờ rewrite rule trong `vercel.json`.
