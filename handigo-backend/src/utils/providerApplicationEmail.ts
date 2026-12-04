import type { ProviderApplicationType } from "../models/providerApplication.model";

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]!);

function getApplicationLink(actionUrl: string) {
  const base = process.env.FRONTEND_URL?.trim() || process.env.FRONTEND_URLS?.split(",")[0]?.trim();
  if (!base) return undefined;
  try {
    const origin = new URL(base);
    const link = new URL(actionUrl, origin);
    if (["https:", "http:"].includes(link.protocol) && link.origin === origin.origin && !link.username && !link.password) {
      return link.href;
    }
  } catch {
    return undefined;
  }
}

export function buildProviderApplicationEmail(input: {
  applicationId: string;
  applicationType: ProviderApplicationType;
  fullName: string;
  status: "approved" | "rejected";
  rejectionReason?: string;
  rejectionNotes?: string;
  actionUrl: string;
}) {
  const approved = input.status === "approved";
  const addingService = input.applicationType === "service_addition";
  const title = `${addingService ? "Hồ sơ bổ sung dịch vụ" : "Hồ sơ đăng ký làm thợ"} ${approved ? "đã được phê duyệt" : "đã bị từ chối"}`;
  const details = [
    `Xin chào ${input.fullName.trim() || "bạn"},`,
    `${title} trên Handigo.`,
    `Mã hồ sơ: ${input.applicationId}`,
  ];
  if (approved) {
    details.push(addingService
      ? "Các dịch vụ được duyệt đã được thêm vào hồ sơ thợ. Bạn có thể vào mục Hồ sơ để kiểm tra danh sách dịch vụ."
      : "Tài khoản của bạn đã được cấp quyền thợ. Vui lòng đăng nhập lại vào Handigo để mở trang dành cho thợ và hoàn tất thiết lập nhận việc.");
  } else {
    if (input.rejectionReason?.trim()) details.push(`Lý do từ chối: ${input.rejectionReason.trim()}`);
    if (input.rejectionNotes?.trim()) details.push(`Nội dung cần bổ sung: ${input.rejectionNotes.trim()}`);
    details.push(addingService
      ? "Vui lòng vào mục Hồ sơ thợ để xem lại yêu cầu và gửi yêu cầu bổ sung dịch vụ sau khi đã chỉnh sửa."
      : "Vui lòng mở hồ sơ đăng ký làm thợ, cập nhật thông tin theo hướng dẫn và gửi lại để Handigo xét duyệt.");
  }
  const link = getApplicationLink(input.actionUrl);
  const signoff = "Đội ngũ Handigo";
  const paragraphs = details.map((line) => `<p style="white-space:pre-wrap">${escapeHtml(line)}</p>`).join("");
  return {
    subject: `[Handigo] ${title}`,
    text: [...details, ...(link ? [`Xem hồ sơ trên Handigo: ${link}`] : []), signoff].join("\n\n"),
    html: `<!doctype html><html lang="vi"><head><meta charset="utf-8"></head><body style="font-family:Arial,sans-serif;color:#1f2937;line-height:1.6"><div style="max-width:640px;margin:auto;padding:24px"><h1 style="font-size:22px">${escapeHtml(title)}</h1>${paragraphs}${link ? `<p><a href="${escapeHtml(link)}">Xem hồ sơ trên Handigo</a></p>` : ""}<p>${signoff}</p></div></body></html>`,
  };
}
