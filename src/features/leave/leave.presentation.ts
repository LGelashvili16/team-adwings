import { format, parseISO } from 'date-fns'
import { ka } from 'date-fns/locale'

export const kindLabels = {
  day_off: 'Day off',
  vacation: 'შვებულება',
  sick_leave: 'ბიულეტენი',
} as const
export const kindAccentClasses = {
  day_off:
    'bg-sky-500/12 text-sky-600 ring-sky-500/20 dark:bg-sky-400/12 dark:text-sky-400 dark:ring-sky-400/20',
  vacation:
    'bg-amber-500/12 text-amber-600 ring-amber-500/20 dark:bg-amber-400/12 dark:text-amber-400 dark:ring-amber-400/20',
  sick_leave:
    'bg-violet-500/12 text-violet-600 ring-violet-500/20 dark:bg-violet-400/12 dark:text-violet-400 dark:ring-violet-400/20',
} as const
export const statusLabels = {
  pending: 'მოლოდინში',
  approved: 'დამტკიცებული',
  rejected: 'უარყოფილი',
  cancelled: 'გაუქმებული',
} as const
export const statusVariants = {
  pending: 'yellow',
  approved: 'green',
  rejected: 'red',
  cancelled: 'secondary',
} as const
export function formatLeaveDate(value: string) {
  // The bundled locale keeps date-only labels Georgian even when the browser lacks Georgian Intl data.
  return format(parseISO(value), 'd MMMM yyyy', { locale: ka })
}

export const todayLeaveMessages = {
  day_off: 'დღეს Day off გაქვთ',
  vacation: 'დღეს შვებულებაში ხართ',
  sick_leave: 'დღეს ბიულეტენზე ხართ',
} as const
export function formatLeaveEndDate(value: string | null) {
  return value ? formatLeaveDate(value) : 'მიმდინარე'
}

/** Compact note that the vacation total already contains the day offs (24 = 21 + 3), with a fuller screen-reader text. */
export function includedDayOffNote(balance: { includedDayOffDays: number }) {
  if (balance.includedDayOffDays < 1) return null
  return {
    text: `(${balance.includedDayOffDays} Day off)`,
    description: `მოიცავს ${balance.includedDayOffDays} Day off-ს`,
  }
}
