import { format } from 'date-fns'
import { ka } from 'date-fns/locale'
import type { ComplaintStatus } from './complaints.schemas'
import type { ComplaintUnread } from './complaints.rules'

export const complaintStatusLabels: Record<ComplaintStatus, string> = {
  new: 'ახალი',
  in_review: 'განხილვაში',
  resolved: 'მოგვარებული',
  closed: 'დახურული',
}
/** Explains what saving the review form will do, so closed and resolved are not confused. */
export function complaintStatusChangeHint(
  current: ComplaintStatus,
  next: ComplaintStatus,
) {
  if (next === current)
    return 'მხოლოდ კომენტარი დაემატება. სტატუსი არ შეიცვლება.'
  if (next === 'in_review')
    return current === 'new'
      ? 'საჩივარი განხილვაში გადავა და თანამშრომელი ნახავს თქვენს კომენტარს.'
      : 'საჩივარი ხელახლა გაიხსნება განსახილველად.'
  if (next === 'resolved')
    return 'პრობლემა მოგვარებულია. კომენტარში აღწერეთ, რა გაკეთდა.'
  if (next === 'closed')
    return 'საჩივარი დაიხურება მოგვარების გარეშე, მაგალითად, თუ არ დადასტურდა ან ქმედებას არ საჭიროებს. კომენტარში მიუთითეთ მიზეზი.'
  return ''
}
export const complaintStatusVariants = {
  new: 'yellow',
  in_review: 'orange',
  resolved: 'green',
  closed: 'secondary',
} as const
/** Red marks a complaint the reviewer never opened; sky marks new activity since the last read. */
export const complaintUnreadLabels: Record<ComplaintUnread, string> = {
  complaint: 'ახალი საჩივარი',
  activity: 'ახალი კომენტარი',
}
export const complaintUnreadDotClasses: Record<ComplaintUnread, string> = {
  complaint: 'bg-destructive',
  activity: 'bg-badge-sky',
}
export const complaintCategoryLabels = {
  conditions: 'სამუშაო პირობები',
  equipment: 'აღჭურვილობა',
  conduct: 'სამუშაო ურთიერთობები',
  other: 'სხვა',
}
export const complaintVisibilityLabels = {
  standard: 'HR, ადმინისტრატორი, მფლობელი და მინიჭებული ხელმძღვანელი',
  hr_only: 'მხოლოდ HR და კომპანიის მფლობელი',
}
export const complaintActionLabels = {
  created: 'რეგისტრაცია',
  reply: 'პასუხი',
  assigned: 'პასუხისმგებლის მინიჭება',
  status_changed: 'სტატუსის ცვლილება',
}
const complaintDateParts = new Intl.DateTimeFormat(
  'en-GB-u-ca-gregory-nu-latn',
  {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Tbilisi',
  },
)

function tbilisiParts(value: string) {
  const parts = complaintDateParts.formatToParts(new Date(value))
  return (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)!.value
}
/** Company-local calendar day, e.g. 8 დეკემბერი 2026. Explicit Georgian month names also work without Georgian ICU data. */
export function complaintDay(value: string) {
  const part = tbilisiParts(value)
  const calendarDate = new Date(
    Number(part('year')),
    Number(part('month')) - 1,
    Number(part('day')),
    12,
  )
  return format(calendarDate, 'd MMMM yyyy', { locale: ka })
}
/** Company-local 24-hour time, e.g. 22:52. */
export function complaintTime(value: string) {
  const part = tbilisiParts(value)
  return `${part('hour')}:${part('minute')}`
}
export function complaintDate(value: string) {
  return `${complaintDay(value)}, ${complaintTime(value)}`
}
/** Up to two Georgian-uppercased initials for avatar fallbacks. */
export function complaintInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.slice(0, 1))
    .join('')
    .toLocaleUpperCase('ka')
}
