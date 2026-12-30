import { useMemo } from 'react'
import { getRouteApi, Link } from '@tanstack/react-router'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Skeleton } from '#/components/ui/skeleton'
import { EmployeeTimesheetsWorkspace } from '#/features/timesheets/components/employee-timesheets-workspace'
import { employeeTimesheetSearch } from '#/features/timesheets/timesheets.schemas'
import { CompanyAttendanceSessionsTable } from '../components/company-attendance-sessions-table'
import { AttendanceDayPicker } from '../components/attendance-day-picker'
import { companyAttendanceSearchSchema } from '../company-attendance.schemas'
import { companyAttendanceUserQuery } from '../company-attendance.queries'
import { EmployeeAttendanceSummary } from '../components/employee-attendance-summary'
import { ClockBlockAlert } from '../components/clock-block-alert'
import { NightLockAlert } from '../components/night-lock-alert'
import { RestPeriodHrAlert } from '../components/rest-period-notice'
import { Avatar, AvatarImage, AvatarFallback } from '#/components/ui/avatar'
import { Tabs, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { AssistedClockSheet } from '#/features/attendance-security/components/assisted-clock-sheet'
import { hasPermission } from '#/lib/authorization/permissions'
import { ListBackLink } from '#/components/common/list-back-link'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

const route = getRouteApi('/_authenticated/manage/attendance/$userId')
export function CompanyAttendanceUserPage() {
  const { userId } = route.useParams()
  return <EmployeeAttendanceWorkspace key={userId} />
}

function EmployeeAttendanceWorkspace() {
  const { actor } = route.useRouteContext()
  const { userId } = route.useParams()
  const search = route.useSearch()
  // `state: true` on every in-page navigation keeps the listing the back link returns to.
  const navigate = route.useNavigate()
  const period =
    search.period ?? (search.view === 'timesheet' ? 'month' : 'week')
  const selectedDate =
    !search.period && search.view === 'timesheet' && search.month
      ? `${search.month}-01`
      : search.date
  const query = useQuery({
    ...companyAttendanceUserQuery(actor.id, {
      date: selectedDate,
      userId,
      period,
    }),
    placeholderData: keepPreviousData,
  })
  const result = query.data
  // GPS chips link to the payroll sheet for those who may decide GPS pay, never for oneself.
  // A display hint only: payroll checks the permission and self-review again on the server.
  const gpsPayrollUserId =
    actor.id !== userId &&
    hasPermission(actor, 'manage.access') &&
    hasPermission(actor, 'payroll.gps.review')
      ? userId
      : null
  const rows = useMemo(
    () =>
      result?.sessions.map((session) => ({
        ...session,
        serverNow: result.serverNow,
      })) ?? [],
    [result],
  )
  return (
    <section className="flex min-w-0 flex-col gap-section-gap">
      <header className="flex min-w-0 flex-col gap-group-gap">
        <ListBackLink
          searchSchema={companyAttendanceSearchSchema}
          renderLink={(value) => (
            <Link to="/manage/attendance" search={value ?? {}} />
          )}
        >
          ყველა თანამშრომელი
        </ListBackLink>
        <div className="flex min-w-0 items-center gap-3.5">
          <Avatar className="size-12 rounded-xl ring-1 ring-border sm:size-14">
            <AvatarImage src={result?.subject.image ?? undefined} alt="" />
            <AvatarFallback className="rounded-xl bg-primary/10 text-base font-semibold text-primary sm:text-lg">
              {(result?.subject.name ?? '')
                .split(' ')
                .filter(Boolean)
                .slice(0, 2)
                .map((part) => part[0])
                .join('')}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <h1 className="text-page-title wrap-anywhere">
              {result?.subject.name ?? 'თანამშრომლის ჩანაწერები'}
            </h1>
            {result ? (
              <div className="text-caption mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                <span>
                  {result.subject.jobTitle || 'თანამდებობა არ არის მითითებული'}
                </span>
                {result.subject.code ? (
                  <span className="font-mono">@{result.subject.code}</span>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </header>
      {query.isPending ? (
        <div className="flex flex-col gap-6">
          <Skeleton
            aria-hidden="true"
            className="h-10 w-64 motion-reduce:animate-none"
          />
          <AttendanceSessionsSkeleton />
        </div>
      ) : query.isError ? (
        <LoadErrorAlert
          onRetry={() => query.refetch()}
          retrying={query.isFetching}
        >
          დასწრების ისტორია ვერ ჩაიტვირთა. სცადეთ ხელახლა.
        </LoadErrorAlert>
      ) : !result ? (
        <Alert>
          <AlertDescription>
            თანამშრომლის ანგარიში ვერ მოიძებნა.
          </AlertDescription>
        </Alert>
      ) : (
        <>
          {result.canReadAttendance === false ? (
            <EmployeeTimesheetsWorkspace
              actorId={actor.id}
              userId={userId}
              search={{
                userId,
                month: search.month,
                page: search.hoursPage,
                sort: search.hoursSort,
                status: search.hoursStatus,
              }}
              onChange={(value, replace) => {
                void navigate({
                  search: { ...search, ...employeeTimesheetSearch(value) },
                  state: true,
                  replace,
                })
              }}
              renderLink={(value) => (
                <Link
                  to="/manage/attendance/$userId"
                  params={{ userId }}
                  search={{ ...search, ...employeeTimesheetSearch(value) }}
                  state={true}
                />
              )}
            />
          ) : (
            <div className="flex min-w-0 flex-col gap-section-gap">
              {result.clockBlock ? (
                <ClockBlockAlert
                  block={result.clockBlock}
                  employeeName={result.subject.name}
                  canUnblock={result.canUnblock}
                />
              ) : null}
              {result.nightLock ? (
                <NightLockAlert
                  lock={result.nightLock}
                  timezone={result.companyTimezone}
                  employeeName={result.subject.name}
                  canLift={result.canUnblock}
                />
              ) : null}
              {result.restPeriod &&
              result.restPeriod.startsAt <= result.serverNow &&
              result.serverNow < result.restPeriod.endsAt ? (
                <RestPeriodHrAlert
                  restPeriod={result.restPeriod}
                  timezone={result.companyTimezone}
                />
              ) : null}
              <Tabs
                value={period}
                onValueChange={(value) => {
                  if (value !== 'week' && value !== 'month') return
                  void navigate({
                    search: {
                      ...search,
                      period: value,
                      date: selectedDate ?? result.date,
                      view: undefined,
                    },
                    state: true,
                  })
                }}
              >
                <TabsList size="page" aria-label="დასწრების პერიოდი">
                  <TabsTrigger value="week">კვირა</TabsTrigger>
                  <TabsTrigger value="month">თვე</TabsTrigger>
                </TabsList>
              </Tabs>
              <div className="flex flex-col gap-control-gap sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <AttendanceDayPicker
                  weekly={period === 'week'}
                  monthly={period === 'month'}
                  date={selectedDate ?? result.date}
                  today={result.today}
                  onChange={(date) => {
                    void navigate({
                      search: { ...search, period, view: undefined, date },
                      state: true,
                    })
                  }}
                />
                {hasPermission(actor, 'attendance.record.manage') &&
                (actor.id !== userId ||
                  hasPermission(actor, 'attendance.correct.self')) ? (
                  <AssistedClockSheet
                    userId={userId}
                    employeeName={result.subject.name}
                    timezone={result.companyTimezone}
                    serverNow={result.serverNow}
                    restPeriod={result.restPeriod}
                    canApprove={
                      hasPermission(actor, 'attendance.review.team') &&
                      (actor.id !== userId ||
                        hasPermission(actor, 'attendance.review.self'))
                    }
                  />
                ) : null}
              </div>
              {query.isPlaceholderData ? (
                <Skeleton
                  aria-hidden="true"
                  className="h-72 w-full rounded-2xl"
                />
              ) : (
                <EmployeeAttendanceSummary
                  result={result}
                  monthly={period === 'month'}
                  gpsPayrollUserId={gpsPayrollUserId}
                />
              )}
              <div
                className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-card"
                aria-busy={query.isFetching}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3.5 md:px-5">
                  <h2 className="text-card-title">დასწრების ისტორია</h2>
                  <span className="text-caption tabular-nums">
                    {query.isPlaceholderData
                      ? 'იტვირთება'
                      : `${rows.length} ჩანაწერი`}
                  </span>
                </div>
                {query.isPlaceholderData ? (
                  <AttendanceSessionsSkeleton />
                ) : rows.length || result.absences.length ? (
                  <CompanyAttendanceSessionsTable
                    rows={rows}
                    absences={result.absences}
                    gpsVisits={result.gpsVisits}
                    gpsPayrollUserId={gpsPayrollUserId}
                  />
                ) : (
                  <p
                    role="status"
                    className="text-caption px-6 py-12 text-center"
                  >
                    არჩეულ პერიოდში დასწრების ჩანაწერები არ არის.
                  </p>
                )}
                {!query.isPlaceholderData && query.isFetching ? (
                  <span className="sr-only" role="status">
                    დასწრების ჩანაწერები ახლდება
                  </span>
                ) : null}
                <div className="text-caption flex flex-wrap justify-between gap-2 border-t px-4 py-3 leading-5 md:px-5">
                  <span>
                    ღამის სესია ნაჩვენებია შესვლის სამუშაო დღეზე.
                    {!query.isPlaceholderData &&
                    rows.some((row) => row.endedAt === null)
                      ? ' მიმდინარე სესიის დრო წინასწარია.'
                      : ''}
                  </span>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}

function AttendanceSessionsSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-4 p-4">
      <span className="sr-only">დასწრების ჩანაწერები იტვირთება</span>
      <div aria-hidden="true" className="flex flex-col gap-4">
        <Skeleton className="h-10 w-full motion-reduce:animate-none" />
        {[1, 2, 3].map((row) => (
          <div key={row} className="grid grid-cols-3 gap-4 border-b pb-4">
            <Skeleton className="h-4 motion-reduce:animate-none" />
            <Skeleton className="h-4 motion-reduce:animate-none" />
            <Skeleton className="h-5 motion-reduce:animate-none" />
          </div>
        ))}
      </div>
    </div>
  )
}
