/** One active company-wide non-working date as shown on the schedule settings page. */
export type CompanyNonWorkingDay = {
  id: string
  date: string
  name: string
  addedByName: string
  /** Only future dates can be removed; past and current dates are already in attendance history. */
  removable: boolean
}

export type CompanyNonWorkingDaysView = {
  year: number
  /** Company-local date; only later dates can be added or removed. */
  today: string
  days: CompanyNonWorkingDay[]
}
