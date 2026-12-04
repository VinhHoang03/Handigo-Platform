const diamondRules = [
  ['Giá cố định dưới 150.000 ₫', '10 kim cương'],
  ['Giá cố định từ 150.000 ₫ đến dưới 250.000 ₫', '15 kim cương'],
  ['Giá cố định từ 250.000 ₫ trở lên', '20 kim cương'],
  ['Đơn cần báo giá', '10 kim cương'],
];

export function RewardPolicy() {
  return (
    <details className="border-t border-outline-variant/40 pt-5">
      <summary className="cursor-pointer font-bold text-primary">Chính sách thưởng</summary>
      <div className="mt-3 space-y-3 text-sm text-on-surface-variant">
        <dl className="divide-y divide-outline-variant/30">
          {diamondRules.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-2">
              <dt>{label}</dt>
              <dd className="shrink-0 font-semibold text-on-surface">{value}</dd>
            </div>
          ))}
        </dl>
        <p>Mỗi đơn được tính một lần sau khi hoàn thành và xác nhận thanh toán. Đơn giá cố định tính theo giá dịch vụ đã chốt trước khi trừ voucher.</p>
        <p>Trong tuần, thợ cần đạt cả ba điều kiện: hoàn thành ít nhất 90% số đơn, hủy tối đa 10% số đơn và có điểm đánh giá trung bình từ 4,8 sao.</p>
        <p>Tỷ lệ tính trên các đơn hoàn thành và đơn do thợ hủy trong tuần. Điểm sao tính theo đánh giá khách gửi trong tuần. Tuần chưa có đánh giá chưa đủ điều kiện.</p>
        <p>Tuần tính từ 00:00 thứ Hai đến trước 00:00 thứ Hai kế tiếp theo giờ Việt Nam. Khi chốt tuần, tiền từ các mốc đã đạt được cộng dồn và chuyển vào Ví Handigo nếu đủ điều kiện. Tuần mới bắt đầu với 0 kim cương.</p>
      </div>
    </details>
  );
}
