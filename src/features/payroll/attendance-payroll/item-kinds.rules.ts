import type { PayrollAttendanceItemKind } from '#/db/schema/payroll/payroll-attendance.schema'
import type {
  AttendancePayrollItem,
  AttendancePayrollItemKind,
} from '../attendance-payroll.types'

/**
 * Business trip items are automatic: saving the trip is HR's decision (decision 7 of
 * docs/business-trips/business-trips-tasks.md), so they never take a review decision. Kept apart
 * from the item builders so browser code can use it without the server-side hashing.
 */
export function isBusinessTripItemKind(
  kind: AttendancePayrollItemKind,
): kind is 'business_trip_day' | 'business_trip_pay' {
  return kind === 'business_trip_day' || kind === 'business_trip_pay'
}

/** Kinds a reviewer can approve, adjust or void: every calculated kind except the trip items. */
export function isDecidableItemKind(
  kind: AttendancePayrollItemKind,
): kind is PayrollAttendanceItemKind {
  return !isBusinessTripItemKind(kind)
}

/**
 * Business trip amounts of a set of items, for a half-month or week slice: the hourly trip days
 * (part of the salary) and the trip money outside it, with its parts.
 */
export function sumBusinessTripItems(items: readonly AttendancePayrollItem[]) {
  const totals = {
    businessTripDaySeconds: 0,
    businessTripDayAmountMinor: 0,
    businessTripPayMinor: 0,
    businessTripAllowanceMinor: 0,
    businessTripTravelSeconds: 0,
    businessTripTravelAmountMinor: 0,
    businessTripRestDayAmountMinor: 0,
    businessTripDays: 0,
  }
  for (const item of items) {
    const trip = item.formula.businessTrip
    if (item.itemKind === 'business_trip_day') {
      totals.businessTripDaySeconds += item.effectiveSeconds ?? 0
      totals.businessTripDayAmountMinor += item.effectiveAmountMinor ?? 0
    } else if (item.itemKind === 'business_trip_pay') {
      totals.businessTripDays += 1
      totals.businessTripPayMinor += item.effectiveAmountMinor ?? 0
      totals.businessTripAllowanceMinor += trip?.dailyAllowanceMinor ?? 0
      totals.businessTripTravelSeconds += trip?.travelSeconds ?? 0
      totals.businessTripTravelAmountMinor += trip?.travelAmountMinor ?? 0
      totals.businessTripRestDayAmountMinor += trip?.restDayPayMinor ?? 0
    }
  }
  return totals
}
