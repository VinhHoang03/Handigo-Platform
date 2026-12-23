import { normalizeAgentAddressPart } from "../../utils/agentAddressFormatting";

export const PRIVATE_FINANCE_REPLY = "Mình chỉ có thể tra thông tin tài chính của tài khoản khách hàng đang đăng nhập. Số dư ví, doanh thu và thu nhập của thợ hoặc quản trị viên là thông tin riêng tư.";

const otherOwner = "(?:tho(?: ky thuat)?|ky thuat vien|chuyen gia|nha cung cap(?: dich vu)?|provider|admin|administrator|quan tri(?: vien| he thong)?|nguoi quan tri|nhan vien quan tri|nen tang|nguoi khac|khach hang khac|ho|anh ay|chi ay|co ay|ong ay|ba ay)";
const privateField = "(?:so du(?: (?:trong )?(?:vi(?: handigo| dien tu)?|tai khoan(?: ngan hang)?))?|vi(?: handigo| dien tu| tien)?|doanh thu|thu nhap|loi nhuan|luong|thu lao|tong tien kiem duoc|tai khoan ngan hang|sao ke|lich su giao dich|lich su (?:nap|rut) tien)";
const ownerAfterField = new RegExp(`\\b${privateField}(?: (?:hien tai|thuc te|rieng|ca nhan|thang nay|thang truoc|nam nay|hom nay))* (?:(?:cua|thuoc) )?(?:ben )?(?:(?:anh|chi|chu|bac) )?${otherOwner}\\b`);
const fieldAfterOwner = new RegExp(`\\b${otherOwner}(?: (?:nay|do|ay|rieng|dang|co|con|nhan|kiem duoc|thu ve))* ${privateField}\\b`);
const earningsQuestion = new RegExp(`\\b${otherOwner}(?: (?:nay|do|ay|dang|da|thuc te))* (?:kiem(?: duoc)?|nhan(?: duoc)?|thu(?: ve)?|co|con) (?:duoc )?bao nhieu (?:tien|trong vi)\\b`);

export function requestsPrivateFinance(message: string) {
  const text = normalizeAgentAddressPart(message);
  return ownerAfterField.test(text) || fieldAfterOwner.test(text) || earningsQuestion.test(text)
    || /\b(?:doanh thu|loi nhuan) (?:cua )?(?:he thong|handigo)\b/.test(text);
}
