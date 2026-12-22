import { normalizeAgentAddressPart } from "../../utils/agentAddressFormatting";

export function isStandaloneGreeting(message: string) {
  return /^(?:chao(?: ban| handigo)?|xin chao(?: ban| handigo)?|hello|hi|hey)$/.test(
    message.toLocaleLowerCase("vi-VN").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .trim().replace(/[.!?…]+$/u, "").trim().replace(/\s+/g, " "),
  );
}

export function bookingDraftIntent(message: string) {
  const text = normalizeAgentAddressPart(message);
  if (/\b(?:chua muon|khong muon|khong can|chua can|dung|khoan) dat\b/.test(text)) return "read";
  const request = text.replace(/^(?:(?:xin )?chao(?: ban| handigo)?|hello|hi)\s+/, "");
  if (/^(?:toi |minh |em |anh |chi )?(?:(?:muon|can|se|dong y) )?(?:vui long |hay |cho toi |giup toi )?(?:dat|len lich|hen lich)\b/.test(request)
    && !/\b(?:nhu the nao|the nao|lam sao|bao nhieu|co duoc khong)\b/.test(request)) return "book";
  if (/\b(?:them|luu|sua|cap nhat)\b.*\b(?:vao so dia chi|trong so dia chi)\b/.test(request)
    && !/\b(?:khong luu|dung luu|ban nhap|don (?:nay|dang soan))\b/.test(request)) return "read";
  if (/\b(?:xem|liet ke|list|tra cuu|kiem tra|hoi|tim|tu van|tham khao|so sanh|bao nhieu|the nao|co .* khong)\b/.test(request)
    && !/^tiep tuc\b/.test(request)) return "read";
  return "other";
}
