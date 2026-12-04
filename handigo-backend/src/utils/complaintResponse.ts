export const COMPLAINT_RESPONSE_HOURS = 48;

export const getComplaintResponseDueAt = (createdAt: Date) =>
  new Date(new Date(createdAt).getTime() + COMPLAINT_RESPONSE_HOURS * 60 * 60 * 1000);
