import { z } from "zod";
import { AgentBookingService } from "../../services/agentBooking.service";
import { uniqueBookingAddresses } from "../agent/booking-draft";
import { ToolRegistry } from "./tool-registry";
import type { ToolPolicy } from "./tool.interface";
import { searchServicesTool } from "./implementations/search-services.tool";
import { getRepairAdviceTool } from "./implementations/get-repair-advice.tool";
import { getServiceTool } from "./implementations/get-service.tool";
import { getPriceTool } from "./implementations/get-price.tool";
import { getAvailableTimesTool } from "./implementations/get-available-times.tool";
import { createBookingTool } from "./implementations/create-booking.tool";
import { cancelBookingTool } from "./implementations/cancel-booking.tool";
import { idSchema } from "./implementations/booking.schemas";
import { getAgentServiceCatalog } from "../../services/agentCatalog.service";
import { recordCustomerCache } from "../runtime/customer-runtime-metrics";
import { cancelPaymentTool, createPaymentTool, getPaymentStatusTool } from "./implementations/payment.tools";
import { createSupportTicketTool } from "./implementations/create-support-ticket.tool";
import { getMySupportTicketsTool } from "./implementations/get-my-support-tickets.tool";
import { getSupportTicketTool } from "./implementations/get-support-ticket.tool";
import { replySupportTicketTool } from "./implementations/reply-support-ticket.tool";
import { cancelSupportTicketTool } from "./implementations/cancel-support-ticket.tool";
import { createComplaintTool } from "./implementations/create-complaint.tool";
import { getMyComplaintsTool } from "./implementations/get-my-complaints.tool";
import { getComplaintTool } from "./implementations/get-complaint.tool";
import { cancelComplaintTool } from "./implementations/cancel-complaint.tool";
import { searchCustomerKnowledgeTool } from "./implementations/search-customer-knowledge.tool";
import { getSystemInfoTool } from "./implementations/get-system-info.tool";
import { getCancellationPreviewTool } from "./implementations/get-cancellation-preview.tool";
import { updateBookingDraftTool } from "./implementations/update-booking-draft.tool";
import { getBookingVouchersTool, listRatedServiceProvidersTool, searchBookingProvidersTool, saveBookingAddressTool } from "./implementations/booking-extras.tools";
import { getOrderProviderOptionsTool, selectOrderProviderTool, respondProviderReassignmentTool } from "./implementations/order-provider.tools";
import { searchMyBookingsTool, rebookBookingTool, getPreviousProvidersTool, getBookingRefundsTool } from "./implementations/booking-history.tools";
import { getBookingQuotationTool, rejectBookingQuotationTool } from "./implementations/quotation.tools";
import { getBookingProviderTool } from "./implementations/assigned-provider.tool";
import { getBookingFeedbackTool, submitBookingFeedbackTool, getFeedbackModerationTool } from "./implementations/feedback.tools";
import { discardUnpaidOrderTool } from "./implementations/discard-unpaid-order.tool";
import { bookingPlanTool } from "./implementations/booking-plan.tool";
import { addComplaintEvidenceTool } from "./implementations/complaint-evidence.tool";
import { getBookingRescheduleTool, requestBookingRescheduleTool, respondBookingRescheduleTool, cancelBookingRescheduleTool } from "./implementations/reschedule.tools";
import { getMyRewardsTool, getRewardHistoryTool, getMyRewardVouchersTool, redeemRewardTool,
  getMyWalletTool, getWalletHistoryTool, createWalletDepositTool, getWalletDepositStatusTool, cancelWalletDepositTool } from "./implementations/customer-account.tools";
import { getBookingArrivalEstimateTool } from "./implementations/arrival-estimate.tool";
import { analyzeRepairImagesTool } from "./implementations/analyze-repair-images.tool";
import { createReportTool, getReportContextTool, getMyReportsTool, getReportTool, cancelReportTool, addReportEvidenceTool } from "./implementations/report.tools";
import { getWithdrawalAccountsTool, createWithdrawalTool, getMyWithdrawalsTool, getWithdrawalTool } from "./implementations/withdrawal.tools";
import { deleteSavedAddressTool, setDefaultAddressTool } from "./implementations/address-book.tools";

export function registerTools(policies: Record<string, ToolPolicy>) {
  return new ToolRegistry(policies, true)
    .register(bookingPlanTool)
    .register(discardUnpaidOrderTool).register(getFeedbackModerationTool)
    .register(createReportTool).register(getReportContextTool).register(getMyReportsTool).register(getReportTool).register(cancelReportTool).register(addReportEvidenceTool)
    .register(getWithdrawalAccountsTool).register(createWithdrawalTool).register(getMyWithdrawalsTool).register(getWithdrawalTool)
    .register(deleteSavedAddressTool).register(setDefaultAddressTool)
    .register(getBookingRescheduleTool).register(requestBookingRescheduleTool).register(respondBookingRescheduleTool).register(cancelBookingRescheduleTool)
    .register(getMyRewardsTool).register(getRewardHistoryTool).register(getMyRewardVouchersTool).register(redeemRewardTool)
    .register(getMyWalletTool).register(getWalletHistoryTool).register(createWalletDepositTool).register(getWalletDepositStatusTool).register(cancelWalletDepositTool)
    .register(getBookingArrivalEstimateTool).register(analyzeRepairImagesTool)
    .register(getRepairAdviceTool)
    .register(getBookingProviderTool).register(getBookingFeedbackTool).register(submitBookingFeedbackTool).register(addComplaintEvidenceTool)
    .register(updateBookingDraftTool)
    .register(searchMyBookingsTool).register(rebookBookingTool).register(getPreviousProvidersTool).register(getBookingRefundsTool)
    .register(getBookingQuotationTool).register(rejectBookingQuotationTool)
    .register(getOrderProviderOptionsTool).register(selectOrderProviderTool).register(respondProviderReassignmentTool)
    .register(getBookingVouchersTool).register(searchBookingProvidersTool).register(listRatedServiceProvidersTool).register(saveBookingAddressTool)
    .register(createSupportTicketTool).register(getMySupportTicketsTool).register(getSupportTicketTool)
    .register(replySupportTicketTool).register(cancelSupportTicketTool)
    .register(createComplaintTool).register(getMyComplaintsTool).register(getComplaintTool).register(cancelComplaintTool)
    .register(searchCustomerKnowledgeTool).register(getSystemInfoTool).register(getCancellationPreviewTool)
    .register(searchServicesTool).register(getServiceTool)
    .register(createPaymentTool).register(getPaymentStatusTool).register(cancelPaymentTool)
    .register({ name: "get_service_catalog", description: "Xem tổng số dịch vụ đang hoạt động, danh sách dịch vụ và các dịch vụ phổ biến theo số đơn. Dùng khi khách hỏi nền tảng có bao nhiêu dịch vụ, có những dịch vụ nào hoặc dịch vụ phổ biến; không cần từ khóa.",
      inputSchema: z.object({}).strict(), mutates: false, requiresConfirmation: false, roles: ["CUSTOMER"],
      execute: () => getAgentServiceCatalog((hit) => recordCustomerCache("catalog", hit)) })
    .register(getPriceTool).register(getAvailableTimesTool).register(createBookingTool).register(cancelBookingTool)
    .register({ name: "get_addresses", description: "Lấy địa chỉ đã lưu của chính khách hàng để chọn địa chỉ đặt dịch vụ.",
      inputSchema: z.object({}).strict(), mutates: false, requiresConfirmation: false, roles: ["CUSTOMER"],
      execute: async (context) => {
        const lookup = () => AgentBookingService.addresses(context.user.id);
        const addresses = context.bookingAddressLookup
          ? await (context.bookingAddressLookup.value ??= lookup().catch((error) => {
            context.bookingAddressLookup!.value = undefined;
            throw error;
          })) : await lookup();
        return uniqueBookingAddresses(addresses, context.session?.bookingDraft?.values.addressId);
      } })
    .register({ name: "get_booking", description: "Kiểm tra trạng thái đơn theo ID do hệ thống cung cấp.",
      inputSchema: z.object({ orderId: idSchema }).strict(), mutates: false, requiresConfirmation: false, roles: ["CUSTOMER"],
      execute: (context, args) => AgentBookingService.getBooking(context.user.id, args.orderId) })
    .register({ name: "get_my_bookings", description: "Tìm tối đa 10 đơn gần nhất của khách, hỗ trợ tìm theo mã đơn trước khi hủy.",
      inputSchema: z.object({ search: z.string().trim().max(100).optional() }).strict(),
      mutates: false, requiresConfirmation: false, roles: ["CUSTOMER"],
      execute: (context, args) => AgentBookingService.bookings(context.user.id, args.search) });
}
