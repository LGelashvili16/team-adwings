/**
 * Client-safe banner vocabulary shared by Zod validation, the database check constraints and
 * the UI. Tones carry meaning (not free colors), so every banner keeps readable contrast in both
 * themes. Icons are a curated key list so the bundle never needs the whole Tabler set.
 */
export const ANNOUNCEMENT_BANNER_TONES = [
  'info',
  'success',
  'warning',
  'critical',
] as const
export type AnnouncementBannerTone = (typeof ANNOUNCEMENT_BANNER_TONES)[number]

export const ANNOUNCEMENT_BANNER_ICONS = [
  'info',
  'sparkles',
  'speakerphone',
  'rocket',
  'tool',
  'calendar',
  'alert',
  'check',
] as const
export type AnnouncementBannerIcon = (typeof ANNOUNCEMENT_BANNER_ICONS)[number]

/** Icon preselected when a publisher picks a tone; they can still choose another one or none. */
export const DEFAULT_BANNER_ICON: Record<
  AnnouncementBannerTone,
  AnnouncementBannerIcon
> = {
  info: 'info',
  success: 'check',
  warning: 'alert',
  critical: 'alert',
}

/** Banner expiry days are company-local calendar days. */
export const ANNOUNCEMENT_TIMEZONE = 'Asia/Tbilisi'

/** Characters of the body sent with an active banner; the full text opens in the reader. */
export const BANNER_EXCERPT_LENGTH = 280

/**
 * Banners shown on top of the app at once, most important first. More would push the page
 * itself out of view on a phone; the rest wait their turn and appear as these are confirmed.
 */
export const MAX_VISIBLE_BANNERS = 3
