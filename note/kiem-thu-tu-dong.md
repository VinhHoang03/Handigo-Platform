# Cách chạy từng bài kiểm thử Handigo

Dùng Node.js 22. Dữ liệu đã có sẵn trong các tệp test. Terminal in đầu vào, kết quả thực tế và kết quả mong đợi. Khi chạy đạt, terminal hiện `fail 0`.

## Backend

Từ thư mục gốc dự án, chạy `cd handigo-backend`, rồi chọn bài cần kiểm thử.

### 1. Giờ được phép đặt lịch

```powershell
node --test tests/booking-appointment-hours.test.cjs
```

- **Đầu vào** — `07:59`, `08:00`, `21:00`, `21:01` theo giờ Việt Nam và một giá trị ngày không hợp lệ.
- **Kết quả mong đợi** — `08:00` và `21:00` hợp lệ (`true`). Các trường hợp còn lại trả `false`.
- **Kết quả trên terminal** — Mỗi đầu vào có một dòng, ví dụ `08:00 | Thực tế: true | Mong đợi: true`. Dòng `pass 1` nghĩa là một bài kiểm thử đã đạt với cả năm đầu vào.

### 2. Dữ liệu tạo đơn

```powershell
node --test tests/order-create-validation.test.cjs
```

- **Đầu vào** — Dữ liệu đặt dịch vụ có địa chỉ và tùy chọn hợp lệ về định dạng. Thử số lượng `'2'` (chuỗi) và `0`.
- **Kết quả mong đợi** — `'2'` được đổi thành số `2`. Số lượng `0` bị từ chối tại `selectedOptions[0].quantity`.

### 3. Trùng lịch của thợ

```powershell
node --test tests/provider-schedule-conflict.test.cjs
```

- **Đầu vào** — Đơn đầu kết thúc `10:00`, cần 15 phút dự phòng và 20 phút di chuyển. Đơn sau cần 10 phút di chuyển, thử bắt đầu lúc `10:34` và `10:35`.
- **Kết quả mong đợi** — `10:34` còn trùng lịch (`true`). `10:35` đã đủ thời gian (`false`), kể cả khi truyền hai khung lịch theo thứ tự ngược lại.

### 4. Khoảng ngày của bộ lọc quản trị

```powershell
node --test tests/admin-operations-date-filter.test.cjs
```

- **Đầu vào** — Một khoảng chỉ gồm ngày `29/02/2024`, một ngày sai `30/02/2026` và một khoảng có ngày kết thúc trước ngày bắt đầu.
- **Kết quả mong đợi** — Ca hợp lệ lấy trọn ngày `29/02/2024` theo giờ Việt Nam. Hai ca sai trả `success: false`.

### 5. Tỷ lệ thay đổi số liệu giữa hai kỳ

```powershell
node --test tests/admin-metric-comparison.test.cjs
```

- **Đầu vào** — Số liệu tăng từ `10` lên `15`, và từ `0` lên `10`.
- **Kết quả mong đợi** — Ca đầu tăng `50%`. Ca sau trả `changePercent: null` vì kỳ trước bằng `0`.

## Frontend Web

Từ thư mục gốc dự án, chạy `cd handigo-web`, rồi chọn bài cần kiểm thử.

### 1. Giờ hẹn hợp lệ trên giao diện

```powershell
node --experimental-strip-types --test tests/booking-scheduled-hours.test.mjs
```

- **Đầu vào** — Các chuỗi `07:59`, `08:00`, `21:00`, `21:01` và `8:00`.
- **Kết quả mong đợi** — `08:00` và `21:00` hợp lệ. `07:59` và `21:01` nằm ngoài khung giờ. `8:00` sai định dạng `HH:mm`.

### 2. Giờ hẹn mặc định

```powershell
node --experimental-strip-types --test tests/booking-default-scheduled-time.test.mjs
```

- **Đầu vào** — Đồng hồ máy lần lượt là `07:59` và `21:01` ngày `17/01/2030`.
- **Kết quả mong đợi** — Lần đầu chọn `08:00 ngày 17/01`. Lần sau chọn `08:00 ngày 18/01`.

### 3. Ngày hiển thị đơn trên lịch thợ

```powershell
node --experimental-strip-types --test tests/provider-order-date.test.mjs
```

- **Đầu vào** — Đơn tạo ngày 15, dự kiến bắt đầu ngày 16 và hẹn ngày 17 tháng 1/2030.
- **Kết quả mong đợi** — Có đủ dữ liệu thì hiện ngày 17. Bỏ ngày hẹn thì hiện ngày 16. Bỏ cả giờ bắt đầu dự kiến thì hiện ngày 15.

### 4. Tháng mặc định trên trang tổng quan

```powershell
node --experimental-strip-types --test tests/admin-dashboard-month.test.mjs
```

- **Đầu vào** — `15/02/2024 lúc 00:00 UTC` và `31/12/2026 lúc 18:00 UTC`.
- **Kết quả mong đợi** — Lần lượt lấy `01–29/02/2024` và `01–31/01/2027`. Mốc thứ hai đã sang tháng 1 theo giờ Việt Nam.
