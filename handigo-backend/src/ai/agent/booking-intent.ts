import { normalizeAgentAddressPart } from "../../utils/agentAddressFormatting";
import type { BookingDraftPatch } from "./booking-draft";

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

export function isStandaloneAddressBookRequest(message: string) {
  const text = normalizeAgentAddressPart(message);
  if (bookingDraftIntent(message) === "book"
    || /\b(?:khong luu|dung luu|ban nhap|cho (?:don|lich hen)|don (?:nay|dang soan)|va (?:dat|doi|doi lich|hen))\b/.test(text)) return false;
  return /\b(?:them|luu|sua|cap nhat)\b.*\b(?:vao so dia chi|trong so dia chi)\b/.test(text)
    || /^(?:(?:toi|minh|em|anh|chi) )?(?:(?:muon|can|vui long|hay|giup toi) )*(?:them|luu|tao) (?:mot )?dia chi\b/.test(text);
}

export function simpleServiceBooking(message: string, receivedAt: string): BookingDraftPatch | undefined {
  if (bookingDraftIntent(message) !== "book") return;
  const request = /^(?:(?:tôi|toi|mình|minh|em|anh|chị|chi)\s+(?:muốn|muon|cần|can)\s+)?(?:đặt|dat|lên lịch|len lich|hẹn lịch|hen lich)\s+(?:(?:cho tôi|cho toi|giúp tôi|giup toi)\s+)?(?:(?:đơn|don|lịch|lich)\s+)?(?:(?:dịch vụ|dich vu)\s+)?(.+)$/iu
    .exec(message.trim().replace(/[.!?…]+$/u, "").replace(/\s+(?:cho tôi|giúp tôi|nhé|với)$/iu, ""));
  if (!request) return;
  const details = /^(.*?)(?:\s+((?:vào|vao|lúc|luc|tại|tai|ở)\s+.+))?$/iu.exec(request[1]);
  if (!details) return;
  const [, serviceText, rest] = details;
  let service = serviceText;
  const boundary = rest?.search(/^(?:tại|tai|ở)\s/iu.test(rest)
    ? /\s+(?=(?:vào|vao|lúc|luc)\s+)/iu : /\s+(?=(?:tại|tai|ở)\s+)/iu) ?? -1;
  const fields = !rest ? [] : boundary < 0 ? [rest] : [rest.slice(0, boundary), rest.slice(boundary).trimStart()];
  let schedule: BookingDraftPatch | undefined;
  for (const suffix of service.matchAll(/\s+(?=(?:\d|(?:ngày|ngay|hôm|hom|sáng|sang|chiều|chieu|tối|toi)\s))/giu)) {
    schedule = relativeDraftSchedule(service.slice(suffix.index + suffix[0].length), receivedAt);
    if (schedule) {
      service = service.slice(0, suffix.index);
      break;
    }
  }
  const name = normalizeAgentAddressPart(service);
  if (name.length < 3 || service.length > 100 || fields.length > 2
    || /^(?:lai|them|don|dich vu|lich|ngay|cho|giup)(?:\s|$)/.test(name)
    || /[,;!?]/.test(service) || /[\d]|\b(?:va|hoac|kem|sau do|thanh toan|voucher|ma giam gia|ngay mai|ngay kia|ngay mot)\b/.test(name)) return;

  let addressPreference: string | undefined;
  for (const field of fields) {
    if (/^(?:tại|tai|ở)\s/iu.test(field)) {
      if (addressPreference) return;
      addressPreference = field.replace(/^(?:tại|tai|ở)\s+/iu, "").trim();
      if (!addressPreference || addressPreference.length > 300 || /\b(?:thanh toan|voucher|ma giam gia|sau do|hoac)\b/.test(normalizeAgentAddressPart(addressPreference))) return;
    } else {
      if (schedule) return;
      schedule = relativeDraftSchedule(field, receivedAt);
      if (!schedule) return;
    }
  }
  const airConditioner = /^(ve sinh|sua chua|sua) (?:dieu hoa|may lanh)$/.exec(name);
  const serviceQuery = airConditioner ? airConditioner[1] === "ve sinh" ? "Vệ sinh điều hòa" : "Sửa chữa điều hòa" : service.trim();
  return { mode: "update", serviceQuery, ...schedule, ...(addressPreference ? { addressPreference } : {}) };
}

export function simpleDraftUpdate(message: string, receivedAt: string): BookingDraftPatch | undefined {
  const normalized = normalizeAgentAddressPart(message).replace(/ (?:nhe|voi|giup toi)$/, "");
  const payment = /^(?:(?:doi(?: (?:phuong thuc )?thanh toan)? (?:sang|thanh)|chon|thanh toan(?: bang)?) )?(chuyen khoan|tien mat|vi handigo)$/.exec(normalized);
  if (payment) return { mode: "update", paymentMethod: payment[1] === "chuyen khoan" ? "bank" : payment[1] === "tien mat" ? "cash" : "wallet" };
  if (/^(?:(?:doi sang|doi thanh|chon) )?dat ngay$/.test(normalized)) return { mode: "update", orderType: "normal" };
  const quantity = /^(?:(?:doi|sua|cap nhat) )?so luong (?:(?:thanh|sang) )?(\d{1,2})$/.exec(normalized);
  if (quantity && Number(quantity[1]) > 0) return { mode: "update", quantity: Number(quantity[1]) };

  // Giữ nguyên dấu và cách viết của địa chỉ để chuyển cho bộ tra cứu.
  const addressChange = /^(?:đổi|thay|sửa|cập nhật|doi|sua|cap nhat)\s+(?:địa chỉ|dia chi)\s+(?:sang|thành|thanh|mới là|moi la)\s+(.+)$/iu
    .exec(message.trim().replace(/[.!?…]+$/u, "").replace(/\s+(?:nhé|với|giúp tôi)$/iu, ""));
  if (addressChange && !isStandaloneAddressBookRequest(message)) {
    const [address, time, extra] = addressChange[1].split(/(?:\s+(?:và|va)\s+|[,;]\s*)(?=(?:đổi|thay|dời|doi)\s+(?:lịch|giờ|thời gian|lich|gio|thoi gian)(?:\s|$))/iu);
    const addressPreference = address.trim();
    if (extra !== undefined || addressPreference.length > 300
      || /\b(?:va|hoac|kem|cho don|ban nhap|so dia chi|thanh toan|voucher)\b/.test(normalizeAgentAddressPart(addressPreference))) return;
    const schedule = time ? relativeDraftSchedule(time, receivedAt) : undefined;
    if (!time || schedule) return { mode: "update", addressPreference, ...schedule };
    return;
  }
  return relativeDraftSchedule(message, receivedAt);
}

const relativeDate = "(?:hom nay|nay|(?:ngay )?mai|ngay (?:mot|kia))";
const relativeDayPattern = `(?:${relativeDate}|mot|kia)`;
const relativeHourPattern = "(\\d{1,2})\\s*(?:gio|h)(?:\\s*(\\d{1,2})(?: phut)?)?(?: (sang|chieu|toi))?";
const relativeHourFirst = new RegExp(`^${relativeHourPattern} (${relativeDayPattern})$`);
const relativeDayFirst = new RegExp(`^(${relativeDayPattern})(?: luc)? ${relativeHourPattern}$`);
const relativeWindow = new RegExp(`^(?:buoi )?(sang|chieu|toi) (${relativeDayPattern})$`);
const relativeDayOnly = new RegExp(`^(${relativeDate})$`);

export function bookingCalendar(receivedAt: string) {
  const timestamp = Date.parse(receivedAt);
  if (!Number.isFinite(timestamp)) return;
  // Mốc ngày lấy theo giờ Việt Nam tại lúc nhận tin để không đổi khi tiếp tục sau nửa đêm.
  const localDate = (offsetDays: number) => new Date(timestamp + (7 + 24 * offsetDays) * 60 * 60 * 1000).toISOString().slice(0, 10);
  return { today: localDate(0), tomorrow: localDate(1), dayAfterTomorrow: localDate(2) };
}

function relativeDraftSchedule(message: string, receivedAt: string): BookingDraftPatch | undefined {
  const schedule = normalizeAgentAddressPart(message.replace(/(\d):(?=\d{2}\b)/g, "$1h"))
    .replace(/^(?:(?:doi|thay) (?:lich|gio|thoi gian)(?: sang| thanh)?|hen(?: vao)?|vao|luc) /, "").replace(/ (?:nhe|voi|giup toi)$/, "");
  const calendar = bookingCalendar(receivedAt);
  if (!calendar) return;
  const calendarDate = (day: string) => /(?:mot|kia)$/.test(day) ? calendar.dayAfterTomorrow : day.endsWith("mai") ? calendar.tomorrow : calendar.today;
  const windows = { sang: "morning", chieu: "afternoon", toi: "evening" } as const;
  const window = relativeWindow.exec(schedule);
  if (window) return { mode: "update", scheduleDate: calendarDate(window[2]), timeWindow: windows[window[1] as keyof typeof windows], schedulePreference: null };
  const dayOnly = relativeDayOnly.exec(schedule);
  if (dayOnly) return { mode: "update", scheduleDate: calendarDate(dayOnly[1]), timeWindow: null, schedulePreference: null };

  const time = relativeHourFirst.exec(schedule);
  const leadingDay = time ? null : relativeDayFirst.exec(schedule);
  const parsed = time?.slice(1) ?? (leadingDay && [...leadingDay.slice(2), leadingDay[1]]);
  if (!parsed) return;
  const [hours, minutes = "0", period, day] = parsed;
  let hour = Number(hours);
  const minute = Number(minutes);
  if (hour > 23 || minute > 59 || (period && hour === 0) || (period === "sang" && hour >= 12)) return;
  if ((period === "chieu" || period === "toi") && hour < 12) hour += 12;
  const scheduledAt = `${calendarDate(day)}T${String(hour).padStart(2, "0")}:${minutes.padStart(2, "0")}:00+07:00`;
  return { mode: "update", scheduledAt, timeWindow: null };
}
