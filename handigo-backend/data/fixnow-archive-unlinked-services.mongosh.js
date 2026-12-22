// Chọn FixNow rồi dán toàn bộ tệp vào MongoDB Shell để xem trước.
// Đặt globalThis.FIXNOW_ARCHIVE_UNLINKED = true và dán lại để xóa mềm.
async function archiveFixNowUnlinkedServices() {
  const apply = globalThis.FIXNOW_ARCHIVE_UNLINKED === true;
  globalThis.FIXNOW_ARCHIVE_UNLINKED = false;
  if (db.getName() !== "FixNow") throw new Error("Hãy chọn cơ sở dữ liệu FixNow trước khi chạy.");

  const protectedIds = new Set([
    "6a32be55311d1698ee5a99da",
    "6a32be71311d1698ee5a99db",
    "6a32cf975c77c11180dfb663",
    "6a366460ac7eea32d2d65769",
    "6ae23a469d6fda73ced46f2d",
  ]);
  const isObjectIdText = (value) => /^[0-9a-f]{24}$/i.test(value);
  const isProtected = (row) => {
    const label = `${row.name ?? ""} ${row.slug ?? ""}`.toLowerCase().replace(/đ/g, "d").normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ");
    return protectedIds.has(String(row._id)) ||
      /\b(dieu hoa|may lanh|thong gio|quat hoi nuoc|hvac|air conditioner|air conditioning)\b/.test(label);
  };

  function categoryKey(value) {
    if (typeof value === "string") {
      const trimmed = value.trim();
      return isObjectIdText(trimmed) ? trimmed.toLowerCase() : trimmed;
    }
    return value && value._bsontype === "ObjectId" ? String(value).toLowerCase() : "";
  }

  async function plan(database) {
    const categories = await database.getCollection("categories").find({}, { _id: 1 }).toArray();
    // Tính cả danh mục đã tắt hoặc đã xóa mềm để giữ liên kết lịch sử.
    const categoryIds = new Set(categories.map((row) => categoryKey(row._id)));
    const services = await database.getCollection("services").find(
      { isDeleted: { $ne: true } },
      { name: 1, slug: 1, categoryId: 1, updatedAt: 1 },
    ).toArray();

    const candidates = [];
    const skipped = [];
    for (const row of services) {
      const key = categoryKey(row.categoryId);
      if (key && categoryIds.has(key)) continue;

      const missing = row.categoryId == null || (typeof row.categoryId === "string" && !key);
      if (!missing && !isObjectIdText(key)) {
        skipped.push({ row, reason: "Mã danh mục có định dạng bất thường, cần kiểm tra riêng" });
        continue;
      }
      if (isProtected(row)) {
        skipped.push({ row, reason: "Thuộc nhóm điều hòa, thông gió hoặc làm mát được bảo toàn" });
        continue;
      }
      candidates.push({ row, reason: missing ? "Thiếu mã danh mục" : "Danh mục được tham chiếu không tồn tại" });
    }
    return { candidates, skipped };
  }

  function report(result) {
    print(`FixNow · ${apply ? "Đã xóa mềm" : "Xem trước xóa mềm"}: ${result.candidates.length} dịch vụ`);
    for (const { row, reason } of result.candidates) {
      print(`  - ${row.name || row.slug || "Dịch vụ chưa đặt tên"} [${row._id}] · ${reason}`);
    }
    if (result.skipped.length) print(`Cần kiểm tra riêng: ${result.skipped.length} dịch vụ`);
    for (const { row, reason } of result.skipped) {
      print(`  - ${row.name || row.slug || "Dịch vụ chưa đặt tên"} [${row._id}] · ${reason}`);
    }
  }

  if (!apply) {
    report(await plan(db));
    return;
  }

  const snapshotValue = (row, field) => Object.prototype.hasOwnProperty.call(row, field)
    ? { $eq: row[field], $exists: true }
    : { $exists: false };
  const session = db.getMongo().startSession({ readPreference: { mode: "primary" } });
  let result;
  try {
    await session.withTransaction(async () => {
      const database = session.getDatabase("FixNow");
      result = await plan(database);
      if (!result.candidates.length) return;

      const now = new Date();
      const writes = result.candidates.map(({ row }) => ({
        updateOne: {
          filter: {
            _id: row._id,
            isDeleted: { $ne: true },
            categoryId: snapshotValue(row, "categoryId"),
            updatedAt: snapshotValue(row, "updatedAt"),
          },
          update: { $set: { isDeleted: true, isActive: false, deletedAt: now, updatedAt: now } },
          upsert: false,
        },
      }));
      const written = await database.getCollection("services").bulkWrite(writes, { ordered: true });
      if (written.modifiedCount !== writes.length) {
        throw new Error("Có dịch vụ thay đổi trong lúc xử lý. Giao dịch đã được hủy.");
      }
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
  } finally {
    await session.endSession();
  }
  report(result);
}

archiveFixNowUnlinkedServices();
