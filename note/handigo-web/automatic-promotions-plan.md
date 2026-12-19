# Kế hoạch áp dụng khuyến mãi tự động

## Mục tiêu

Admin tạo chương trình với mức giảm, lịch chạy và phạm vi rõ ràng. Khi chương trình được bật, đến giờ và còn lượt, hệ thống tự xét ưu đãi cho đơn mới đủ điều kiện. Phạm vi **Toàn hệ thống** bao gồm mọi dịch vụ khả dụng, kể cả dịch vụ được thêm sau khi tạo chương trình.

## Cơ chế hiện có

- API quản trị `/promotions` đã có tạo, sửa và xóa, với quyền `ADMIN`. Danh sách `serviceIds` rỗng đại diện cho phạm vi toàn hệ thống. Giao diện giữ mặc định tạm dừng và cần admin chủ động bật.
- Backend dùng `resolveAutomaticPromotion` khi xem trước giá và khi tạo đơn. Nếu nhiều chương trình cùng đủ điều kiện, backend chọn theo độ ưu tiên hiện có. Giá chốt và ưu đãi được lưu vào đơn, lượt áp dụng được ghi trong cùng giao dịch tạo đơn.
- Cho phép cộng dồn với mã giảm giá là tùy chọn trên chương trình. Mức giảm của dịch vụ báo giá được tính trên số tiền đặt dịch vụ hiện hành, tương ứng với phí cọc ở bước đặt ban đầu.

## Trình tự triển khai và nghiệm thu

1. Hoàn thiện thao tác quản trị. Nhập tên, mức giảm, thời gian và chọn phạm vi. Khi chọn dịch vụ riêng, yêu cầu ít nhất một dịch vụ. Các điều kiện như đơn tối thiểu, mức giảm tối đa, giới hạn lượt, ưu tiên và cộng dồn nằm trong phần thiết lập bổ sung.
2. Dùng dữ liệu thử trên môi trường kiểm thử để tạo một chương trình toàn hệ thống và một chương trình giới hạn theo dịch vụ. Kiểm tra giá xem trước và giá chốt trên web, mobile và luồng trợ lý đặt đơn. Đối chiếu cả dịch vụ giá cố định, dịch vụ báo giá, dịch vụ mới thêm và đơn có mã giảm giá.
3. Kiểm tra các trường hợp biên gồm trước giờ bắt đầu, hết hạn, hết lượt, tạm dừng và nhiều chương trình trùng thời gian. Khi giá thay đổi giữa xem trước và tạo đơn, khách cần thấy giá mới và xác nhận lại. Khi hai đơn tranh lượt cuối, số lượt đã dùng phải giữ đúng giới hạn.
4. Bật chương trình thật sau khi admin duyệt tên, ngân sách, phạm vi và thời gian. Theo dõi đơn đầu tiên và đối chiếu mức giảm với cấu hình. Khi cần dừng, chuyển trạng thái sang tạm dừng để các lần tính giá mới bỏ qua chương trình. Đơn đã chốt tiếp tục dùng dữ liệu ưu đãi lưu trên đơn theo nghiệp vụ hiện tại.
