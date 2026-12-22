// Dùng trong mongosh đã kết nối: use FixNow, rồi load("đường dẫn đến tệp này").
// Mặc định chỉ xem trước. Đặt globalThis.FIXNOW_APPLY = true trước khi load để ghi một lần.
async function updateFixNowCatalog() {
  const apply = globalThis.FIXNOW_APPLY === true;
  globalThis.FIXNOW_APPLY = false;
  if (db.getName() !== "FixNow") throw new Error("Hãy chọn cơ sở dữ liệu FixNow trước khi chạy.");

  const categoryUpdates = [
    ["6a316cfadbe9d7f4da84ad0c", "ong-nuoc", "2026-10-16T04:09:50.199Z", "Thiết bị cấp thoát nước gia đình",
      "Nhóm vòi nước, máy bơm và các thiết bị cấp thoát nước trong gia đình. Kỹ thuật viên kiểm tra vị trí xảy ra sự cố, thống nhất phương án và vật tư cần dùng trước khi sửa."],
    ["6a32bd29311d1698ee5a99d8", "dien-tu-nha-thong-minh", "2026-10-06T08:42:08.813Z", "Tivi, camera và thiết bị thông minh",
      "Nhóm tivi, camera an ninh và thiết bị điều khiển gia đình. Phạm vi gồm kiểm tra nguồn, kết nối, cài đặt và linh kiện theo từng thiết bị."],
    ["6a32bdf1311d1698ee5a99d9", "noi-that-do-go", "2026-10-30T11:25:04.344Z", "Giường, tủ và rèm cửa",
      "Nhóm đồ dùng trong nhà cần lắp ráp hoặc căn chỉnh tại chỗ. Kiểm tra kích thước, phụ kiện và tình trạng mặt bằng trước khi lắp."],
    ["6afc337060b55b0791b1d889", "danh-muc-demo", "2026-11-17T11:00:15.192Z", "Thiết bị mẫu nội bộ",
      "Danh mục dùng để thử hiển thị và kiểm tra biểu mẫu quản trị với dữ liệu mẫu."],
  ];

  const categoriesToAdd = [
    ["may-giat", "Máy giặt", "washing_machine", "Vệ sinh và bảo dưỡng máy giặt cửa trên hoặc cửa ngang tại nhà."],
    ["tu-lanh", "Tủ lạnh", "refrigerator", "Vệ sinh, kiểm tra và bảo dưỡng tủ lạnh gia đình theo tình trạng sử dụng."],
    ["may-say-quan-ao", "Máy sấy quần áo", "shirt", "Chăm sóc và kiểm tra máy sấy thông hơi, ngưng tụ hoặc bơm nhiệt."],
    ["may-rua-chen", "Máy rửa chén", "utensils", "Vệ sinh, kiểm tra kết nối nước và lắp đặt máy rửa chén gia đình."],
    ["binh-nong-lanh", "Bình nóng lạnh", "droplets", "Bảo dưỡng và lắp đặt bình nước nóng gia đình theo model và vị trí lắp."],
    ["bep-dien", "Bếp từ và bếp hồng ngoại", "cooking_pot", "Sửa chữa và vệ sinh bếp từ, bếp hồng ngoại để bàn hoặc lắp âm."],
    ["lo-vi-song", "Lò vi sóng", "microwave", "Kiểm tra lỗi vận hành và vệ sinh lò vi sóng gia đình."],
    ["may-loc-nuoc", "Máy lọc nước", "filter", "Kiểm tra rò nước, xử lý lỗi hoạt động và thay lõi đúng model."],
    ["may-hut-bui", "Máy hút bụi", "sparkles", "Vệ sinh và sửa chữa máy hút bụi gia đình theo dòng máy."],
    ["noi-com-dien", "Nồi cơm điện", "plug", "Kiểm tra sự cố nấu, giữ ấm và nguồn điện trên nồi cơm gia đình."],
    ["thiet-bi-chieu-sang", "Đèn và thiết bị chiếu sáng", "zap", "Kiểm tra đèn và hỗ trợ thay thế bóng hoặc lắp đèn theo thiết bị đã thống nhất."],
  ];

  // Chỉ chỉnh tên, mô tả và danh mục của các dịch vụ tắt trong bản xuất.
  const exportedBatch = "2026-10-06T08:42:09.014Z";
  const serviceUpdates = [
    ["6a32bee0311d1698ee5a99de", "may-say", exportedBatch, "Sửa máy sấy quần áo",
      "Kiểm tra máy sấy không nóng, quay yếu, mất nguồn hoặc sấy lâu khô. Kỹ thuật viên đối chiếu model và tình trạng bộ lọc, đường gió cùng bộ phận gia nhiệt để xác định hạng mục cần sửa.", "may-say-quan-ao"],
    ["6a32bf04311d1698ee5a99df", "may-rua-chen", exportedBatch, "Sửa máy rửa chén",
      "Kiểm tra lỗi không cấp hoặc thoát nước, rò nước, báo lỗi hoặc rửa còn bẩn. Phạm vi sửa được xác nhận sau khi kiểm tra bộ lọc, tay phun và kết nối nước.", "may-rua-chen"],
    ["6a32bf34311d1698ee5a99e0", "bong-den", exportedBatch, "Kiểm tra và thay bóng đèn trong nhà",
      "Kiểm tra bóng đèn không sáng hoặc nhấp nháy. Xác nhận kiểu đui, công suất và vị trí lắp trước khi thay bóng tương thích, sau đó thử bật tắt tại chỗ.", "thiet-bi-chieu-sang"],
    ["6a32bf5f311d1698ee5a99e1", "don-dep-nha-cua", exportedBatch, "Dọn dẹp nhà theo khu vực",
      "Thu gom rác, lau bụi, làm sạch sàn và bề mặt trong các phòng được thống nhất. Phạm vi phụ thuộc diện tích, đồ đạc và tình trạng thực tế."],
    ["6a32bfc5311d1698ee5a99e3", "binh-nong-lanh", exportedBatch, "Sửa bình nóng lạnh",
      "Kiểm tra bình chậm nóng, không nóng, rò nước hoặc ngắt bất thường. Kỹ thuật viên xác định nguyên nhân và báo phương án trước khi thay linh kiện.", "binh-nong-lanh"],
    ["6a32bfd7311d1698ee5a99e4", "cat-tia-hoa", exportedBatch, "Cắt tỉa cây hoa và cây cảnh",
      "Tỉa phần khô héo và tạo dáng cho cây nhỏ theo giống cây, kích thước và nhu cầu của khách. Thu gom cành lá sau khi hoàn tất."],
    ["6a32bfe9311d1698ee5a99e5", "diet-gian", exportedBatch, "Xử lý gián trong nhà",
      "Khảo sát nơi gián xuất hiện, nguồn thức ăn và điểm ẩn náu. Thống nhất khu vực xử lý và hướng dẫn khách bảo quản thực phẩm, theo dõi tái phát."],
    ["6a32bffc311d1698ee5a99e6", "diet-chuot", exportedBatch, "Kiểm soát chuột trong nhà",
      "Xác định dấu vết, đường di chuyển và điểm chuột có thể xâm nhập. Thống nhất biện pháp phù hợp với không gian sinh hoạt, trẻ nhỏ và vật nuôi."],
    ["6a32c00a311d1698ee5a99e7", "diet-kien-moi", exportedBatch, "Khảo sát và xử lý kiến, mối",
      "Xác định loại côn trùng và khu vực bị ảnh hưởng. Phương án xử lý được báo riêng theo tình trạng kiến hoặc mối và khả năng tiếp cận."],
    ["6a32c030311d1698ee5a99e8", "bon-cau", exportedBatch, "Sửa bồn cầu và bộ xả",
      "Kiểm tra bồn cầu xả yếu, chảy nước liên tục, rò tại két hoặc đầu nối. Thống nhất hạng mục sửa bộ xả hoặc xử lý thông tắc theo kết quả khảo sát."],
    ["6a32c037311d1698ee5a99e9", "may-bom", exportedBatch, "Kiểm tra và sửa máy bơm nước",
      "Kiểm tra máy bơm không chạy, lên nước yếu, phát tiếng ồn hoặc ngắt liên tục. Đối chiếu nguồn cấp, đường ống và loại bơm trước khi báo phương án."],
    ["6a32c079311d1698ee5a99eb", "chuyen-nha", exportedBatch, "Chuyển đồ gia đình giữa hai địa chỉ",
      "Khảo sát số lượng đồ, kích thước, điều kiện bốc xếp và quãng đường. Phạm vi đóng gói, tháo lắp và vận chuyển được xác nhận trước khi thực hiện."],
    ["6a32c0ab311d1698ee5a99ed", "son-chong-tham", exportedBatch, "Thi công sơn chống thấm",
      "Kiểm tra bề mặt và nguồn thấm trước khi chọn giải pháp. Thống nhất khu vực xử lý, vật liệu và thời gian khô theo điều kiện thực tế."],
    ["6a32c0b7311d1698ee5a99ee", "son-ngoai-that", exportedBatch, "Sơn hoàn thiện bề mặt ngoài nhà",
      "Khảo sát diện tích, vật liệu nền và vị trí thi công. Xác nhận màu, phạm vi chuẩn bị bề mặt và số lớp sơn trước khi làm."],
    ["6a32c139311d1698ee5a99f1", "xay-vach-ngan", exportedBatch, "Thi công vách ngăn trong nhà",
      "Khảo sát kích thước, nền, trần và đường kỹ thuật tại vị trí lắp. Thống nhất vật liệu, công năng, vị trí và phạm vi hoàn thiện."],
    ["6a32c147311d1698ee5a99f2", "xay-ho-ca", exportedBatch, "Thi công hồ cá theo kích thước",
      "Khảo sát vị trí, tải trọng nền và khả năng cấp thoát nước. Xác nhận kích thước, vật liệu và phạm vi lắp hệ thống lọc phù hợp."],
    ["6a32c177311d1698ee5a99f3", "lap-rem-cua", exportedBatch, "Lắp rèm và thanh treo rèm",
      "Đo vị trí, kiểm tra nền lắp và đối chiếu bộ rèm, thanh hoặc ray. Lắp theo kích thước đã thống nhất và thử đóng mở khi bàn giao."],
    ["6a39186cae89695fae24e939", "thong-cong", exportedBatch, "Thông tắc đường thoát nước",
      "Xác định vị trí tắc và loại ống tại khu vực có thể tiếp cận. Kiểm tra lưu lượng nước sau xử lý và ghi nhận phần đường ống cần theo dõi thêm.", "ong-nuoc"],
    ["6a391a7b375cd583316bb7b3", "sua-dieu-khien", exportedBatch, "Sửa điều khiển từ xa thiết bị gia đình",
      "Kiểm tra pin, tiếp điểm, phím bấm và tín hiệu của điều khiển khi thiết bị phản hồi kém. Xác định lỗi ở điều khiển hay thiết bị nhận trước khi báo sửa."],
    ["6aeb6cf4767c09c67b69411a", "lap-bo-hen-gio-tuoi-cay-ban-cong", "2026-11-04T17:35:48.401Z", "Lắp hẹn giờ tưới nhỏ giọt ban công",
      "Lắp bộ hẹn giờ và đường tưới nhỏ giọt cho khu vực ban công đã khảo sát. Thử độ kín, cài lịch tưới theo nhu cầu và hướng dẫn sử dụng bộ hẹn giờ."],
    ["6afc338560b55b0791b1d88a", "dich-vu-demo", "2026-11-17T11:00:13.047Z", "Kiểm tra thiết bị mẫu nội bộ",
      "Dữ liệu thử nghiệm dành cho biểu mẫu và luồng quản trị dịch vụ. Mục này được giữ ở trạng thái tắt."],
  ];

  // Dịch vụ mới là bản nháp giá khảo sát. Quản trị viên xác nhận tiền cọc và ảnh trước khi bật.
  const servicesToAdd = [
    ["may-giat", "ve-sinh-may-giat", "Vệ sinh máy giặt tại nhà",
      "Làm sạch lồng, ngăn chất giặt, gioăng và bộ lọc theo cấu tạo máy. Xác nhận trước nếu cần tháo lồng để vệ sinh sâu.",
      "Kiểm tra model, mức cặn và vị trí thoát nước. Làm sạch các bộ phận đã thống nhất rồi chạy thử chu trình xả."],
    ["tu-lanh", "ve-sinh-tu-lanh", "Vệ sinh tủ lạnh gia đình",
      "Vệ sinh ngăn chứa, khay và gioăng tủ lạnh. Thống nhất cách bảo quản thực phẩm trong lúc làm và phần linh kiện được phép tháo.",
      "Ghi nhận hiện trạng, làm sạch khay, gioăng và bề mặt có thể tiếp cận, rồi lắp lại và kiểm tra đóng kín cửa."],
    ["tu-lanh", "bao-duong-tu-lanh", "Bảo dưỡng tủ lạnh",
      "Kiểm tra gioăng cửa, thoát nước và tình trạng vận hành của tủ lạnh. Nếu phát hiện lỗi cần sửa, kỹ thuật viên sẽ báo hạng mục riêng.",
      "Kiểm tra độ kín cửa, đường thoát nước và khả năng làm lạnh. Vệ sinh các vị trí bảo dưỡng phù hợp theo model."],
    ["may-say-quan-ao", "ve-sinh-may-say-quan-ao", "Vệ sinh máy sấy quần áo",
      "Loại bỏ xơ vải ở bộ lọc, khoang và đường gió có thể tiếp cận. Phạm vi vệ sinh phụ thuộc máy sấy thông hơi, ngưng tụ hoặc bơm nhiệt.",
      "Xác định loại máy, vệ sinh bộ lọc và khoang theo model. Kiểm tra đường gió hoặc bình nước ngưng phù hợp với cấu tạo."],
    ["may-say-quan-ao", "lap-dat-may-say-quan-ao", "Lắp đặt máy sấy quần áo",
      "Khảo sát nền đặt, nguồn điện và thông thoáng. Xác nhận phụ kiện thoát khí, đường nước hoặc bộ kê chồng nếu model cần.",
      "Cân chỉnh máy, lắp phụ kiện đã thống nhất và chạy thử chương trình ngắn để kiểm tra rung và thoát khí hoặc nước ngưng."],
    ["may-rua-chen", "ve-sinh-may-rua-chen", "Vệ sinh máy rửa chén",
      "Làm sạch bộ lọc, tay phun, khoang và gioăng máy rửa chén. Đánh giá cặn bám và mùi để chọn phạm vi bảo dưỡng.",
      "Vệ sinh bộ lọc và tay phun, kiểm tra vị trí thoát nước rồi chạy thử một chu trình phù hợp."],
    ["may-rua-chen", "lap-dat-may-rua-chen", "Lắp đặt máy rửa chén",
      "Kiểm tra kích thước hộc tủ, nguồn điện và đầu cấp thoát nước trước khi lắp máy để bàn, độc lập hoặc âm tủ.",
      "Kết nối theo phạm vi đã duyệt, kiểm tra độ kín đầu nối và chạy chu trình ngắn để thử cấp, xả nước."],
    ["binh-nong-lanh", "bao-duong-binh-nong-lanh", "Bảo dưỡng bình nóng lạnh",
      "Kiểm tra tình trạng bình, đầu nối và bộ phận bảo vệ. Xác nhận trước phạm vi vệ sinh cặn hoặc vật tư cần thay theo model.",
      "Đối chiếu thông tin thiết bị, kiểm tra đầu nối và bộ phận bảo vệ. Vệ sinh theo phạm vi đã duyệt và chạy thử sau khi lắp lại."],
    ["binh-nong-lanh", "lap-dat-binh-nong-lanh", "Lắp đặt bình nóng lạnh",
      "Khảo sát loại bình, vị trí treo, nguồn điện và đường cấp nước. Thống nhất phụ kiện và yêu cầu lắp đặt trước khi bắt đầu.",
      "Kiểm tra vị trí và kết nối, lắp bình theo điều kiện đã khảo sát rồi kiểm tra độ kín và chức năng bảo vệ khi bàn giao."],
    ["bep-dien", "sua-bep-tu", "Sửa bếp từ tại nhà",
      "Kiểm tra bếp không lên nguồn, báo lỗi hoặc gia nhiệt không đều. Đối chiếu nồi, nguồn điện và model bếp trước khi đề xuất sửa.",
      "Thử bằng nồi phù hợp và kiểm tra mã lỗi. Báo giá linh kiện nếu cần thay, sau đó thử lại vùng nấu đã xử lý."],
    ["bep-dien", "sua-bep-hong-ngoai", "Sửa bếp hồng ngoại",
      "Kiểm tra bếp không nóng, nóng yếu hoặc không điều khiển được. Hạng mục thay mặt kính hay linh kiện được báo riêng theo kết quả khảo sát.",
      "Kiểm tra vùng gia nhiệt và phản hồi phím điều khiển. Chỉ thay linh kiện sau khi khách đồng ý với phương án."],
    ["bep-dien", "ve-sinh-bep-dien", "Vệ sinh bếp từ và bếp hồng ngoại",
      "Làm sạch mặt kính và khu vực bám dầu có thể tiếp cận. Chọn vật liệu vệ sinh phù hợp với mặt bếp và tình trạng bề mặt.",
      "Kiểm tra mặt kính, vệ sinh các vị trí đã thống nhất và kiểm tra phản hồi phím điều khiển sau khi hoàn tất."],
    ["lo-vi-song", "sua-lo-vi-song", "Sửa lò vi sóng",
      "Kiểm tra lò không gia nhiệt, bàn xoay không hoạt động hoặc bảng điều khiển báo lỗi. Phạm vi sửa phụ thuộc model và tình trạng linh kiện.",
      "Ghi nhận triệu chứng, kiểm tra cửa, nút điều khiển và chế độ làm nóng. Báo phương án rồi thử lại bằng chu trình phù hợp."],
    ["lo-vi-song", "ve-sinh-lo-vi-song", "Vệ sinh lò vi sóng",
      "Làm sạch khoang lò, đĩa xoay và bề mặt cửa có thể tiếp cận. Xử lý vết bám theo vật liệu khoang lò.",
      "Vệ sinh đĩa, khoang và cửa theo phạm vi đã thống nhất, lắp lại đĩa xoay và kiểm tra cửa đóng đúng."],
    ["may-loc-nuoc", "sua-may-loc-nuoc", "Sửa máy lọc nước",
      "Kiểm tra máy lọc nước chảy yếu, rò nước hoặc hoạt động ngắt quãng. Đối chiếu nguồn cấp, đường ống và model trước khi báo sửa.",
      "Xác định vị trí rò hoặc nguyên nhân dòng nước yếu, thống nhất linh kiện nếu cần và kiểm tra độ kín sau xử lý."],
    ["may-loc-nuoc", "thay-loi-may-loc-nuoc", "Thay lõi máy lọc nước",
      "Đối chiếu model, chủng loại lõi và tình trạng sử dụng. Báo giá từng lõi và vật tư trước khi khách duyệt thay.",
      "Xác nhận đúng lõi cùng chiều lắp, thay theo phạm vi đã duyệt, xả theo hướng dẫn của model và kiểm tra các mối nối."],
    ["may-hut-bui", "sua-may-hut-bui", "Sửa máy hút bụi gia đình",
      "Kiểm tra máy không lên nguồn, hút yếu, nóng bất thường hoặc phát tiếng ồn. Hạng mục linh kiện phụ thuộc loại máy và tình trạng thực tế.",
      "Kiểm tra nguồn, đường hút, bộ lọc và đầu chổi. Báo phương án sửa trước khi xử lý bộ phận lỗi."],
    ["may-hut-bui", "ve-sinh-may-hut-bui", "Vệ sinh máy hút bụi",
      "Làm sạch hộp bụi, bộ lọc, ống hút và đầu chổi theo hướng dẫn của model. Xác nhận trước khi cần thay bộ lọc.",
      "Kiểm tra các vị trí bám bụi và tắc nghẽn, vệ sinh phần có thể tháo theo model rồi thử lực hút sau khi lắp lại."],
    ["noi-com-dien", "sua-noi-com-dien", "Sửa nồi cơm điện",
      "Kiểm tra nồi không nấu, không giữ ấm hoặc báo lỗi. Đối chiếu model, nắp, nguồn và bộ phận gia nhiệt để báo phương án.",
      "Kiểm tra nguồn và chế độ nấu, thống nhất linh kiện nếu cần rồi thử lại chức năng nấu hoặc giữ ấm đã xử lý."],
    ["thiet-bi-chieu-sang", "lap-den-chieu-sang-trong-nha", "Lắp đèn chiếu sáng trong nhà",
      "Khảo sát vị trí và loại đèn khách cần lắp. Xác nhận phụ kiện, nguồn điện và điều kiện tiếp cận trước khi báo giá.",
      "Đối chiếu loại đèn và vị trí lắp, lắp theo phạm vi đã duyệt rồi kiểm tra hoạt động của đèn và công tắc."],
  ];

  const same = (left, right) => EJSON.stringify(left) === EJSON.stringify(right);
  const hasChanges = (row, fields) => Object.entries(fields).some(([key, value]) => !same(row[key], value));
  const hvacCategoryId = "6a316d80dbe9d7f4da84ad0f";
  const normalized = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();
  const isHvac = (row) => /\b(dieu hoa|may lanh|thong gio|quat hoi nuoc|hvac|air conditioner|air conditioning)\b/
    .test(normalized(`${row.name} ${row.slug}`));

  async function plan(database) {
    const categories = await database.getCollection("categories").find({}).toArray();
    const services = await database.getCollection("services").find({}).toArray();
    const categoryBySlug = new Map(categories.map((row) => [row.slug, row]));
    const planned = { categoryChanges: [], newCategories: [], serviceChanges: [], newServices: [] };
    const now = new Date();

    for (const [id, slug, exportedAt, name, description] of categoryUpdates) {
      const row = categoryBySlug.get(slug);
      if (!row || String(row._id) !== id || row.isDeleted || id === hvacCategoryId || isHvac(row) ||
          services.some((service) => String(service.categoryId) === id && isHvac(service))) {
        throw new Error(`Danh mục không khớp bản xuất hoặc có dịch vụ thuộc nhóm được giữ nguyên: ${slug}.`);
      }
      const fields = { name, description };
      if (!hasChanges(row, fields)) continue;
      if (row.updatedAt?.toISOString() !== exportedAt) throw new Error(`Danh mục ${slug} đã thay đổi sau khi xuất dữ liệu.`);
      planned.categoryChanges.push({ row, fields });
    }

    for (const [slug, name, icon, description] of categoriesToAdd) {
      const existing = categoryBySlug.get(slug);
      if (existing) {
        if (existing.isDeleted || normalized(existing.name) !== normalized(name) || isHvac(existing)) {
          throw new Error(`Slug danh mục đã được dùng cho dữ liệu khác: ${slug}.`);
        }
        continue;
      }
      const category = {
        _id: ObjectId(), slug, name, icon: `lucide:${icon}`, description,
        iconColor: null, isActive: true, isDeleted: false, deletedAt: null, createdAt: now, updatedAt: now, __v: 0,
      };
      planned.newCategories.push(category);
      categoryBySlug.set(slug, category);
    }

    const categoryIdFor = (slug) => {
      const category = categoryBySlug.get(slug);
      if (!category || category.isDeleted || String(category._id) === hvacCategoryId || isHvac(category)) {
        throw new Error(`Danh mục đích không hợp lệ: ${slug}.`);
      }
      return category._id;
    };
    const servicesById = new Map(services.map((row) => [String(row._id), row]));
    const serviceSlugs = new Map();
    for (const row of services) {
      const matches = serviceSlugs.get(row.slug) || [];
      matches.push(row);
      serviceSlugs.set(row.slug, matches);
    }

    for (const [id, slug, exportedAt, name, description, targetSlug] of serviceUpdates) {
      const row = servicesById.get(id);
      if (!row || row.slug !== slug || row.isActive !== false || isHvac(row) ||
          (String(row.categoryId) === hvacCategoryId && slug !== "thong-cong")) {
        throw new Error(`Dịch vụ không còn ở phạm vi cập nhật: ${slug}.`);
      }
      const fields = { name, description };
      if (targetSlug) {
        fields.categoryId = categoryIdFor(targetSlug);
        if (serviceSlugs.get(slug).some((other) => String(other._id) !== id && same(other.categoryId, fields.categoryId))) {
          throw new Error(`Trùng slug ${slug} trong danh mục đích.`);
        }
      }
      if (!hasChanges(row, fields)) continue;
      if (row.updatedAt?.toISOString() !== exportedAt) throw new Error(`Dịch vụ ${slug} đã thay đổi sau khi xuất dữ liệu.`);
      planned.serviceChanges.push({ row, fields });
    }

    for (const [categorySlug, slug, name, description, work] of servicesToAdd) {
      const categoryId = categoryIdFor(categorySlug);
      const existing = serviceSlugs.get(slug) || [];
      if (existing.length) {
        if (existing.length !== 1 || existing[0].isDeleted || !same(existing[0].categoryId, categoryId) ||
            normalized(existing[0].name) !== normalized(name)) {
          throw new Error(`Slug dịch vụ đã được dùng cho dữ liệu khác: ${slug}.`);
        }
        continue;
      }
      const service = {
        _id: ObjectId(), categoryId, slug, name, description,
        processSteps: [
          { title: "Xác nhận thiết bị và phạm vi", description: "Đối chiếu model, hiện trạng và yêu cầu của khách. Báo các giới hạn hoặc vật tư phát sinh trước khi thực hiện." },
          { title: "Thực hiện hạng mục đã thống nhất", description: work },
          { title: "Kiểm tra và bàn giao", description: "Cùng khách kiểm tra kết quả, ghi nhận lỗi còn lại nếu có và hướng dẫn sử dụng hoặc bảo quản." },
        ],
        serviceType: "variable_price", fixedPrice: null, depositAmount: null,
        coverImage: null, galleryImages: [], optionGroups: [], requiresOptionSelection: false,
        isActive: false, isDeleted: false, deletedAt: null, createdAt: now, updatedAt: now, __v: 0,
      };
      planned.newServices.push(service);
      serviceSlugs.set(slug, [service]);
    }
    return planned;
  }

  function report(planned) {
    print(`FixNow · ${apply ? "Đã áp dụng" : "Xem trước"}`);
    for (const [label, rows] of [
      ["Danh mục cập nhật", planned.categoryChanges.map(({ fields, row }) => ({ slug: row.slug, ...fields }))],
      ["Danh mục thêm mới", planned.newCategories],
      ["Dịch vụ tắt cập nhật", planned.serviceChanges.map(({ fields, row }) => ({ slug: row.slug, ...fields }))],
      ["Dịch vụ thêm mới (đang tắt)", planned.newServices],
    ]) {
      print(`${label}: ${rows.length}`);
      for (const row of rows) print(`  - ${row.name} (${row.slug})`);
    }
  }

  async function writeChanges(collection, changes, inserts) {
    if (changes.length) {
      const result = await collection.bulkWrite(changes.map(({ row, fields }) => ({
        updateOne: {
          filter: { _id: row._id, updatedAt: row.updatedAt, isDeleted: row.isDeleted, isActive: row.isActive },
          update: { $set: { ...fields, updatedAt: new Date() } },
          upsert: false,
        },
      })), { ordered: true });
      if (result.matchedCount !== changes.length) throw new Error("Có bản ghi thay đổi trong lúc cập nhật. Hủy giao dịch.");
    }
    if (inserts.length) await collection.insertMany(inserts, { ordered: true });
  }

  if (!apply) {
    report(await plan(db));
    return;
  }

  const session = db.getMongo().startSession({ readPreference: { mode: "primary" } });
  let applied;
  try {
    await session.withTransaction(async () => {
      const database = session.getDatabase("FixNow");
      const planned = await plan(database);
      await writeChanges(database.getCollection("categories"), planned.categoryChanges, planned.newCategories);
      await writeChanges(database.getCollection("services"), planned.serviceChanges, planned.newServices);
      applied = planned;
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
  } finally {
    await session.endSession();
  }
  report(applied);
}

updateFixNowCatalog();
