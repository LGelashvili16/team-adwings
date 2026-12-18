import { z } from 'zod'

/** Stable topic identifiers used in the `topic` URL parameter. Their titles live in the guide content. */
export const guideTopicIds = [
  'clock',
  'auto-checkout',
  'clock-block',
  'review',
  'schedule',
  'timesheets',
  'leave',
  'business-trips',
  'payroll',
  'employees',
  'devices',
  'gps',
  'jobs',
  'teams',
  'announcements',
  'complaints',
  'notifications',
  'servers',
] as const
export const guideTopicIdSchema = z.enum(guideTopicIds, {
  error: 'სახელმძღვანელოს თემა არასწორია.',
})
export type GuideTopicId = z.infer<typeof guideTopicIdSchema>
export const defaultGuideTopic: GuideTopicId = 'clock'

/** An unknown or edited topic falls back to the first topic instead of an error page. */
export const guideSearchSchema = z.object({
  topic: guideTopicIdSchema.optional().catch(undefined),
})
