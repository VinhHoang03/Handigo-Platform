import "dotenv/config";
import mongoose, { Types } from "mongoose";
import { getIdentityNumberKey, protectIdentityNumber, protectedNumberSuffix, readIdentityNumber } from "../utils/identityDocumentNumber";

type LegacyRecord = {
  _id: Types.ObjectId;
  updatedAt?: Date;
  identityDocument: { documentNumber: string; encryptedDocumentNumber?: string };
};

const migrate = async () => {
  getIdentityNumberKey();
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error("Chưa cấu hình kết nối MongoDB.");
  const apply = process.argv.includes("--apply");
  await mongoose.connect(uri, { autoIndex: false });

  for (const name of ["providerapplications", "providers"]) {
    const collection = mongoose.connection.collection<LegacyRecord>(name);
    const filter = { "identityDocument.documentNumber": { $type: "string" as const } };
    if (!apply) {
      console.info(`${name}: ${await collection.countDocuments(filter)} hồ sơ có số giấy tờ dạng văn bản.`);
      continue;
    }

    let updated = 0;
    for await (const { _id, updatedAt, identityDocument } of collection.find(filter, {
      projection: { updatedAt: 1, "identityDocument.documentNumber": 1, "identityDocument.encryptedDocumentNumber": 1 },
    })) {
      const { documentNumber, encryptedDocumentNumber } = identityDocument;
      const protectedNumber = encryptedDocumentNumber
        ? { encryptedDocumentNumber, numberLast3: protectedNumberSuffix(readIdentityNumber(identityDocument)) }
        : protectIdentityNumber(documentNumber);
      const result = await collection.updateOne(
        {
          _id,
          ...filter,
          updatedAt: updatedAt ?? { $exists: false },
        },
        {
          ...(protectedNumber.encryptedDocumentNumber && {
            $set: {
              "identityDocument.encryptedDocumentNumber": protectedNumber.encryptedDocumentNumber,
              "identityDocument.numberLast3": protectedNumber.numberLast3,
            },
          }),
          $unset: { "identityDocument.documentNumber": "", "identityDocument.numberLast4": "" },
        },
      );
      updated += result.modifiedCount;
    }
    const remaining = await collection.countDocuments(filter);
    console.info(`${name}: đã cập nhật ${updated} hồ sơ, còn ${remaining} hồ sơ.`);
    if (remaining) process.exitCode = 1;
  }
};

void migrate().catch(() => {
  console.error("Chuyển đổi số giấy tờ thất bại. Kiểm tra cấu hình và kết nối rồi chạy lại.");
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
