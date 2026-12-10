import type {
  AnnouncementBannerIcon,
  AnnouncementBannerTone,
} from './announcements.banner'

/** Banner presentation of an announcement delivered as a top-of-app banner. */
export type AnnouncementBanner = {
  tone: AnnouncementBannerTone
  icon: AnnouncementBannerIcon | null
  /** Last company-local day shown (YYYY-MM-DD, inclusive); null shows it until read. */
  expiresOn: string | null
}
export type AnnouncementSummary = {
  id: string
  title: string
  publishedAt: string
  showOnLogin: boolean
  banner: AnnouncementBanner | null
  readAt: string | null
}
export type AnnouncementDetail = AnnouncementSummary & {
  body: string
  isRecipient?: boolean
}
export type AnnouncementListItem = AnnouncementSummary & {
  authorName: string
  body: string
}
/** One unread, unexpired banner for the current recipient, with a bounded body excerpt. */
export type ActiveAnnouncementBanner = {
  id: string
  title: string
  excerpt: string
  publishedAt: string
  banner: AnnouncementBanner
}
