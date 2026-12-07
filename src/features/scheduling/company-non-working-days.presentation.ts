import { format, parseISO } from 'date-fns'
import { ka } from 'date-fns/locale'

/** `ხუთშაბათი` style weekday of a calendar date, independent of the browser timezone. */
export function georgianWeekday(date: string) {
  return format(parseISO(date), 'EEEE', { locale: ka })
}

/** `1 იანვ.` style compact day and month for list badges. */
export function compactDayMonth(date: string) {
  return {
    day: format(parseISO(date), 'd', { locale: ka }),
    month: format(parseISO(date), 'MMM', { locale: ka }),
  }
}

/** `8 - 10 დეკემბერი 2026` style label of an inclusive range; one date when it is a single day. */
export function formatDateRange(startDate: string, endDate: string) {
  const start = parseISO(startDate)
  const end = parseISO(endDate)
  const full = (date: Date) => format(date, 'd MMMM yyyy', { locale: ka })
  if (startDate === endDate) return full(start)
  if (startDate.slice(0, 7) === endDate.slice(0, 7))
    return `${format(start, 'd', { locale: ka })} - ${full(end)}`
  if (startDate.slice(0, 4) === endDate.slice(0, 4))
    return `${format(start, 'd MMMM', { locale: ka })} - ${full(end)}`
  return `${full(start)} - ${full(end)}`
}
