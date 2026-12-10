import {
  IconAlertTriangle,
  IconCalendarEvent,
  IconCircleCheck,
  IconInfoCircle,
  IconRocket,
  IconSparkles,
  IconSpeakerphone,
  IconTool,
} from '@tabler/icons-react'
import type { Icon } from '@tabler/icons-react'
import type {
  AnnouncementBannerIcon,
  AnnouncementBannerTone,
} from '../announcements.banner'

type TonePresentation = {
  label: string
  /** Banner strip: tinted semantic surface with its paired foreground for contrast in both themes. */
  surface: string
  /** Icon tile inside the strip. */
  tile: string
  /** Small color sample used by the publisher's tone picker. */
  swatch: string
}

/**
 * Tones reuse the established badge status tokens (blue info, green success, orange warning,
 * red critical), so a banner never introduces its own palette.
 */
export const BANNER_TONES: Record<AnnouncementBannerTone, TonePresentation> = {
  info: {
    label: 'ინფორმაცია',
    surface:
      'border-badge-blue-foreground/15 from-badge-blue to-badge-blue/55 text-badge-blue-foreground',
    tile: 'bg-badge-blue-foreground/10 ring-badge-blue-foreground/20',
    swatch: 'bg-badge-blue-foreground',
  },
  success: {
    label: 'წარმატება',
    surface:
      'border-badge-green-foreground/15 from-badge-green to-badge-green/55 text-badge-green-foreground',
    tile: 'bg-badge-green-foreground/10 ring-badge-green-foreground/20',
    swatch: 'bg-badge-green-foreground',
  },
  warning: {
    label: 'გაფრთხილება',
    surface:
      'border-badge-orange-foreground/20 from-badge-orange to-badge-orange/55 text-badge-orange-foreground',
    tile: 'bg-badge-orange-foreground/10 ring-badge-orange-foreground/20',
    swatch: 'bg-badge-orange-foreground',
  },
  critical: {
    label: 'კრიტიკული',
    surface:
      'border-badge-red-foreground/20 from-badge-red to-badge-red/65 text-badge-red-foreground',
    tile: 'bg-badge-red-foreground/12 ring-badge-red-foreground/25',
    swatch: 'bg-badge-red-foreground',
  },
}

export const BANNER_ICONS: Record<
  AnnouncementBannerIcon,
  { label: string; icon: Icon }
> = {
  info: { label: 'ინფორმაცია', icon: IconInfoCircle },
  sparkles: { label: 'სიახლე', icon: IconSparkles },
  speakerphone: { label: 'განცხადება', icon: IconSpeakerphone },
  rocket: { label: 'გაშვება', icon: IconRocket },
  tool: { label: 'ტექნიკური სამუშაო', icon: IconTool },
  calendar: { label: 'თარიღი', icon: IconCalendarEvent },
  alert: { label: 'გაფრთხილება', icon: IconAlertTriangle },
  check: { label: 'დასრულებულია', icon: IconCircleCheck },
}
