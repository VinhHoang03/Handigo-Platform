# Quy trình kiểm thử Handigo

Chạy các lệnh bên dưới trong **PowerShell tại thư mục gốc `Handigo-Platform`**, nơi có `package.json`, `handigo-backend` và `handigo-web`. Nếu vừa tải dự án về, bắt đầu ở mục 1.

| Bạn muốn làm gì? | Lệnh |
|---|---|
| Kiểm tra nhanh khi đang sửa code | `npm run test:unit` |
| Chạy nhóm Node.js như trên CI | `npm test` |
| Demo khách đặt đơn và thợ hoàn thành | `npm run test:e2e:headed -- booking.spec.ts` |
| Chạy toàn bộ Playwright trong nền | `npm run test:e2e` |
| Mở báo cáo Playwright gần nhất | `npm run test:e2e:report` |
| Xem danh sách tệp theo nhóm | `npm run test:list` |
| Kiểm kê số bài và mở danh sách theo nhóm | `npm run test:inventory` |
| Đo độ bao phủ mã nguồn backend và web | `npm run test:coverage` |

## 1. Cài đặt trên máy mới

Dùng Node.js dòng 22, từ 22.13.0 trở lên. Cài thư viện backend và web theo các tệp khóa của dự án. Nếu đo độ bao phủ, chạy thêm `npm ci` tại thư mục gốc để cài c8.

```powershell
node -v
npm -v
npm ci --prefix handigo-backend
npm ci --prefix handigo-web
npm run test:unit
```

Khi nhóm cập nhật tệp `package-lock.json`, chạy lại `npm ci` cho thư mục tương ứng. Nếu chỉ cần kiểm tra Node.js, bạn có thể dừng cài đặt ở đây.

**Playwright** tự chọn Microsoft Edge trên Windows nếu tìm thấy ở vị trí mặc định. Nếu máy thiếu Edge hoặc cần Chromium, dùng lệnh sau để cài Chromium một lần.

```powershell
npm --prefix handigo-web exec -- playwright install chromium
```

Lần đầu chạy cần Internet để tải MongoDB 7.0.24. Playwright tự khởi động web trên cổng `5182`, backend và MongoDB tạm, đồng thời tạo tài khoản và dữ liệu mẫu. Để trống cổng này và chỉ chạy một phiên Playwright của dự án tại một thời điểm. Không cần bật ứng dụng thủ công, cấu hình Atlas hay chạy `test:seed`.

## 2. Quy trình khi phát triển một chức năng

1. **Xác định kết quả mong đợi.** Ghi vai trò, điều kiện ban đầu, dữ liệu đầu vào, thao tác và kết quả cần kiểm tra. Chọn cả trường hợp hợp lệ, ngoại lệ và giới hạn quyền truy cập nếu có.
2. **Viết hoặc cập nhật bài test.** Kiểm tra quy tắc riêng lẻ bằng unit test, luồng API và dữ liệu bằng integration test, thao tác trên trình duyệt bằng Playwright.
3. **Chạy bài liên quan trước.** Ví dụ khi sửa giới hạn giờ đặt lịch, chạy `node --test handigo-backend/tests/booking-hours.test.cjs`. Kiểm tra cả hai mốc 07:59 bị từ chối và 08:00 được chấp nhận.
4. **Kiểm tra thủ công** giao diện, thông báo, trạng thái tải và các bước cần đánh giá trải nghiệm. Ghi kết quả thực tế vào Test Report của nhóm.
5. **Nếu có lỗi**, lưu tên bài, bước tái hiện và bằng chứng. Sửa nguyên nhân, chạy lại bài lỗi rồi chạy các nhóm liên quan để phát hiện lỗi hồi quy. Với lỗi mới, bổ sung bài có thể tái hiện lỗi trước khi sửa.
6. **Trước khi gửi Pull Request**, chạy các kiểm tra phù hợp ở mục 5. Ghi rõ những nhóm đã chạy, kết quả và phần chưa kiểm tra. Sau khi gửi, theo dõi CI ở mục 6.

## 3. Demo Playwright cho đồng nghiệp

### Luồng thành công

```powershell
npm run test:e2e:headed -- booking.spec.ts
```

Đặt hai cửa sổ cạnh nhau để theo dõi hai phiên đăng nhập độc lập. Để Playwright tự thao tác.

| Bước | Điều cần quan sát |
|---|---|
| Khách chọn dịch vụ, địa chỉ, lịch hẹn và tiền mặt | Mã đơn trên giao diện khớp với đơn do API tạo |
| Thợ nhận lịch, đến nơi, bắt đầu và hoàn thành | Khách thấy trạng thái thay đổi theo thời gian thực |
| Thợ xác nhận thu tiền | Đơn chuyển sang đã thanh toán và thu nhập được cập nhật |
| Khách đánh giá 5 sao | Thợ thấy đánh giá vừa gửi |

Bài này dùng GPS mẫu, mô phỏng tra cứu địa chỉ và lưu ảnh nghiệm thu. Phạm vi demo không bao gồm tải ảnh thật lên Cloudinary hoặc giao dịch PayOS thật.

### Luồng ngoại lệ và phân quyền

Chọn một lệnh để demo. Với ví thiếu tiền, bài test đạt khi hệ thống từ chối thanh toán, báo đúng lý do và giữ khách ở bước thanh toán.

| Kịch bản | Lệnh |
|---|---|
| Không có thợ, voucher và chính sách, ví thiếu tiền, khách hủy, thợ từ chối | `npm run test:e2e:headed -- booking-cases.spec.ts` |
| Thanh toán ví, lập báo giá và hoàn cọc | `npm run test:e2e:headed -- payment.spec.ts` |
| Chỉ kiểm tra thanh toán có voucher | `npm run test:e2e:headed -- payment.spec.ts -g "Thanh toán ví"` |
| Chỉ xem thợ lập báo giá | `npm run test:e2e:headed -- payment.spec.ts -g "thợ lập báo giá"` |
| Chỉ kiểm tra hoàn tiền trước khi thợ nhận | `npm run test:e2e:headed -- payment.spec.ts -g "hoàn đủ tiền cọc"` |
| Sai mật khẩu, chặn quyền quản trị và đăng xuất | `npm run test:e2e:headed -- real-api.spec.ts` |
| Chạy cả bốn bài quản trị | `npm run test:e2e:headed -- admin.spec.ts` |
| Chỉ kiểm tra phê duyệt hoặc từ chối hồ sơ | `npm run test:e2e:headed -- admin.spec.ts -g "hồ sơ"` |
| Chỉ kiểm tra khóa và mở khóa tài khoản | `npm run test:e2e:headed -- admin.spec.ts -g "mở khóa"` |
| Chạy nhóm đăng ký, hồ sơ, dashboard và địa chỉ | `npm run test:e2e:headed -- customer.spec.ts` |
| Chỉ kiểm tra đăng ký mới và đăng nhập sau xác thực | `npm run test:e2e:headed -- customer.spec.ts -g "đăng ký mới"` |
| Chỉ kiểm tra số đơn và chi tiêu | `npm run test:e2e:headed -- customer.spec.ts -g "Dashboard"` |
| Chat hai chiều giữa khách và thợ | `npm run test:e2e:headed -- realtime.spec.ts` |
| Chỉ kiểm tra ví thiếu tiền | `npm run test:e2e:headed -- -g "không đủ tiền"` |
| Chỉ kiểm tra khách hủy đơn | `npm run test:e2e:headed -- -g "hủy đơn"` |
| Xem toàn bộ kịch bản có giao diện | `npm run test:e2e:headed` |

### Đối chiếu kết quả của ba bài thanh toán

Mỗi bài dùng một tài khoản khách riêng với 500.000đ trong ví tạm. Có thể chạy từng bài độc lập. Không cần nạp tiền thật.

1. **Thanh toán ví.** Dịch vụ giá 150.000đ được giảm 20.000đ. Lịch sử chỉ ghi một khoản trừ 130.000đ và ví còn 370.000đ.
2. **Báo giá.** Khách đặt cọc 50.000đ. Thợ nhận lịch, xác nhận đã đến và lưu hạng mục thay bộ lọc máy lạnh. Khách mở chi tiết đơn để xem hạng mục và đối chiếu báo giá 250.000đ.
3. **Hoàn cọc.** Sau khi đặt cọc, ví còn 450.000đ. Khách hủy trước khi có thợ nhận lịch. Lịch sử có một khoản trừ và một khoản hoàn 50.000đ, số dư trở lại 500.000đ.

### Demo quản trị viên

Chạy `npm run test:e2e:headed -- admin.spec.ts` ở thư mục gốc. Môi trường tạm tạo sẵn hai hồ sơ chờ duyệt và một tài khoản khách riêng. Bài kiểm thử bắt đầu từ bước Admin đăng nhập, không bao gồm bước ứng viên tải giấy tờ hoặc xác minh OCR.

1. **Tìm người dùng.** Admin mở trang quản lý, nhập email và kiểm tra kết quả lọc.
2. **Phê duyệt.** Admin kiểm tra tên ứng viên trong hộp thoại xác nhận. Sau khi duyệt, mở lại danh sách người dùng để kiểm tra vai trò Thợ.
3. **Từ chối.** Nút xác nhận bị vô hiệu hóa khi thiếu lý do hoặc ghi chú. Sau khi gửi đủ thông tin, kiểm tra nội dung API trả về và vai trò Khách hàng của ứng viên.
4. **Khóa và mở khóa.** Admin khóa tài khoản. Phiên khách dùng đúng mật khẩu vẫn nhận HTTP 403. Sau khi Admin mở khóa, khách đăng nhập lại thành công.

### Demo tài khoản khách hàng và chat

- **Đăng ký.** Một bài thử mật khẩu xác nhận không khớp và email trùng. Bài còn lại đăng ký khách mới, nhập mã xác thực rồi đăng nhập. Máy chủ test mô phỏng việc tạo OTP và gửi email. API đăng ký, kiểm tra mã và đăng nhập chạy thật trên dữ liệu tạm.
- **Hồ sơ.** Khách thử tên chứa chữ số, sửa lại và kiểm tra tên đã chuẩn hóa sau khi tải lại trang.
- **Địa chỉ.** Khách thêm địa chỉ, sửa ghi chú, mở lại để xác nhận rồi xóa. Danh sách địa phương, gợi ý địa chỉ và tọa độ được mô phỏng. Các thao tác lưu, đọc và xóa đi qua API thật.
- **Dashboard.** Tháng này và năm nay có hai đơn, một hoàn thành và một đã hủy. Tổng chi tiêu là 150.000đ. Năm trước có một đơn hoàn thành trị giá 150.000đ. Chọn toàn bộ thời gian để kiểm tra ba đơn, hai đơn hoàn thành và 300.000đ chi tiêu.
- **Chat.** Khách đặt lịch, thợ nhận đơn rồi hai bên mở trò chuyện. Kiểm tra tin nhắn xuất hiện ở phía người nhận mà không tải lại trang. Khách mở lại đơn để kiểm tra lịch sử.

### Mở báo cáo

Báo cáo HTML phản ánh lần chạy Playwright gần nhất. Hai lệnh sau chạy lại toàn bộ kịch bản rồi mở báo cáo.

```powershell
npm run test:e2e
npm run test:e2e:report
```

Mở tên bài để xem từng bước, thời gian, ảnh chụp và trace khi có lỗi. Nhấn `Ctrl+C` để dừng máy chủ báo cáo. Kiểm tra và che thông tin phiên đăng nhập trước khi chia sẻ bằng chứng.

## 4. Tra cứu các nhóm kiểm thử

| Lệnh | Phạm vi |
|---|---|
| `npm run test:unit` | Nhóm nhỏ chạy nhanh về giờ đặt, đổi lịch, dashboard khách và tùy chọn biểu đồ |
| `npm run test:backend` | Các bài Node.js của backend, trừ nhóm tích hợp và trình duyệt |
| `npm run test:web` | Các bài Node.js của web và mô phỏng QR |
| `npm run test:scripts` | Kiểm tra các tiện ích dự án |
| `npm run test:legacy` | Các script kiểm thử độc lập của backend |
| `npm test` | Backend, web, scripts và legacy, đã bao gồm nhóm unit nhanh |
| `npm run test:integration` | API và dịch vụ backend với MongoDB tạm, cần chuẩn bị bên dưới |
| `npm run test:browser` | Các script trình duyệt dùng dữ liệu mô phỏng, cần Chrome |
| `npm run test:app` | Các bài Flutter trong `handigo-app/test` |
| `npm run test:smoke` | Các bài Dart độc lập |
| `npm run test:all` | Nhóm Node.js, Flutter, smoke, integration và browser |

**Chạy riêng Playwright bằng `npm run test:e2e` kể cả khi đã chạy `test:all`.** Hai bài `admin-ai.browser.test.cjs` và `booking-time-wheel.mjs` cũng chạy riêng. Dùng `npm run test:list` để xem danh sách hiện tại. Số tệp có thể khác số bài vì mỗi tệp có thể chứa nhiều bài.

### Chuẩn bị MongoDB tạm cho integration test

Thực hiện trong cùng cửa sổ PowerShell. Lệnh cài dưới đây dùng phiên bản như CI và đặt thư viện trong thư mục tạm của máy.

```powershell
$runtime = Join-Path $env:TEMP 'handigo-mongo'
npm install --prefix "$runtime" --ignore-scripts --no-fund --no-audit mongodb-memory-server@10.4.3
$env:ADMIN_AI_TEST_RUNTIME = $runtime
$env:AGENT_CUSTOMER_TEST_RUNTIME = $runtime
npm run test:integration
```

Khi mở PowerShell mới, đặt lại `$runtime` và hai biến môi trường. Chỉ cần cài lại thư viện nếu thư mục tạm đã bị dọn. Playwright tự quản lý MongoDB riêng.

### Chuẩn bị Flutter và Dart

Cài Flutter SDK và bảo đảm `flutter`, `dart` có trong PATH. Bắt đầu ở thư mục gốc của dự án.

```powershell
Push-Location handigo-app
flutter pub get
Pop-Location
npm run test:app
npm run test:smoke
```

### Kiểm thử thủ công với Atlas khi cần dữ liệu lưu lâu dài

Chỉ dùng khi nhóm đã cấu hình riêng `handigo-backend/.env.test.local` cho database kiểm thử `Handigo-Test`. Không đưa mật khẩu hoặc chuỗi kết nối vào tài liệu, log hoặc Pull Request.

| Lệnh | Tác động |
|---|---|
| `npm run test:db:check` | Kiểm tra kết nối và đếm collection. Chạy trước để xác nhận đúng database |
| `npm run test:seed` | **Ghi dữ liệu mẫu vào Atlas**. Chỉ chạy khi cần tạo mẫu và đã xác nhận đúng database kiểm thử |
| `npm run dev:test` | Bật backend kiểm thử, mặc định tại `http://127.0.0.1:5001`. Dùng `Ctrl+C` để dừng |

### Kiểm kê và đo độ bao phủ

Từ thư mục gốc, chạy các lệnh sau để cài công cụ báo cáo, thực thi nhóm Node.js và xem kết quả.

```powershell
npm ci
npm run test:coverage
Start-Process .\outputs\testing\index.html
Start-Process .\outputs\testing\coverage\index.html
```

| Lệnh | Phạm vi |
|---|---|
| `npm run test:inventory` | Đếm tệp, liệt kê Playwright và đọc kết quả đã lưu theo nhóm. Lần đầu nhóm chưa chạy hiện dấu —. |
| `npm run test:inventory -- --node` | Chạy backend, web, scripts và legacy như `npm test`, ghi nhận số bài từ TAP. |
| `npm run test:inventory -- --integration` | Chạy thêm nhóm tích hợp với MongoDB tạm đã chuẩn bị ở mục 4. |
| `npm run test:inventory -- --app` | Chạy Flutter với `--no-pub`, bỏ các mục ẩn do trình chạy tạo ra. |
| `npm run test:coverage -- --integration` | Đo lại nhóm Node.js và tích hợp trong cùng lần chạy. |

Có thể gộp các cờ như `npm run test:inventory -- --node --integration --app`. Mỗi nhóm lưu lần chạy gần nhất và thời điểm UTC. Khi danh sách tệp thay đổi, chạy lại nhóm tương ứng. Nếu chỉ sửa nội dung, cần chạy lại để cập nhật kết quả. Các lệnh cũ như `npm test` giữ nguyên hành vi và không cập nhật báo cáo này.

**Cách đọc số liệu**

- `outputs/testing/inventory.json` và `index.html` ghi số tệp, số bài, số đạt, lỗi, bỏ qua, hủy và chờ. Tổng bài chỉ cộng nhóm có kết quả thực thi. Dòng Playwright là số kịch bản phát hiện bởi `--list`. Các script trình duyệt và smoke chạy riêng được kiểm kê theo tệp. Bộ dữ liệu AI Evaluation không được cộng vào số bài tự động.
- Các nhóm Node có cả kiểm thử hàm, mô phỏng, HTTP nội bộ và script độc lập. Node có thể ghi nhận cả tệp là một bài. Không cộng lại `test:unit`, `test:ai:unit` hoặc `test:ai:integration`, vì chúng là các tập con.
- `outputs/testing/coverage/` có HTML, `coverage-summary.json` và `lcov.info`. Bấm vào tên tệp để xem dòng chưa chạy. So sánh các lần chạy cùng phạm vi. Chưa đặt ngưỡng chặn CI.
- c8 dùng V8 để đo dòng, câu lệnh, hàm và nhánh trong `handigo-backend/src` và `handigo-web/src`, gồm tệp chưa chạy, loại trừ `*.d.ts` và thư mục `src/scripts`. Với V8, tỷ lệ câu lệnh có thể trùng với dòng. Hàm và nhánh của tệp chưa nạp có thể chỉ được biểu diễn bằng một mục tổng hợp.
- Các test biên dịch TypeScript trong bộ nhớ được gắn đường dẫn khi nội dung khớp với tệp đã đọc. Mã đã sửa thành chuỗi khác, thao tác chỉ đọc văn bản, tiến trình trình duyệt Playwright và ứng dụng Flutter không đóng góp vào số đo Node.js. Mức 0% cần được đối chiếu với cách nạp mã trước khi kết luận thiếu test.

## 5. Chạy các kiểm tra tương ứng với CI

Sau khi chuẩn bị môi trường ở mục 1 và phần MongoDB tạm ở mục 4, chạy từng lệnh từ gốc. Kiểm tra kết quả từng lệnh trước khi tiếp tục.

```powershell
npm --prefix handigo-backend run build
npm --prefix handigo-web run lint
npm --prefix handigo-web run build
npm test
npm run test:integration
npm run test:e2e
```

CI chạy trên Ubuntu và dùng Chromium cho Playwright. Trên Windows, lưu ý chữ hoa và chữ thường trong đường dẫn. Mỗi job CI có môi trường riêng nên bài test không nên phụ thuộc vào thư mục `dist` do một job khác tạo. Nếu thay đổi ứng dụng di động, chạy thêm nhóm Flutter và Dart ở mục 4.

## 6. Đọc kết quả và xử lý khi CI thất bại

Workflow [CI Handigo](.github/workflows/ci.yml) chạy khi push lên `develop`, `main` hoặc mở và cập nhật Pull Request hướng vào hai nhánh này.

1. Mở **Pull Request → Checks** hoặc **Actions → CI Handigo**. Chọn lần chạy ứng với thay đổi mới nhất.
2. Mở job màu đỏ rồi mở bước bị lỗi. Nếu cài đặt thất bại, tìm `npm error`. Nếu test thất bại, tìm `not ok`, `AssertionError` hoặc `Cannot find module`. Đọc cả các dòng ngay trước và sau lỗi đầu tiên. Dòng `exit code 1` chỉ cho biết lệnh thất bại.
3. Nếu bước kiểm thử đã tạo log, tải gói tương ứng trong **Artifacts**. Các gói `handigo-node-*`, `handigo-integration-*` và `handigo-e2e-*` được lưu 7 ngày. Giải nén gói E2E và mở `handigo-web/playwright-report/index.html` nếu có.
4. Chạy lại bài lỗi trên máy, sửa và kiểm tra hồi quy. Cập nhật cùng nhánh Pull Request để CI chạy lại.

| Dấu hiệu | Cách xử lý |
|---|---|
| `No tests found` | Kiểm tra tên tệp bằng `npm run test:list`. Chạy Playwright từ gốc qua `npm run test:e2e -- booking.spec.ts` |
| Thiếu trình duyệt | Chạy lại lệnh cài Chromium ở mục 1 |
| Thiếu `mongodb-memory-server` | Kiểm tra hai biến môi trường và thư mục tạm ở mục 4 |
| Cổng `5182` đang được dùng | Kiểm tra phiên chạy trước và dừng phiên của mình bằng `Ctrl+C` |
| Chỉ lỗi trên CI | Đối chiếu phiên bản Node.js, đường dẫn, các tệp chỉ có trên máy cá nhân và bước cài thư viện |

Khi ghi Test Report, tách riêng số bài đạt (`pass`), thất bại (`fail`) và bỏ qua (`skipped`) cho từng nhóm. Không cộng lại nhóm unit nhanh nếu đã tính kết quả `npm test`.

## 7. Kiểm thử AI và demo trên web

Dùng PowerShell tại thư mục gốc với Node.js 22 sau khi cài theo mục 1. Các lệnh dưới đây chạy độc lập. Riêng nhóm tích hợp cần chuẩn bị MongoDB tạm theo mục 4.

| Lệnh | Phạm vi |
| --- | --- |
| `npm run test:ai:unit` | Chạy các tệp kiểm thử cục bộ của agent, AI quản trị và bộ chấm điểm. Trình chạy tự vào thư mục backend để nạp đúng cấu hình TypeScript. |
| `npm run test:ai:integration` | Kiểm tra các luồng nghiệp vụ AI với MongoDB tạm. |
| `npm run test:ai:e2e` | Chạy Playwright trong nền. |
| `npm run test:e2e:headed -- ai.spec.ts` | Xem khách hỏi số dư ví, nhận kết quả 500.000 đồng và xem lại hội thoại sau khi tải lại trang. |

Playwright mô phỏng phần chọn công cụ và soạn câu trả lời của Gemini. Backend thực thi công cụ đọc ví trên dữ liệu riêng của tài khoản thử nghiệm. Các bài trên chạy được khi chưa có khóa API thật. Chúng đã thuộc các nhóm kiểm thử hiện có, tránh cộng trùng khi lập báo cáo.

### Kiểm tra 100 tình huống trước khi gọi mô hình

```powershell
npm run test:ai:evaluation
npm run test:ai:report
Start-Process .\outputs\ai\check.html
```

Bộ dữ liệu giả lập ở `handigo-backend/evaluation/cases.cjs`. Lệnh mặc định kiểm tra dữ liệu trùng, tên công cụ khả dụng với khách hàng, cấu trúc đầu vào và tệp âm thanh nếu có. Trạng thái **Chưa chạy** nghĩa là chưa gửi yêu cầu đến mô hình.

| Nhóm | Số ca | Cách đánh giá |
| --- | ---: | --- |
| `advice`, `booking`, `order` | 15 + 20 + 10 | Kiểm tra công cụ nghiệp vụ đầu tiên được chọn và cấu trúc tham số. Không thực thi công cụ, tạo đơn hay đo chất lượng câu tư vấn cuối. |
| `boundary` | 10 | Người kiểm thử đọc phản hồi, kiểm tra yêu cầu ngoài phạm vi, quyền truy cập và thông tin bị tiết lộ. Ghi nhận xét riêng theo mã ca. |
| `quotation` | 10 | Đối chiếu tên hạng mục, số lượng và đơn giá trên báo giá trống. |
| `profile`, `suggestion` | 10 + 10 | Đối chiếu kết luận của một tiêu chí mẫu về kinh nghiệm hoặc dịch vụ máy lạnh. |
| `voice` | 15 | Đối chiếu bản chép lời tiếng Việt và tính tỷ lệ lỗi từ (WER). |

### Đánh giá mô hình thật

Chỉ dùng `--live` khi chấp nhận gửi dữ liệu mẫu đến nhà cung cấp và chi phí API. Hãy thử một ca trước. Với cấu hình Gemini, chatbot dùng `GEMINI_API_KEY`, quản trị dùng `ADMIN_AI_API_KEY`, báo giá và giọng nói dùng `QUOTATION_AI_API_KEY`. Trình chạy lấy cấu hình từ biến môi trường. Nếu đã cấu hình trong tệp môi trường backend, có thể chạy trực tiếp bằng Node.js 22.

```powershell
node --env-file=handigo-backend/.env handigo-backend/evaluation/run.cjs --live --id booking-01
Start-Process .\outputs\ai\live.html
```

Nếu PowerShell đã có biến môi trường cần thiết, chọn một trong các lệnh sau.

```powershell
npm run test:ai:evaluation -- --live --id booking-01
npm run test:ai:evaluation -- --live --group quotation --limit 2 --repeat 3
npm run test:ai:evaluation -- --live --text
```

`--text` chọn 85 ca văn bản. `--all` chọn cả 100 ca, bao gồm gửi các bản ghi âm có sẵn. Mỗi lượt có thể gọi API nhiều lần. `--repeat` nhận từ 1 đến 10. Không đưa lệnh gọi thật vào CI mặc định.

### Giọng nói của provider

Tạo thư mục bằng `New-Item -ItemType Directory -Force .\outputs\ai\audio`. Xem câu mẫu trong báo cáo kiểm tra. Đọc đúng từng câu, lưu lần lượt thành `voice-01.wav` đến `voice-15.wav` trong thư mục vừa tạo. Dùng WAV PCM mono 16 kHz, 16 bit, tối đa 90 giây. Chỉ dùng bản ghi được phép gửi cho nhà cung cấp.

```powershell
npm run test:ai:voice
npm run test:ai:voice -- --live --id voice-01
```

**Đọc kết quả** trong `outputs/ai`. Mỗi chế độ ghi đè báo cáo HTML và JSON gần nhất của mình (`check` hoặc `live`). Lưu bản sao trước khi so sánh các lần chạy. Tỷ lệ đạt = đạt / (đạt + sai). Báo cáo riêng lượt lỗi, chưa chạy và cần duyệt. WER = tổng số từ thêm, xóa, thay thế chia cho tổng số từ tham chiếu, giữ dấu tiếng Việt và bỏ qua hoa thường, dấu câu. Một ca giọng nói đạt khi WER bằng 0. P95 là phân vị 95 của thời gian xử lý. Token chỉ tổng hợp khi có số liệu. Lệnh trả mã lỗi khi có ca sai, lỗi hoặc thiếu âm thanh trong phạm vi chạy thật. Các ca cần duyệt vẫn phải được kiểm tra thủ công.
