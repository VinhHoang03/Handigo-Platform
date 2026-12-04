import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { AppError } from "./appError";

export const includeIdentityNumber =
  "+identityDocument.documentNumber +identityDocument.encryptedDocumentNumber";
export const identityNumberProjection =
  "identityDocument.documentNumber identityDocument.encryptedDocumentNumber";

export function getIdentityNumberKey() {
  const value = process.env.IDENTITY_DOCUMENT_ENCRYPTION_KEY;
  if (!value || !/^[a-f\d]{64}$/i.test(value)) {
    throw new AppError("Chưa cấu hình khóa bảo vệ số giấy tờ hợp lệ.", 503, "IDENTITY_NUMBER_KEY_UNAVAILABLE");
  }
  return Buffer.from(value, "hex");
}

export function protectedNumberSuffix(value?: string | null) {
  const number = value?.trim();
  if (!number) return undefined;
  return number.length > 3 ? number.slice(-3) : "";
}

export function protectIdentityNumber(value?: string) {
  const documentNumber = value?.trim();
  if (!documentNumber) return {};

  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getIdentityNumberKey(), iv);
  const encrypted = Buffer.concat([cipher.update(documentNumber, "utf8"), cipher.final()]);
  return {
    encryptedDocumentNumber: ["v1", iv.toString("hex"), cipher.getAuthTag().toString("hex"), encrypted.toString("hex")].join(":"),
    numberLast3: protectedNumberSuffix(documentNumber),
  };
}

type IdentityNumber = {
  documentNumber?: string;
  encryptedDocumentNumber?: string;
  numberLast3?: string;
  numberLast4?: string;
};

export function readIdentityNumber(identity?: IdentityNumber) {
  if (!identity?.encryptedDocumentNumber) return identity?.documentNumber?.trim() || null;

  const key = getIdentityNumberKey();
  try {
    const [version, iv, tag, data, extra] = identity.encryptedDocumentNumber.split(":");
    if (extra !== undefined || version !== "v1" || !/^[a-f\d]{24}$/.test(iv) || !/^[a-f\d]{32}$/.test(tag) || !/^(?:[a-f\d]{2})+$/.test(data)) {
      throw new Error("Dữ liệu mã hóa không hợp lệ.");
    }
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "hex"));
    decipher.setAuthTag(Buffer.from(tag, "hex"));
    return Buffer.concat([decipher.update(Buffer.from(data, "hex")), decipher.final()]).toString("utf8");
  } catch {
    throw new AppError("Không thể đọc số giấy tờ đã được bảo vệ.", 500);
  }
}

export function identityNumberLast3(identity: IdentityNumber) {
  return identity.numberLast3 ?? protectedNumberSuffix(identity.numberLast4);
}

export function hideIdentityNumber(_document: unknown, value: IdentityNumber) {
  value.numberLast3 = identityNumberLast3(value);
  delete value.documentNumber;
  delete value.encryptedDocumentNumber;
  delete value.numberLast4;
  return value;
}
