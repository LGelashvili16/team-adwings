/**
 * Days an inbox notification is kept before the daily retention task deletes it for every account.
 * Shared by the server task and the notifications page explanation so both always state the same rule.
 * Attendance reminders check existing notification rows to avoid sending the same reminder twice,
 * so this must stay far longer than any reminder's lifetime (one work day or one open session).
 */
export const notificationRetentionDays = 30
