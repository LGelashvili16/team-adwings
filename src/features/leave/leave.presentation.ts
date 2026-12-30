import { addDays, format, parseISO } from 'date-fns'
import { ka } from 'date-fns/locale'
import { isSingleDayLeave } from './leave.rules'
import type { SingleDayLeaveKind } from './leave.rules'
import type { AbsenceKind, LeaveKind } from './leave.types'

export const kindLabels = {
  day_off: 'Day off',
  unpaid_day_off: 'უხელფასო Day off',
  vacation: 'შვებულება',
  sick_leave: 'ბიულეტენი',
  unpaid_leave: 'უხელფასო შვებულება',
  early_leave: 'ადრე წასვლა',
} as const
/** Request types as the request form groups them. */
export const leaveKindGroups = [
  { label: 'Day off-ები', kinds: ['day_off', 'unpaid_day_off'] },
  { label: 'შვებულებები', kinds: ['vacation', 'unpaid_leave'] },
  { label: 'სხვა', kinds: ['sick_leave', 'early_leave'] },
] as const satisfies ReadonlyArray<{
  label: string
  kinds: ReadonlyArray<LeaveKind>
}>
/** Possessive form of each request type, used to open notification titles. */
const kindPossessives = {
  day_off: 'Day off-ის',
  unpaid_day_off: 'უხელფასო Day off-ის',
  vacation: 'შვებულების',
  sick_leave: 'ბიულეტენის',
  unpaid_leave: 'უხელფასო შვებულების',
  early_leave: 'ადრე წასვლის',
} as const
export type LeaveNotificationAction =
  'created' | 'approved' | 'rejected' | 'modified' | 'cancelled' | 'closed'
/** Notification titles name the actual request type instead of a generic absence. */
export function leaveNotificationTitle(
  kind: keyof typeof kindLabels,
  action: LeaveNotificationAction,
) {
  const subject = kindPossessives[kind]
  switch (action) {
    case 'created':
      return `${subject} მოთხოვნა მიღებულია`
    case 'approved':
      return `${subject} მოთხოვნა დამტკიცდა`
    case 'rejected':
      return `${subject} მოთხოვნა უარყოფილია`
    case 'modified':
      return isSingleDayLeave(kind)
        ? `${subject} თარიღი შეიცვალა`
        : `${subject} თარიღები შეიცვალა`
    case 'cancelled':
      return `${subject} მოთხოვნა გაუქმდა`
    case 'closed':
      return `${subject} დასრულება დაფიქსირდა`
  }
}
export const kindAccentClasses = {
  day_off:
    'bg-sky-500/12 text-sky-600 ring-sky-500/20 dark:bg-sky-400/12 dark:text-sky-400 dark:ring-sky-400/20',
  unpaid_day_off:
    'bg-orange-500/12 text-orange-600 ring-orange-500/20 dark:bg-orange-400/12 dark:text-orange-400 dark:ring-orange-400/20',
  vacation:
    'bg-amber-500/12 text-amber-600 ring-amber-500/20 dark:bg-amber-400/12 dark:text-amber-400 dark:ring-amber-400/20',
  sick_leave:
    'bg-violet-500/12 text-violet-600 ring-violet-500/20 dark:bg-violet-400/12 dark:text-violet-400 dark:ring-violet-400/20',
  unpaid_leave:
    'bg-rose-500/12 text-rose-600 ring-rose-500/20 dark:bg-rose-400/12 dark:text-rose-400 dark:ring-rose-400/20',
  early_leave:
    'bg-teal-500/12 text-teal-600 ring-teal-500/20 dark:bg-teal-400/12 dark:text-teal-400 dark:ring-teal-400/20',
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
  unpaid_day_off: 'დღეს უხელფასო Day off გაქვთ',
  vacation: 'დღეს შვებულებაში ხართ',
  sick_leave: 'დღეს ბიულეტენზე ხართ',
  unpaid_leave: 'დღეს უხელფასო შვებულებაში ხართ',
} as const
/** Title of the dialog shown before working during an approved absence. */
export const workDuringLeaveTitles = {
  day_off: 'Day off-ის დროს მუშაობა',
  unpaid_day_off: 'უხელფასო Day off-ის დროს მუშაობა',
  vacation: 'შვებულების დროს მუშაობა',
  sick_leave: 'ბიულეტენის დროს მუშაობა',
  unpaid_leave: 'უხელფასო შვებულების დროს მუშაობა',
} as const
/** Status badge of a day covered by an approved absence. */
export const absenceStatusBadges = {
  day_off: { label: 'Day off', variant: 'secondary' },
  unpaid_day_off: { label: 'უხელფასო Day off', variant: 'secondary' },
  vacation: { label: 'შვებულება', variant: 'blue' },
  sick_leave: { label: 'ბიულეტენი', variant: 'blue' },
  unpaid_leave: { label: 'უხელფასო შვებულება', variant: 'secondary' },
} as const
/** Confirmation asked before working during an approved absence. */
export const workDuringLeaveConfirmations = {
  day_off: 'დაადასტურეთ Day off-ის დროს მუშაობის დაწყება.',
  unpaid_day_off: 'დაადასტურეთ უხელფასო Day off-ის დროს მუშაობის დაწყება.',
  vacation: 'დაადასტურეთ შვებულების დროს მუშაობის დაწყება.',
  sick_leave: 'დაადასტურეთ ბიულეტენის დროს მუშაობის დაწყება.',
  unpaid_leave: 'დაადასტურეთ უხელფასო შვებულების დროს მუშაობის დაწყება.',
} as const
export function formatLeaveEndDate(value: string | null) {
  return value ? formatLeaveDate(value) : 'მიმდინარე'
}

/**
 * States that the end date is itself a day of leave, and names the first day after it. People
 * otherwise read the end date as the day they return.
 */
export function lastLeaveDayNote(
  kind: Exclude<LeaveKind, SingleDayLeaveKind>,
  endDate: string | null,
) {
  const [subject, inside] =
    kind === 'sick_leave'
      ? ['ბიულეტენის', 'ბიულეტენში']
      : ['შვებულების', 'შვებულებაში']
  if (!endDate)
    return `დასრულების თარიღი ${subject} ბოლო დღეა და ისიც ${inside} ითვლება.`
  const next = format(addDays(parseISO(endDate), 1), 'd MMMM', { locale: ka })
  return `${format(parseISO(endDate), 'd MMMM', { locale: ka })} ${subject} ბოლო დღეა და ისიც ${inside} ითვლება. ${next} უკვე აღარ შედის.`
}

/** What cancelling an approved one-day request changes, shown before the reviewer confirms. */
export const approvedCancellationEffects = {
  day_off:
    'დღე ისევ ჩვეულებრივ დღედ ჩაითვლება, გამოყენებული Day off კი თანამშრომლის ნაშთს დაუბრუნდება.',
  unpaid_day_off:
    'დღე ისევ ჩვეულებრივ დღედ ჩაითვლება და ფიქსირებულ ხელფასს აღარ დააკლდება.',
  vacation:
    'დღე ისევ ჩვეულებრივ დღედ ჩაითვლება, ჩამოჭრილი დღე კი შვებულების ნაშთს დაუბრუნდება.',
  sick_leave: 'დღე ისევ ჩვეულებრივ დღედ ჩაითვლება.',
  unpaid_leave:
    'დღე ისევ ჩვეულებრივ დღედ ჩაითვლება და ფიქსირებულ ხელფასს აღარ დააკლდება.',
} as const satisfies Record<AbsenceKind, string>

/** Compact note that the vacation total already contains the day offs (24 = 21 + 3), with a fuller screen-reader text. */
export function includedDayOffNote(balance: { includedDayOffDays: number }) {
  if (balance.includedDayOffDays < 1) return null
  return {
    text: `(${balance.includedDayOffDays} Day off)`,
    description: `მოიცავს ${balance.includedDayOffDays} Day off-ს`,
  }
}
