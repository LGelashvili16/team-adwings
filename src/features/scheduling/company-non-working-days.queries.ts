import { queryOptions } from '@tanstack/react-query'
import { getCompanyNonWorkingDays } from './company-non-working-days.functions'

export const companyNonWorkingDaysKey = (actorId: string) =>
  ['company-non-working-days', actorId] as const

/** Keyed by account and year so one manager's data is never served to the next browser user. */
export const companyNonWorkingDaysOptions = (actorId: string, year: number) =>
  queryOptions({
    queryKey: [...companyNonWorkingDaysKey(actorId), year],
    queryFn: () => getCompanyNonWorkingDays({ data: { year } }),
    retry: false,
  })
