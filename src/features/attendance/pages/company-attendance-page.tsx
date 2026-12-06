import { getRouteApi, Link } from '@tanstack/react-router'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { IconRefresh, IconSearch, IconUsers } from '@tabler/icons-react'
import { toast } from 'sonner'
import {
  Alert,
  AlertDescription,
  AlertTitle,
  AlertAction,
} from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Spinner } from '#/components/ui/spinner'
import { Skeleton } from '#/components/ui/skeleton'
import { PILL_FILTER_SELECT_CLASS } from '#/components/common/filter-reset-button'
import { EmploymentDirectoryFilter } from '#/features/employees/components/employment-directory-filter'
import { CompanyAttendanceDateFilter } from '../components/company-attendance-date-filter'
import { CompanyAttendanceSearch } from '../components/company-attendance-search'
import { CompanyAttendanceUsersTable } from '../components/company-attendance-users-table'
import { CompanyAttendancePagination } from '../components/company-attendance-pagination'
import { companyAttendanceUsersQuery } from '../company-attendance.queries'
import {
  COMPANY_ATTENDANCE_PAGE_SIZES,
  DEFAULT_COMPANY_ATTENDANCE_PAGE_SIZE,
  companyAttendanceSortSchema,
  companyAttendanceStatusFilterSchema,
} from '../company-attendance.schemas'
import type {
  CompanyAttendancePageSize,
  CompanyAttendanceSort,
} from '../company-attendance.schemas'

const attendanceStatuses = [
  { value: 'all', label: 'ყველა დასწრება' },
  { value: 'working', label: 'სამუშაოზეა' },
  { value: 'inactive', label: 'არ არის სამუშაოზე' },
  { value: 'recorded', label: 'დაფიქსირებულია' },
  { value: 'not-recorded', label: 'არ დაფიქსირებულა' },
  { value: 'auto-closed', label: 'ავტომატური გასვლა' },
] as const

const baseSortOptions = [
  { value: 'name-asc', label: 'სახელით: ა-ჰ' },
  { value: 'name-desc', label: 'სახელით: ჰ-ა' },
] as const satisfies ReadonlyArray<{
  value: CompanyAttendanceSort
  label: string
}>

const attendanceSortOptions = [
  ...baseSortOptions,
  { value: 'attendance-desc', label: 'ჯერ სამუშაოზე მყოფები' },
  { value: 'attendance-asc', label: 'ჯერ გასულები' },
] as const satisfies ReadonlyArray<{
  value: CompanyAttendanceSort
  label: string
}>

const route = getRouteApi('/_authenticated/manage/attendance/')
export function CompanyAttendancePage() {
  const { actor } = route.useRouteContext()
  const search = route.useSearch()
  const navigate = route.useNavigate()
  const query = useQuery({
    ...companyAttendanceUsersQuery(actor.id, search),
    placeholderData: keepPreviousData,
  })
  const showAttendanceFilter =
    search.employment !== 'former' && query.data?.canReadAttendance !== false
  const hasDateFilter = Boolean(
    search.date && (!query.data?.today || search.date !== query.data.today),
  )
  const hasAttendanceFilter = Boolean(
    search.attendance && search.attendance !== 'all',
  )
  const hasEmploymentFilter = search.employment === 'former'
  const sortOptions = showAttendanceFilter
    ? attendanceSortOptions
    : baseSortOptions
  const activeSort =
    sortOptions.find((option) => option.value === search.sort)?.value ??
    'name-asc'
  const hasSortFilter = activeSort !== 'name-asc'
  const filtered = Boolean(
    search.q ||
      (search.state && search.state !== 'all') ||
      hasAttendanceFilter ||
      hasDateFilter,
  )
  const reset = {
    ...search,
    page: 1,
    q: undefined,
    state: undefined,
    date: undefined,
    attendance: undefined,
    employment: undefined,
    sort: undefined,
  }
  async function refresh() {
    const result = await query.refetch()
    if (result.isError)
      toast.error('თანამშრომლების სია ვერ განახლდა. სცადეთ ხელახლა.')
    else toast.success('თანამშრომლების სია განახლდა.')
  }
  return (
    <section className="flex min-w-0 flex-col gap-section-gap">
      <h1 className="text-page-title">დასწრებები</h1>
      {query.data?.scope === 'assigned' ? (
        <Alert role="note" variant="info">
          <AlertDescription>
            ნაჩვენებია მხოლოდ თქვენთვის მინიჭებული თანამშრომლები.
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="flex min-w-0 flex-col gap-group-gap">
        <CompanyAttendanceSearch
          search={search}
          pill
          showAccountState={false}
          hasExtraFilters={
            hasDateFilter ||
            hasAttendanceFilter ||
            hasEmploymentFilter ||
            hasSortFilter
          }
          extraActiveCount={
            (hasDateFilter ? 1 : 0) +
            (hasAttendanceFilter ? 1 : 0) +
            (hasEmploymentFilter ? 1 : 0) +
            (hasSortFilter ? 1 : 0)
          }
          onReset={() => void navigate({ search: reset, replace: false })}
          extraFilters={
            <>
              {showAttendanceFilter ? (
                <>
                  <div className="w-full md:w-auto">
                    <CompanyAttendanceDateFilter
                      date={search.date}
                      today={query.data?.today}
                      onChange={(date) =>
                        void navigate({
                          search: (previous) => ({
                            ...previous,
                            date,
                            page: 1,
                          }),
                        })
                      }
                    />
                  </div>
                  <div className="w-full md:w-auto">
                    <Select
                      items={attendanceStatuses}
                      value={search.attendance ?? 'all'}
                      onValueChange={(value) => {
                        const parsed =
                          companyAttendanceStatusFilterSchema.safeParse(value)
                        if (!parsed.success) return
                        void navigate({
                          search: (previous) => ({
                            ...previous,
                            attendance:
                              parsed.data === 'all' ? undefined : parsed.data,
                            page: 1,
                          }),
                        })
                      }}
                    >
                      <SelectTrigger
                        aria-label="დასწრების სტატუსი"
                        className={PILL_FILTER_SELECT_CLASS}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {attendanceStatuses.map((status) => (
                            <SelectItem key={status.value} value={status.value}>
                              {status.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                </>
              ) : null}
              <div className="w-full md:w-auto">
                <EmploymentDirectoryFilter
                  value={search.employment}
                  triggerClassName={PILL_FILTER_SELECT_CLASS}
                  onChange={(employment) =>
                    void navigate({
                      search: (previous) => ({
                        ...previous,
                        employment,
                        date:
                          employment === 'former' ? undefined : previous.date,
                        attendance:
                          employment === 'former'
                            ? undefined
                            : previous.attendance,
                        sort:
                          employment === 'former' &&
                          previous.sort?.startsWith('attendance')
                            ? undefined
                            : previous.sort,
                        page: 1,
                      }),
                    })
                  }
                />
              </div>
              <div className="w-full md:w-auto">
                <Select
                  items={sortOptions}
                  value={activeSort}
                  onValueChange={(value) => {
                    const parsed = companyAttendanceSortSchema.safeParse(value)
                    if (!parsed.success) return
                    void navigate({
                      search: (previous) => ({
                        ...previous,
                        sort:
                          parsed.data === 'name-asc' ? undefined : parsed.data,
                        page: 1,
                      }),
                    })
                  }}
                >
                  <SelectTrigger
                    aria-label="დალაგება"
                    className={PILL_FILTER_SELECT_CLASS}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {sortOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </>
          }
          onChange={(value, replace) => {
            void navigate({ search: value, replace })
          }}
        />
        <div
          aria-busy={query.isFetching}
          className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-card"
        >
          {!query.isPending && query.isFetching ? (
            <span className="sr-only" role="status">
              თანამშრომლების სია ახლდება
            </span>
          ) : null}
          {query.isPending ? (
            <div role="status" aria-busy="true">
              <span className="sr-only">თანამშრომლები იტვირთება</span>
              <div aria-hidden="true" className="flex flex-col divide-y">
                {[0, 1, 2, 3].map((row) => (
                  <div key={row} className="flex items-center gap-4 p-4">
                    <Skeleton className="size-8 rounded-full motion-reduce:animate-none" />
                    <Skeleton className="h-4 w-40 motion-reduce:animate-none" />
                    <Skeleton className="ml-auto h-5 w-24 motion-reduce:animate-none" />
                  </div>
                ))}
              </div>
            </div>
          ) : query.isError ? (
            <div className="p-4">
              <Alert variant="destructive">
                <AlertTitle>სია ვერ ჩაიტვირთა</AlertTitle>
                <AlertDescription>
                  სცადეთ ხელახლა. თუ პრობლემა განმეორდება, გადაამოწმეთ თქვენი
                  წვდომა.
                </AlertDescription>
                <AlertAction>
                  <Button
                    variant="outline"
                    depth="raised"
                    disabled={query.isFetching}
                    aria-busy={query.isFetching}
                    onClick={() => void refresh()}
                  >
                    {query.isFetching ? (
                      <Spinner aria-hidden="true" />
                    ) : (
                      <IconRefresh
                        data-icon="inline-start"
                        aria-hidden="true"
                      />
                    )}
                    ხელახლა ცდა
                  </Button>
                </AlertAction>
              </Alert>
            </div>
          ) : (
            <>
              {query.data.items.length ? (
                <CompanyAttendanceUsersTable
                  items={query.data.items}
                  timezone={query.data.companyTimezone}
                  search={search}
                  selectedDate={query.data.date}
                  today={query.data.today}
                  canSortAttendance={showAttendanceFilter}
                />
              ) : (
                <div
                  className="flex flex-col items-center gap-3 px-6 py-12 text-center"
                  role="status"
                >
                  <div
                    className="flex size-12 items-center justify-center rounded-xl bg-muted"
                    aria-hidden="true"
                  >
                    {filtered ? (
                      <IconSearch className="size-5 text-muted-foreground" />
                    ) : (
                      <IconUsers className="size-5 text-muted-foreground" />
                    )}
                  </div>
                  <h2 className="text-base font-medium">
                    {(search.page ?? 1) > 1 && query.data.total > 0
                      ? 'ამ გვერდზე ჩანაწერები არ არის'
                      : filtered
                        ? 'შესაბამისი თანამშრომლები ვერ მოიძებნა'
                        : search.employment === 'former'
                          ? 'ყოფილი თანამშრომლები ჯერ არ არიან'
                          : 'თანამშრომლები ჯერ არ არის'}
                  </h2>
                  {filtered ? (
                    <p className="max-w-sm text-sm leading-6 text-muted-foreground">
                      შეცვალეთ ძიება ან ფილტრები.
                    </p>
                  ) : null}
                  {filtered || (search.page ?? 1) > 1 ? (
                    <Button
                      variant="outline"
                      depth="raised"
                      nativeButton={false}
                      role="link"
                      render={<Link to="/manage/attendance" search={reset} />}
                    >
                      {filtered
                        ? 'ფილტრების გასუფთავება'
                        : 'პირველ გვერდზე დაბრუნება'}
                    </Button>
                  ) : null}
                </div>
              )}
              <div className="border-t px-3.5 py-3 md:px-5">
                <CompanyAttendancePagination
                  page={search.page ?? 1}
                  total={query.data.total}
                  pageSize={search.pageSize ?? query.data.pageSize}
                  pageSizeOptions={COMPANY_ATTENDANCE_PAGE_SIZES}
                  onPageSizeChange={(nextPageSize) => {
                    const value = nextPageSize as CompanyAttendancePageSize
                    void navigate({
                      search: (previous) => ({
                        ...previous,
                        pageSize:
                          value === DEFAULT_COMPANY_ATTENDANCE_PAGE_SIZE
                            ? undefined
                            : value,
                        page: 1,
                      }),
                    })
                  }}
                  renderLink={(page) => (
                    <Link
                      to="/manage/attendance"
                      search={{ ...search, page }}
                    />
                  )}
                />
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
