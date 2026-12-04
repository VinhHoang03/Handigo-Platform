import { dirname, extname } from "node:path";
import { SaxesParser } from "saxes";
import { fromBufferPromise } from "yauzl";
import { extractPdfPageText } from "../../../services/ocr.service";
import { AppError } from "../../../utils/appError";

export const maxKnowledgeUploadBytes = 8 * 1024 * 1024;
const maxTextLength = 200_000;
const wordNamespaces = new Set([
  "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
  "http://purl.oclc.org/ooxml/wordprocessingml/main",
]);

async function extractWord(buffer: Buffer) {
  const archive = await fromBufferPromise(buffer, { lazyEntries: true, autoClose: false });
  try {
    if (archive.entryCount > 2000) throw new AppError("Tệp Word có quá nhiều thành phần.", 400);
    for await (const entry of archive.eachEntry()) {
      if (entry.fileName !== "word/document.xml") continue;
      if (entry.uncompressedSize > 4 * 1024 * 1024) throw new AppError("Nội dung tệp Word vượt giới hạn xử lý.", 400);
      const parser = new SaxesParser({ xmlns: true });
      const stream = await archive.openReadStreamPromise(entry);
      const parts: string[] = [];
      let readingText = false;
      let validRoot = false;
      let seenRoot = false;
      parser.on("doctype", () => { throw new AppError("Cấu trúc XML trong tệp Word không được hỗ trợ.", 400); });
      parser.on("opentag", (tag) => {
        if (!seenRoot) {
          seenRoot = true;
          validRoot = tag.local === "document" && wordNamespaces.has(tag.uri);
        }
        if (!wordNamespaces.has(tag.uri)) return;
        if (tag.local === "t") readingText = true;
        if (tag.local === "tab") parts.push("\t");
        if (tag.local === "br" || tag.local === "cr") parts.push("\n");
      });
      parser.on("text", (value) => { if (readingText) parts.push(value); });
      parser.on("closetag", (tag) => {
        if (!wordNamespaces.has(tag.uri)) return;
        if (tag.local === "t") readingText = false;
        if (tag.local === "p") parts.push("\n");
      });
      stream.setEncoding("utf8");
      for await (const part of stream) parser.write(part);
      parser.close();
      if (validRoot) return parts.join("");
      break;
    }
    throw new AppError("Tệp không chứa nội dung Word hợp lệ.", 400);
  } finally {
    archive.close();
  }
}

async function extractPdf(buffer: Buffer) {
  const { getDocument, VerbosityLevel } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const assets = dirname(require.resolve("pdfjs-dist/package.json")).replace(/\\/g, "/");
  const task = getDocument({
    data: new Uint8Array(buffer), useSystemFonts: false, useWasm: false, stopAtErrors: true,
    cMapUrl: `${assets}/cmaps/`, cMapPacked: true,
    standardFontDataUrl: `${assets}/standard_fonts/`, verbosity: VerbosityLevel.ERRORS,
  });
  const pages: string[] = [];
  const scannedPages: number[] = [];
  let length = 0;
  try {
    const document = await task.promise;
    if (document.numPages > 80) throw new AppError("Tệp PDF chỉ được có tối đa 80 trang.", 400);
    for (let number = 1; number <= document.numPages; number++) {
      const page = await document.getPage(number);
      const content = await page.getTextContent();
      const value = content.items.map((item) => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join("").trim();
      pages.push(value);
      if (!/[\p{L}\p{N}]/u.test(value)) scannedPages.push(number);
      length += value.length;
      page.cleanup();
      if (length > maxTextLength) throw new AppError("Nội dung tài liệu vượt quá 200.000 ký tự.", 400);
    }
  } finally {
    await task.destroy();
  }
  if (scannedPages.length > 5) throw new AppError("Tệp có hơn 5 trang cần OCR. Vui lòng chia tệp hoặc tải bản có sẵn lớp văn bản.", 400);
  if (scannedPages.length) {
    try {
      const texts = await extractPdfPageText(buffer, scannedPages);
      scannedPages.forEach((number, index) => { pages[number - 1] = texts[index] ?? ""; });
    } catch {
      throw new AppError("Chưa thể nhận dạng trang PDF scan. Hãy thử lại hoặc tải bản PDF có sẵn lớp văn bản.", 503);
    }
  }
  return { text: pages.join("\n\n"), usedOcr: scannedPages.length > 0 };
}

export async function extractKnowledgeUpload(file: Pick<Express.Multer.File, "originalname" | "buffer">) {
  const extension = extname(file.originalname).toLowerCase();
  const { buffer } = file;
  if (!buffer.length || buffer.length > maxKnowledgeUploadBytes) {
    throw new AppError("Tệp phải có nội dung và không vượt quá 8 MB.", 400);
  }
  const pdf = extension === ".pdf" && buffer.subarray(0, 5).toString() === "%PDF-";
  const word = extension === ".docx" && buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  if (!pdf && !word) throw new AppError("Chỉ hỗ trợ tệp PDF hoặc Word (.docx) hợp lệ.", 400);
  try {
    const result = pdf ? await extractPdf(buffer) : { text: await extractWord(buffer), usedOcr: false };
    const content = result.text.replace(/\x00/g, "").replace(/\r\n?/g, "\n").normalize("NFC").trim();
    if (!/[\p{L}\p{N}]/u.test(content)) throw new AppError("Không tìm thấy văn bản trong tài liệu.", 400);
    if (content.length > maxTextLength) throw new AppError("Nội dung tài liệu vượt quá 200.000 ký tự.", 400);
    return { content, usedOcr: result.usedOcr };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("Không thể đọc tài liệu. Vui lòng kiểm tra định dạng và mật khẩu bảo vệ tệp.", 400);
  }
}
