import '@tanstack/react-start/server-only'
import { readEmploymentEligibilityBatch } from '#/features/employees/server/employment.service.server'
import { getHistoricalEmployeesSchedule } from '#/features/scheduling/server/scheduling.service.server'
import { tripDates } from '#/features/business-trips/business-trips.rules'
import { buildBusinessTripItems } from '../attendance-payroll/business-trip-items.rules'
import { createMonthContext } from '../attendance-payroll/month-context.rules'
import {
  isDateWithinEmployment,
  resolveSalaryTermOnDate,
} from '../attendance-payroll/effective-terms.rules'
import { monthlyBounds } from '../monthly.rules'
import { resolveRatesForMonth } from '../rates/server/payroll-rates.timeline.server'
import * as monthlyRepository from './monthly.repository.server'
import type { BusinessTripPayrollInput } from '../attendance-payroll/evaluation.types'
import type { BusinessTripPayPreviewPerson } from '#/features/business-trips/business-trips.types'
import type { PayrollTransaction } from './payroll-settings.repository.server'

/**
 * What each person would be paid for a trip that is not saved yet, priced by the same rule live
 * salaries use (`buildBusinessTripItems`), month by month with that month's rates, salary
 * agreement, employment and schedule. Only the trip is priced: clock-ins and GPS time it would
 * replace are not read, so the amounts are the trip's own, as in the **მივლინება** column.
 * Caller owns authorization and the transaction.
 */
export async function previewBusinessTripPay(
  tx: PayrollTransaction,
  params: {
    people: ReadonlyArray<{
      employeeId: string
      trip: BusinessTripPayrollInput
    }>
    timezone: string
    today: string
  },
): Promise<BusinessTripPayPreviewPerson[]> {
  const totals = new Map(
    params.people.map(({ employeeId, trip }) => [
      employeeId,
      emptyPreview(employeeId, tripDates(trip.startDate, trip.endDate).length),
    ]),
  )
  const kinds = new Map<string, Set<'hourly' | 'monthly'>>()
  const months = [
    ...new Set(
      params.people.flatMap(({ trip }) =>
        tripDates(trip.startDate, trip.endDate).map((date) => date.slice(0, 7)),
      ),
    ),
  ].sort()

  for (const month of months) {
    const { start, end } = monthlyBounds(month)
    const people = params.people.filter(
      ({ trip }) => trip.startDate <= end && trip.endDate >= start,
    )
    const employeeIds = people.map((person) => person.employeeId)
    // Sequential reads: one transaction client never runs two queries at once.
    const { rules: rates } = await resolveRatesForMonth(tx, month)
    const eligibility = await readEmploymentEligibilityBatch(tx, {
      employeeIds,
      startDate: start,
      endDate: end,
    })
    const salaries = await monthlyRepository.salarySourcesBatch(
      tx,
      employeeIds,
      start,
      end,
    )
    const schedules = await getHistoricalEmployeesSchedule(tx, {
      employeeIds,
      startDate: start,
      endDate: end,
    })

    for (const { employeeId, trip } of people) {
      const person = eligibility.get(employeeId)
      const salaryTerms = (salaries.get(employeeId) ?? []).map((row) => ({
        version: row.version,
        effectiveFrom: row.effectiveFrom,
        kind: row.kind,
        amountBasis: row.amountBasis,
        amountMinor: row.amountMinor,
        currency: row.currency,
      }))
      const ctx = createMonthContext({
        month,
        today: params.today,
        timezone: params.timezone,
        employmentPeriods: person?.periods ?? [],
        employmentConfirmed: person?.status === 'confirmed',
        salaryTerms,
        scheduleDays: schedules.get(employeeId) ?? [],
        approvedLeaves: [],
        restDayPolicyTimeline: [],
        sessions: [],
        businessTrips: [trip],
        decisionsByKey: new Map(),
        rates,
      })
      const total = totals.get(employeeId)
      if (!total) continue
      // Why a trip day pays nothing, so HR knows what to set up: payroll pays only employed
      // days (a confirmed employment record) under a salary agreement.
      const from = trip.startDate > start ? trip.startDate : start
      const to = trip.endDate < end ? trip.endDate : end
      for (const date of from <= to ? tripDates(from, to) : []) {
        if (
          person?.status !== 'confirmed' ||
          !isDateWithinEmployment(person.periods, date)
        )
          total.daysWithoutEmployment += 1
        else if (!resolveSalaryTermOnDate(salaryTerms, date))
          total.daysWithoutSalary += 1
      }
      for (const item of buildBusinessTripItems(ctx, [trip])) {
        const facts = item.formula.businessTrip
        total.totalMinor += item.effectiveAmountMinor ?? 0
        if (item.itemKind === 'business_trip_day') {
          total.dayPayMinor += item.effectiveAmountMinor ?? 0
          continue
        }
        // One `business_trip_pay` item per paid day carries the day's facts.
        total.paidDays += 1
        if (!facts) continue
        if (facts.restDay) total.restDays += 1
        total.restDayPayMinor += facts.restDayPayMinor
        total.allowanceMinor += facts.dailyAllowanceMinor
        total.travelSeconds += facts.travelSeconds
        total.travelAmountMinor += facts.travelAmountMinor
        const term = resolveSalaryTermOnDate(salaryTerms, item.date)
        if (term) {
          const seen = kinds.get(employeeId) ?? new Set()
          seen.add(term.kind)
          kinds.set(employeeId, seen)
        }
      }
    }
  }

  return [...totals.values()].map((total) => {
    const seen = kinds.get(total.employeeId)
    return {
      ...total,
      salaryKind: !seen
        ? null
        : seen.size > 1
          ? 'mixed'
          : seen.has('hourly')
            ? 'hourly'
            : 'monthly',
    }
  })
}

function emptyPreview(
  employeeId: string,
  days: number,
): BusinessTripPayPreviewPerson {
  return {
    employeeId,
    salaryKind: null,
    days,
    paidDays: 0,
    daysWithoutEmployment: 0,
    daysWithoutSalary: 0,
    restDays: 0,
    dayPayMinor: 0,
    restDayPayMinor: 0,
    allowanceMinor: 0,
    travelSeconds: 0,
    travelAmountMinor: 0,
    totalMinor: 0,
  }
}
