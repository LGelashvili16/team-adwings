import { z } from 'zod'

/**
 * How much recent notification history a company-wide cleanup keeps.
 * The shortest choice is one week on purpose: attendance reminders use existing notification rows
 * to avoid repeating a reminder for the same session or work day, so recent rows must survive cleanup.
 */
export const notificationRetentionPeriodSchema = z.enum(
  ['1w', '2w', '1m', '3m', '6m', '1y'],
  { error: 'აირჩიეთ შესანახი პერიოდი.' },
)
export type NotificationRetentionPeriod = z.infer<
  typeof notificationRetentionPeriodSchema
>

/** Calendar lengths matching the labels, applied with PostgreSQL interval arithmetic on the server clock. */
export const notificationRetentionIntervals: Record<
  NotificationRetentionPeriod,
  { weeks: number; months: number; years: number }
> = {
  '1w': { weeks: 1, months: 0, years: 0 },
  '2w': { weeks: 2, months: 0, years: 0 },
  '1m': { weeks: 0, months: 1, years: 0 },
  '3m': { weeks: 0, months: 3, years: 0 },
  '6m': { weeks: 0, months: 6, years: 0 },
  '1y': { weeks: 0, months: 0, years: 1 },
}

export const notificationRetentionLabels: Record<
  NotificationRetentionPeriod,
  string
> = {
  '1w': 'ბოლო 1 კვირა',
  '2w': 'ბოლო 2 კვირა',
  '1m': 'ბოლო 1 თვე',
  '3m': 'ბოლო 3 თვე',
  '6m': 'ბოლო 6 თვე',
  '1y': 'ბოლო 1 წელი',
}

export const defaultNotificationRetentionPeriod: NotificationRetentionPeriod =
  '1m'

export const notificationCleanupSchema = z.strictObject(
  { retentionPeriod: notificationRetentionPeriodSchema },
  { error: 'გასუფთავების პარამეტრები არასწორია.' },
)
export type NotificationCleanupInput = z.infer<typeof notificationCleanupSchema>
