import '@tanstack/react-start/server-only'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { assertPermissions } from '#/lib/authorization/access'
import {
  currentAuthorization,
  hasPermission,
} from '#/lib/authorization/permissions'
import { getCompanyWorkday } from '#/features/scheduling/server/scheduling.service.server'
import { readEmploymentEligibility } from '#/features/employees/server/employment.service.server'
import { followingDate } from '#/features/scheduling/scheduling.rules'
import { formatGeorgianDate } from '#/lib/date-format'
import { deliverNotifications } from '#/features/notifications/server/notifications.service.server'
import {
  salaryDetailSchema,
  salaryDirectorySchema,
  salarySelfReadSchema,
  salarySaveSchema,
} from '../salary.schemas'
import { currentAccount } from './payroll-settings.repository.server'
import * as repository from './salary.repository.server'
import { employeeStatements } from './monthly.repository.server'
import type { PayrollTransaction } from './payroll-settings.repository.server'
import type { Actor } from '#/lib/authorization/actor'
import type { Permission } from '#/lib/authorization/permissions'
import type {
  MySalaryDetail,
  SalaryDetail,
  SalaryDirectory,
} from '../salary.types'

export class SalaryError extends Error {}
async function authorize(
  tx: PayrollTransaction,
  actor: Actor | null,
  permission?: Permission,
) {
  if (!actor) throw new AuthorizationError()
  const { account, person } = await currentAccount(tx, actor.id)
  if (!account || account.state !== 'active' || person?.status === 'inactive')
    throw new AuthorizationError()
  const current = { ...actor, ...currentAuthorization(account) }
  if (permission)
    assertPermissions(current, [
      'manage.access',
      'payroll.read.all',
      ...(permission === 'payroll.terms.manage' ? [permission] : []),
    ])
  return current
}
async function salarySubject(tx: PayrollTransaction, userId: string) {
  const target = await repository.person(tx, userId)
  if (!target) throw new SalaryError('თანამშრომლის ჩანაწერი ვერ მოიძებნა.')
  return target
}
async function detail(
  tx: PayrollTransaction,
  target: Awaited<ReturnType<typeof salarySubject>>,
  page: number,
  audit: boolean,
): Promise<SalaryDetail> {
  const workday = await getCompanyWorkday(new Date(), tx)
  const version = await repository.latestVersion(tx, target.id)
  const current = await repository.applicable(tx, target.id, workday.date)
  const next = await repository.applicable(tx, target.id, workday.date, true)
  const rows = await repository.history(tx, target.id, page, audit)
  const total = await repository.totalHistory(tx, target.id)
  const paidThroughDate = audit
    ? ((await repository.paidThroughDates(tx, [target.id])).get(target.id) ??
      null)
    : null
  const employmentStartDate = audit
    ? ((
        await repository.currentEmploymentStarts(tx, [target.id], workday.date)
      ).get(target.id) ?? null)
    : null
  // Management views warn when the start date is missing, because live payroll
  // cannot price any day until employment is confirmed.
  const employment = audit
    ? await readEmploymentEligibility(tx, {
        employeeId: target.id,
        startDate: workday.date,
        endDate: workday.date,
      })
    : null
  return {
    employee: {
      userId: target.userId,
      name: target.name,
      username: target.username,
      jobTitle: target.jobTitle,
      status: target.status,
      version,
      current,
      next,
      ...(audit ? { paidThroughDate, employmentStartDate } : {}),
    },
    ...(employment
      ? {
          employment: { hasStartDate: employment.status === 'confirmed' },
        }
      : {}),
    today: workday.date,
    timezone: workday.timezone,
    pageSize: repository.historyPageSize,
    total,
    history: rows.map((row) => ({
      version: row.version,
      effectiveFrom: row.effectiveFrom,
      kind: row.kind,
      amountMinor: row.amountMinor,
      amountBasis: row.amountBasis,
      currency: row.currency,
      recordedAt: row.createdAt.toISOString(),
      audit:
        audit &&
        'reason' in row &&
        typeof row.reason === 'string' &&
        'actorName' in row &&
        typeof row.actorName === 'string'
          ? { reason: row.reason, actorName: row.actorName }
          : null,
    })),
  }
}
export async function readMySalary(
  actor: Actor | null,
  input: unknown,
): Promise<MySalaryDetail> {
  const data = salarySelfReadSchema.parse(input)
  return repository.transactSalaries(
    async (tx) => {
      const current = await authorize(tx, actor)
      const target = await salarySubject(tx, current.id)
      const salary = await detail(tx, target, data.page, false)
      const statements = await employeeStatements(
        tx,
        target.id,
        data.statementPage,
        data.month,
      )
      return { ...salary, statements }
    },
    { isolationLevel: 'repeatable read' },
  )
}
export async function readEmployeeSalary(actor: Actor | null, input: unknown) {
  const data = salaryDetailSchema.parse(input)
  return repository.transactSalaries(
    async (tx) => {
      await authorize(tx, actor, 'payroll.read.all')
      return detail(tx, await salarySubject(tx, data.userId), data.page, true)
    },
    { isolationLevel: 'repeatable read' },
  )
}
export async function readSalaryDirectory(
  actor: Actor | null,
  input: unknown,
): Promise<SalaryDirectory> {
  const data = salaryDirectorySchema.parse(input)
  return repository.transactSalaries(
    async (tx) => {
      await authorize(tx, actor, 'payroll.read.all')
      const workday = await getCompanyWorkday(new Date(), tx)
      return {
        ...(await repository.directory(tx, data, workday.date)),
      }
    },
    { isolationLevel: 'repeatable read' },
  )
}
export async function saveSalaryTerms(actor: Actor | null, input: unknown) {
  const data = salarySaveSchema.parse(input)
  return repository.transactSalaries(async (tx) => {
    const current = await authorize(tx, actor, 'payroll.terms.manage')
    if (
      data.targets.some((target) => target.userId === current.id) &&
      !hasPermission(current, 'payroll.terms.manage.self')
    )
      throw new SalaryError(
        'საკუთარი ხელფასის განსაზღვრა დაუშვებელია. მიმართეთ სხვა უფლებამოსილ პირს.',
      )
    // All writers lock employees in the same order; a bulk save succeeds entirely or rolls back entirely.
    for (const target of [...data.targets].sort((a, b) =>
      a.userId.localeCompare(b.userId),
    )) {
      const person = await repository.person(tx, target.userId, 'update')
      if (!person)
        throw new SalaryError(
          'ერთ-ერთი თანამშრომელი ვერ მოიძებნა. განაახლეთ სია.',
        )
      const version = await repository.latestVersion(tx, person.id)
      if (version !== target.expectedVersion)
        throw new SalaryError(
          'ხელფასი სხვა მომხმარებელმა შეცვალა. განაახლეთ მონაცემები და გადაამოწმეთ ცვლილებები.',
        )
      const paidThroughDate =
        (await repository.paidThroughDates(tx, [person.id])).get(person.id) ??
        null
      if (paidThroughDate !== null && data.effectiveFrom <= paidThroughDate) {
        const earliestAllowed = followingDate(paidThroughDate)
        const prefix = data.targets.length > 1 ? `${person.name}: ` : ''
        throw new SalaryError(
          `${prefix}ამოქმედების თარიღი უკვე გაცემულ პერიოდს ეხება (${formatGeorgianDate(paidThroughDate)}-ის ჩათვლით). აირჩიეთ ${formatGeorgianDate(earliestAllowed)} ან უფრო გვიანი თარიღი.`,
        )
      }
      await repository.insert(tx, {
        employeeId: person.id,
        version: version + 1,
        actorId: current.id,
        effectiveFrom: data.effectiveFrom,
        kind: data.kind,
        amountMinor: data.amountMinor,
        amountBasis: 'net',
        currency: data.currency,
        reason: data.reason ?? 'ხელფასის შეთანხმება შენახულია.',
      })
      // A change to existing terms affects what the employee is paid; the first agreement is
      // part of onboarding and stays silent. The amount stays on the private salary page.
      if (version > 0)
        await deliverNotifications(tx, {
          eventKey: `salary-terms:${person.id}:${version + 1}`,
          recipientIds: [target.userId],
          actorId: current.id,
          title: 'ხელფასის პირობები შეიცვალა',
          body: `ახალი პირობები მოქმედებს ${formatGeorgianDate(data.effectiveFrom)} თარიღიდან. დეტალები იხილეთ ხელფასის გვერდზე.`,
          destination: {
            kind: 'payroll',
            month: data.effectiveFrom.slice(0, 7),
          },
        })
    }
    return { saved: data.targets.length }
  })
}
