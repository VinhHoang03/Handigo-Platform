import type { ICertificatePracticeScope } from "../models/provider.model";
import type { ImageAnnotatorClient, protos } from "@google-cloud/vision";
import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import type { PDFDocument } from "pdf-lib";

export type OcrDocumentKind =
  | "cccd_front"
  | "cccd_back"
  | "passport"
  | "certificate";

export interface OcrSuggestion {
  documentNumber?: string;
  fullName?: string;
  issuedPlace?: string;
  dateOfBirth?: string;
  gender?: "male" | "female" | "other";
  nationality?: string;
  placeOfOrigin?: string;
  placeOfResidence?: string;
  title?: string;
  certificateNumber?: string;
  decisionNumber?: string;
  practiceScopes?: ICertificatePracticeScope[];
  trainingInstitution?: string;
  trainingMode?: string;
  professionalQualification?: string;
  practiceField?: string;
  practiceGrade?: string;
  issuer?: string;
  issuedAt?: string;
  expiresAt?: string;
  confidence?: number;
  warnings: string[];
}

export interface OcrResult {
  text: string;
  confidence?: number;
}

type VisionAnnotation = protos.google.cloud.vision.v1.IAnnotateImageResponse;

// Vision client tự tìm thông tin xác thực theo chuẩn Application Default Credentials.
let visionClientPromise: Promise<ImageAnnotatorClient> | null = null;

const hasMissingExplicitCredentials = () => {
  const credentialPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (!credentialPath) return false;

  const resolvedPath = resolve(credentialPath);
  if (!existsSync(resolvedPath)) return true;

  try {
    return !statSync(resolvedPath).isFile();
  } catch {
    return true;
  }
};

const getOcrUnavailableSuggestion = (): OcrSuggestion => ({
  warnings: [
    "Google Cloud Vision OCR chưa được cấu hình. Vui lòng nhập thông tin giấy tờ thủ công.",
  ],
});

const getVisionClient = () => {
  if (!visionClientPromise) {
    visionClientPromise = import("@google-cloud/vision")
      .then(({ default: vision }) => new vision.ImageAnnotatorClient())
      .catch((error: unknown) => {
        visionClientPromise = null;
        throw error;
      });
  }
  return visionClientPromise;
};

const removeDiacritics = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");

const cleanLine = (value: string) =>
  value.replace(/^[\s:;|.-]+|[\s:;|.-]+$/g, "").replace(/\s+/g, " ");

const normalizeLine = (value: string) => removeDiacritics(value).toUpperCase();

const parseDate = (value: string): string | undefined => {
  const normalized = value.trim().replace(/[.]/g, "/").replace(/-/g, "/");
  const parts = normalized.split("/").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return undefined;

  const [first, second, third] = parts;
  const year = first > 1900 ? first : third;
  const month = second;
  const day = first > 1900 ? third : first;
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return undefined;
  }

  return `${year.toString().padStart(4, "0")}-${month
    .toString()
    .padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
};

const datePattern =
  /\b(?:\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4}|\d{4}[\/.\-]\d{1,2}[\/.\-]\d{1,2})\b/g;

const findDateByLabels = (lines: string[], labels: string[]) => {
  for (let index = 0; index < lines.length; index += 1) {
    const normalized = normalizeLine(lines[index]);
    if (!labels.some((label) => normalized.includes(label))) continue;

    for (const candidate of [lines[index], lines[index + 1] || ""]) {
      const match = candidate.match(datePattern)?.[0];
      const parsed = match ? parseDate(match) : undefined;
      if (parsed) return parsed;
    }
  }

  return undefined;
};

const findValueByLabels = (lines: string[], labels: string[]) => {
  for (let index = 0; index < lines.length; index += 1) {
    const normalized = normalizeLine(lines[index]);
    if (!labels.some((label) => normalized.includes(label))) continue;

    const separators = lines[index].split(/[:|]/);
    if (separators.length > 1) {
      const value = cleanLine(separators.slice(1).join(" "));
      if (value) return value;
    }

    const nextLine = cleanLine(lines[index + 1] || "");
    if (nextLine) return nextLine;
  }

  return undefined;
};

const getAllDates = (text: string) =>
  [...new Set((text.match(datePattern) || []).map(parseDate).filter(Boolean))] as string[];

const findCccdDocumentNumber = (text: string) => {
  const normalizedText = normalizeLine(text);
  const direct = normalizedText.match(/\b\d{12}\b/)?.[0];
  if (direct) return direct;

  const candidates = normalizedText.match(/(?:\d[\s.,:;|\-]*){12}/g) || [];
  return candidates
    .map((candidate) => candidate.replace(/\D/g, ""))
    .find((candidate) => candidate.length === 12);
};

const averageConfidence = (responses: any[]) => {
  const values: number[] = [];
  for (const response of responses) {
    for (const page of response?.fullTextAnnotation?.pages || []) {
      for (const block of page.blocks || []) {
        if (typeof block.confidence === "number") values.push(block.confidence);
      }
    }
  }

  if (!values.length) return undefined;
  return Number(
    (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2),
  );
};

const getText = (responses: any[]) =>
  responses
    .map(
      (response) =>
        response?.fullTextAnnotation?.text ||
        response?.textAnnotations?.[0]?.description ||
        "",
    )
    .filter(Boolean)
    .join("\n");

const throwIfVisionError = (responses: any[]) => {
  const apiError = responses.find((response) => response?.error)?.error;
  if (apiError) {
    throw new Error(apiError.message || "Google Cloud Vision OCR thất bại");
  }
};

export async function extractPdfPageText(buffer: Buffer, pages: number[]) {
  const client = await getVisionClient();
  const [result] = await client.batchAnnotateFiles({
    requests: [{
      inputConfig: { content: buffer, mimeType: "application/pdf" },
      features: [{ type: "DOCUMENT_TEXT_DETECTION" }],
      pages,
    }],
  }, { timeout: 45_000 });
  const file = result.responses?.[0];
  if (!file || file.error || file.responses?.length !== pages.length) {
    throw new Error("OCR chưa trả đủ các trang PDF yêu cầu.");
  }
  throwIfVisionError(file.responses);
  const textByPage = new Map(file.responses.map((response, index) =>
    [response.context?.pageNumber || pages[index], getText([response])] as const));
  return pages.map((page) => textByPage.get(page) ?? "");
}

const extractAnnotations = async (
  buffer: Buffer,
  mimeType: string,
  documentLayout = false,
): Promise<VisionAnnotation[]> => {
  const client = await getVisionClient();
  let annotationResponses: VisionAnnotation[];

  if (mimeType === "application/pdf") {
    const { PDFDocument } = await import("pdf-lib");
    let pdf: PDFDocument;
    try {
      pdf = await PDFDocument.load(buffer, { updateMetadata: false });
    } catch {
      const error = new Error("Tệp PDF không hợp lệ hoặc không thể đọc");
      Object.assign(error, { statusCode: 400 });
      throw error;
    }
    const pageCount = pdf.getPageCount();
    if (pageCount > 5) {
      const error = new Error("Tệp PDF dùng OCR không được vượt quá 5 trang");
      Object.assign(error, { statusCode: 400 });
      throw error;
    }

    const [result] = await client.batchAnnotateFiles({
      requests: [
        {
          inputConfig: { content: buffer, mimeType },
          features: [{ type: "DOCUMENT_TEXT_DETECTION" }],
          pages: Array.from({ length: pageCount }, (_, index) => index + 1),
        },
      ],
    });
    annotationResponses = result.responses?.[0]?.responses || [];
  } else {
    const request = {
      image: { content: buffer },
      imageContext: { languageHints: ["vi", "en"] },
    };
    const [result] = documentLayout
      ? await client.documentTextDetection(request)
      : await client.textDetection(request);
    annotationResponses = [result];
  }

  throwIfVisionError(annotationResponses);
  return annotationResponses;
};

export const extractText = async (buffer: Buffer, mimeType: string): Promise<OcrResult> => {
  const annotationResponses = await extractAnnotations(buffer, mimeType);
  return {
    text: getText(annotationResponses),
    confidence: averageConfidence(annotationResponses),
  };
};

const splitCccdFrontFields = (line: string): string[] => {
  const label = /\b(?:QUOC TICH(?:\s*\/\s*NATIONALITY)?|NATIONALITY)\b[\s:|]*/.exec(
    normalizeLine(line),
  );
  if (!label) return [line];

  const before = cleanLine(line.slice(0, label.index));
  if (before && !/\b(GIOI TINH|SEX|GENDER)\b/.test(normalizeLine(before))) {
    return [line];
  }

  const nationality = line.slice(label.index + label[0].length);
  return [before, `Quốc tịch: ${nationality}`.trimEnd()].filter(Boolean);
};

const residenceLabels = ["NOI THUONG TRU", "PLACE OF RESIDENCE", "ADDRESS"];

const findCccdFrontResidence = (lines: string[]) => {
  const labelIndex = lines.findIndex((line) =>
    residenceLabels.some((label) => normalizeLine(line).includes(label)),
  );
  if (labelIndex < 0) return undefined;

  const labelLine = lines[labelIndex];
  const inlineValue = cleanLine(labelLine.slice(labelLine.search(/[:|]/) + 1));
  const hasInlineValue = /[:|]/.test(labelLine) && Boolean(inlineValue);
  const value = findValueByLabels(lines, residenceLabels);
  if (!value) return undefined;

  const nextLine = lines[labelIndex + (hasInlineValue ? 1 : 2)];
  if (!nextLine || !/^[\p{L}\p{N}][\p{L}\p{N}\s./-]*(?:,\s*[\p{L}\p{N}][\p{L}\p{N}\s./-]*){1,}$/u.test(nextLine)) {
    return value;
  }
  return `${value.replace(/,$/, "")}, ${nextLine}`;
};

const findCccdBackAuthority = (lines: string[]) => {
  const text = lines.join(" ");
  const authority = /\bCUC TRUONG CUC CANH SAT QUAN LY HANH CHINH VE TRAT TU XA HOI\b/.exec(
    normalizeLine(text),
  );
  return authority ? text.slice(authority.index, authority.index + authority[0].length) : undefined;
};

const parseIdentity = (text: string, kind: OcrDocumentKind): OcrSuggestion => {
  const rawLines = text.normalize("NFC").split(/\r?\n/).map(cleanLine).filter(Boolean);
  const lines = kind === "cccd_front" ? rawLines.flatMap(splitCccdFrontFields) : rawLines;
  const normalizedText = normalizeLine(text);
  const dates = getAllDates(text);
  const documentNumber =
    kind === "passport"
      ? normalizedText.match(/\b[A-Z][0-9]{7,8}\b/)?.[0]
      : findCccdDocumentNumber(text);

  const genderText = normalizeLine(
    findValueByLabels(lines, ["GIOI TINH", "SEX", "GENDER"]) || "",
  );
  const gender = /\b(NU|FEMALE|F)\b/.test(genderText)
    ? "female"
    : /\b(NAM|MALE|M)\b/.test(genderText)
      ? "male"
      : undefined;

  const suggestion: OcrSuggestion = {
    documentNumber,
    fullName: findValueByLabels(lines, ["HO VA TEN", "FULL NAME", "SURNAME"]),
    issuedPlace:
      findValueByLabels(lines, ["NOI CAP", "PLACE OF ISSUE"]) ||
      (kind === "cccd_back" ? findCccdBackAuthority(lines) : undefined),
    dateOfBirth: findDateByLabels(lines, [
      "NGAY SINH",
      "DATE OF BIRTH",
      "BIRTH DATE",
      "DOB",
    ]),
    gender,
    nationality: findValueByLabels(lines, ["QUOC TICH", "NATIONALITY"]),
    placeOfOrigin: findValueByLabels(lines, [
      "QUE QUAN",
      "PLACE OF ORIGIN",
      "PLACE OF BIRTH",
    ]),
    placeOfResidence:
      kind === "cccd_front"
        ? findCccdFrontResidence(lines)
        : findValueByLabels(lines, residenceLabels),
    issuedAt:
      findDateByLabels(lines, ["NGAY CAP", "DATE OF ISSUE", "ISSUED ON"]) ||
      (kind === "cccd_back"
        ? findDateByLabels(
            lines.map((line) => line.replace(/(year)(?=\d)/gi, "$1 ")),
            ["NGAY, THANG, NAM", "DATE, MONTH, YEAR"],
          ) || dates[0]
        : undefined),
    expiresAt:
      findDateByLabels(lines, [
        "CO GIA TRI DEN",
        "DATE OF EXPIRY",
        "EXPIRY DATE",
        "EXPIRES",
      ]) || (dates.length > 1 ? dates[dates.length - 1] : undefined),
    warnings: [],
  };

  if (!Object.values(suggestion).some((value) => typeof value === "string" && value)) {
    suggestion.warnings.push(
      "Không nhận diện được thông tin giấy tờ. Vui lòng nhập thủ công.",
    );
  }
  return suggestion;
};

const findTrainingField = (lines: string[], label: string, multiline = false) => {
  const index = lines.findIndex((line) => normalizeLine(line).startsWith(label));
  if (index < 0) return undefined;

  const inline = cleanLine(lines[index].slice(label.length));
  const valueIndex = inline ? index : index + 1;
  const value = inline || lines[valueIndex];
  if (!value || /^(CO SO DAO TAO|HE DAO TAO|TRINH DO CHUYEN MON|NOI DUNG DUOC PHEP|QUOC TICH)\b/.test(normalizeLine(value))) {
    return undefined;
  }

  const continuation = lines[valueIndex + 1];
  const wrapsWithHyphen = lines[valueIndex]?.endsWith("-");
  return multiline && continuation && (wrapsWithHyphen || /^(VA|HOAC|KY THUAT)\b/.test(normalizeLine(continuation)))
    ? `${value}${wrapsWithHyphen ? " -" : ""} ${continuation}`
    : value;
};

const constructionCertificateHeading = "NOI DUNG DUOC PHEP HANH NGHE HOAT DONG XAY DUNG";
const certificateValiditySource = String.raw`\bTU[\s:]*(?:NGAY\s+)?(${datePattern.source})[\s,;]*DEN[\s:]*(?:NGAY\s+)?(${datePattern.source})`;
const constructionFieldStart = String.raw`\b(?:GIAM SAT|THIET KE|KHAO SAT|DINH GIA|QUAN LY DU AN|KIEM DINH|THAM TRA)\b`;

const readPracticeValidity = (start: string, end: string) => {
  const validFrom = parseDate(start);
  const validUntil = parseDate(end);
  return validFrom && validUntil && validFrom <= validUntil ? { validFrom, validUntil } : undefined;
};

type CertificateWord = { text: string; x: number; y: number; height: number; right: number };

const getCertificateWords = (page: protos.google.cloud.vision.v1.IPage): CertificateWord[] =>
  (page.blocks ?? []).flatMap((block) => (block.paragraphs ?? []).flatMap((paragraph) =>
    (paragraph.words ?? []).flatMap((word): CertificateWord[] => {
      const vertices = word.boundingBox?.vertices?.length
        ? word.boundingBox.vertices
        : word.boundingBox?.normalizedVertices?.map(({ x, y }) => ({
            x: (x ?? 0) * (page.width ?? 1),
            y: (y ?? 0) * (page.height ?? 1),
          }));
      const text = (word.symbols ?? []).map((symbol) => symbol.text ?? "").join("");
      if (!vertices?.length || !text) return [];
      const xs = vertices.map(({ x }) => x ?? 0);
      const ys = vertices.map(({ y }) => y ?? 0);
      const right = Math.max(...xs);
      const top = Math.min(...ys);
      const bottom = Math.max(...ys);
      return [{ text, x: (Math.min(...xs) + right) / 2, y: (top + bottom) / 2, height: bottom - top, right }];
    })));

const groupCertificateLines = (words: CertificateWord[], tolerance: number) => {
  const lines: CertificateWord[][] = [];
  [...words].sort((a, b) => a.y - b.y).forEach((word) => {
    const current = lines[lines.length - 1];
    if (current && word.y - current[0].y <= tolerance) current.push(word);
    else lines.push([word]);
  });
  return lines.map((line) => line.sort((a, b) => a.x - b.x));
};

const readPracticeGrade = (text: string) => {
  const value = text.normalize("NFKC").replace(/[\s.]/g, "").toUpperCase();
  if (/^[IL1|]{1,3}$/.test(value)) return "I".repeat(value.length);
  return /^[1-3]$/.test(value) ? value : undefined;
};

const findPracticeScopesByPosition = (annotations: VisionAnnotation[]) =>
  annotations.flatMap((annotation) => (annotation.fullTextAnnotation?.pages ?? []).flatMap((page) => {
    const words = getCertificateWords(page);
    for (const header of words.filter((word) => normalizeLine(word.text) === "HANG")) {
      const tolerance = Math.max(header.height * 0.65, 1);
      const heading = words.filter((word) => Math.abs(word.y - header.y) <= tolerance);
      const duration = heading.find((word) => word.x > header.x && normalizeLine(word.text) === "THOI");
      const field = heading.find((word) => word.x < header.x && normalizeLine(word.text) === "LINH");
      if (!duration || !field) continue;

      const order = heading.find((word) => word.x < field.x && /^(TT|STT)$/.test(normalizeLine(word.text)));
      const fieldStart = order?.right ?? field.x - (duration.x - header.x);
      const gradeWidth = Math.min(header.height * 1.5, (duration.x - header.x) * 0.25);
      const afterHeader = words.filter((word) => word.y > header.y + tolerance && word.x > fieldStart);
      const gradeLines = groupCertificateLines(afterHeader.filter((word) =>
        Math.abs(word.x - header.x) <= gradeWidth && readPracticeGrade(word.text)), tolerance);
      const scopes = gradeLines.flatMap((gradeLine, index): ICertificatePracticeScope[] => {
        const grade = readPracticeGrade(gradeLine.map((word) => word.text).join(""));
        const y = gradeLine[0].y;
        const previous = gradeLines[index - 1]?.[0].y;
        const next = gradeLines[index + 1]?.[0].y;
        const top = previous === undefined ? header.y + tolerance : (previous + y) / 2;
        const bottom = next === undefined ? y + header.height * 2.2 : (next + y) / 2;
        const row = afterHeader.filter((word) => word.y >= top && word.y < bottom);
        const readColumn = (column: CertificateWord[]) =>
          groupCertificateLines(column, tolerance).flat().map((word) => word.text).join(" ");
        const dateText = readColumn(row.filter((word) => word.x > header.x + gradeWidth))
          .replace(/\s*([/.-])\s*/g, "$1");
        const dates = dateText.match(datePattern);
        const validity = dates?.length === 2 ? readPracticeValidity(dates[0], dates[1]) : undefined;
        const name = readColumn(row.filter((word) => word.x < header.x - gradeWidth));
        return grade && validity && name && name.length <= 500 ? [{ field: name, grade, ...validity }] : [];
      });
      if (scopes.length) return scopes;
    }
    return [];
  })).slice(0, 50);

const findConstructionPractice = (text: string) => {
  const normalized = normalizeLine(text);
  const start = normalized.indexOf(constructionCertificateHeading);
  if (start < 0) return [];

  const tableStart = start + constructionCertificateHeading.length;
  const table = normalized.slice(tableStart);
  const rows = new RegExp(
    String.raw`(${constructionFieldStart}[^:]{0,500}?)\s+(I{1,3}|[1-3])\s+${certificateValiditySource}`,
    "g",
  );
  const readField = (offset: number, length: number) =>
    cleanLine(text.slice(tableStart + offset, tableStart + offset + length));
  const rowScopes = [...table.matchAll(rows)].flatMap((row): ICertificatePracticeScope[] => {
    const [, field, grade, start, end] = row;
    const validity = readPracticeValidity(start, end);
    if (!validity || [...field.matchAll(new RegExp(constructionFieldStart, "g"))].length > 1) return [];
    return [{ field: readField(row.index, field.length), grade, ...validity }];
  }).slice(0, 50);
  const dateRanges = [...table.matchAll(new RegExp(certificateValiditySource, "g"))];
  if (rowScopes.length >= dateRanges.length || dateRanges.length < 2 || dateRanges.length > 50) {
    return rowScopes;
  }

  // Vision có thể trả cột lĩnh vực và hạng trước toàn bộ cột thời hạn.
  const beforeDates = table.slice(0, dateRanges[0].index).trimEnd();
  const gradeColumn = /\s((?:I{1,3}\s+)*I{1,3})$/.exec(beforeDates);
  if (!gradeColumn) return rowScopes;
  const grades = gradeColumn[1].split(/\s+/);
  const fieldColumn = beforeDates.slice(0, gradeColumn.index);
  const fieldStarts = [...fieldColumn.matchAll(new RegExp(constructionFieldStart, "g"))];
  if (grades.length !== dateRanges.length || fieldStarts.length !== grades.length) return rowScopes;

  const columnScopes = fieldStarts.flatMap((field, index): ICertificatePracticeScope[] => {
    const [, start, end] = dateRanges[index];
    const validity = readPracticeValidity(start, end);
    const nextFieldStart = fieldStarts[index + 1]?.index ?? fieldColumn.length;
    const name = readField(field.index, nextFieldStart - field.index).replace(/\s+\d{1,2}$/, "");
    return validity && name.length <= 500 ? [{ field: name, grade: grades[index], ...validity }] : [];
  });
  return columnScopes.length === grades.length ? columnScopes : rowScopes;
};

const parseCertificate = (text: string, annotations: VisionAnnotation[]): OcrSuggestion => {
  const normalizedText = text.normalize("NFC");
  const trainingLines = normalizedText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const lines = trainingLines.map(cleanLine).filter(Boolean);
  const fullText = normalizedText.replace(/\s+/g, " ").trim();
  const normalized = normalizeLine(fullText);
  const isConstructionCertificate = normalized.includes(constructionCertificateHeading);
  const textScopes = findConstructionPractice(fullText);
  const positionedScopes = findPracticeScopesByPosition(annotations);
  const practiceScopes = positionedScopes.length >= textScopes.length ? positionedScopes : textScopes;
  const validityPattern = new RegExp(certificateValiditySource, "g");
  const validity = [...normalized.matchAll(validityPattern)].flatMap(([, start, end]) => {
    const issuedAt = parseDate(start);
    const expiresAt = parseDate(end);
    return issuedAt && expiresAt && issuedAt < expiresAt ? [{ issuedAt, expiresAt }] : [];
  });
  const [validityPeriod] = validity;
  const singleValidityPeriod = validityPeriod && validity.every((period) =>
    period.issuedAt === validityPeriod.issuedAt && period.expiresAt === validityPeriod.expiresAt,
  ) ? validityPeriod : undefined;
  const constructionAuthority = isConstructionCertificate
    ? /\b(?:HOI PHAP LUAT XAY DUNG|HIEP HOI CAC NHA THAU XAY DUNG|TONG HOI XAY DUNG) VIET NAM\b/.exec(normalized)
    : undefined;
  const dateLines = lines.filter((line) =>
    !/\b(CMND|CMTND|CCCD|HO CHIEU)\b/.test(normalizeLine(line)),
  );

  const signedDate = /(?:^|[ ,])(?:HA NOI|TP\.?\s*HO CHI MINH|TP\.?\s*HCM)\s*,?\s*NGAY\s+(\d{1,2})\s+THANG\s+(\d{1,2})\s+NAM\s+(\d{4})\b/.exec(normalized);
  const decisionLine = dateLines.find((line) => normalizeLine(line).includes("QUYET DINH SO"));
  const decisionDate = decisionLine?.match(datePattern)?.[0];
  const constructionIssuedAt = (signedDate && parseDate(signedDate.slice(1).join("/"))) ||
    (decisionDate ? parseDate(decisionDate) : undefined);
  const suggestion: OcrSuggestion = {
    practiceScopes: practiceScopes.length ? practiceScopes : undefined,
    practiceField: practiceScopes.length === 1 ? practiceScopes[0].field : undefined,
    practiceGrade: practiceScopes.length === 1 ? practiceScopes[0].grade : undefined,
    trainingInstitution: findTrainingField(trainingLines, "CO SO DAO TAO", true),
    trainingMode: findTrainingField(lines, "HE DAO TAO"),
    professionalQualification: findTrainingField(trainingLines, "TRINH DO CHUYEN MON", true),
    title: isConstructionCertificate
      ? "Chứng chỉ hành nghề hoạt động xây dựng"
      : lines.find((line) =>
          /^(?:(?:GIAY\s+)?CHUNG\s*(?:CHI|NHAN)|CERTIFICATE|DIPLOMA|BANG)\b(?!\s*[#:])(?!\s+(?:NO\b|NUMBER\b|DAU\b))/.test(normalizeLine(line)),
        ),
    certificateNumber: findValueByLabels(lines, [
      "SO HIEU",
      "SO CHUNG CHI",
      "CERTIFICATE NO",
      "CERTIFICATE NUMBER",
      "CREDENTIAL ID",
      "SERIAL NO",
    ]),
    issuer: findValueByLabels(lines, [
      "DON VI CAP",
      "CO QUAN CAP",
      "ISSUED BY",
      "ISSUING AUTHORITY",
    ]) || (constructionAuthority
      ? fullText.slice(constructionAuthority.index, constructionAuthority.index + constructionAuthority[0].length)
      : undefined),
    issuedAt: isConstructionCertificate || practiceScopes.length
      ? constructionIssuedAt || findDateByLabels(dateLines, ["NGAY CAP CHUNG CHI", "CERTIFICATE ISSUE DATE"])
      : findDateByLabels(dateLines, [
        "NGAY CAP",
        "NGAY HIEU LUC",
        "DATE OF ISSUE",
        "VALID FROM",
      ]) || singleValidityPeriod?.issuedAt,
    expiresAt: isConstructionCertificate || practiceScopes.length
      ? undefined
      : findDateByLabels(dateLines, [
        "NGAY HET HAN",
        "CO GIA TRI DEN",
        "EXPIRY DATE",
        "VALID UNTIL",
      ]) || singleValidityPeriod?.expiresAt,
    warnings: [],
  };

  if (!practiceScopes.length && !Object.values(suggestion).some((value) => typeof value === "string" && value)) {
    suggestion.warnings.push(
      "Không nhận diện được thông tin chứng chỉ. Vui lòng nhập thủ công.",
    );
  }
  if (isConstructionCertificate && !practiceScopes.length) {
    suggestion.warnings.push("Chưa đọc được bảng lĩnh vực hành nghề. Vui lòng kiểm tra ảnh hoặc nhập từng lĩnh vực.");
  }
  return suggestion;
};

export const extractDocumentSuggestion = async (
  buffer: Buffer,
  mimeType: string,
  kind: OcrDocumentKind,
): Promise<OcrSuggestion> => {
  if (hasMissingExplicitCredentials()) {
    return getOcrUnavailableSuggestion();
  }

  const annotations = await extractAnnotations(buffer, mimeType, kind === "certificate");
  const text = getText(annotations);
  const suggestion =
    kind === "certificate"
      ? parseCertificate(text, annotations)
      : parseIdentity(text, kind);
  suggestion.confidence = averageConfidence(annotations);
  return suggestion;
};
