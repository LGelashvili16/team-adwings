import { render as renderDom, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import { endEmployeeEmployment } from '#/features/access/access.functions'
import { getEmployeeSalary } from '#/features/payroll/salary.functions'
import { EndEmploymentSheet } from './end-employment-sheet'
import type { ReactElement } from 'react'
import type { SalaryTerm } from '#/features/payroll/salary.types'

vi.mock('#/features/access/access.functions', () => ({
  endEmployeeEmployment: vi.fn(),
}))
vi.mock('#/features/payroll/salary.functions', () => ({
  getEmployeeSalary: vi.fn(),
}))

const render = (ui: ReactElement) =>
  renderDom(
    <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>,
  )
function salaryAgreement(term: SalaryTerm | null) {
  vi.mocked(getEmployeeSalary).mockResolvedValue({
    ok: true,
    value: {
      employee: {
        userId: 'worker',
        name: 'ტესტის თანამშრომელი',
        jobTitle: null,
        username: 'worker',
        status: 'active',
        version: 1,
        current: term,
        next: null,
      },
      today: '2026-11-27',
      timezone: 'Asia/Tbilisi',
      history: [],
      total: 0,
      pageSize: 10,
    },
  })
}
const monthly: SalaryTerm = {
  version: 1,
  effectiveFrom: '2026-01-01',
  kind: 'monthly',
  amountBasis: 'net',
  amountMinor: 150000,
  currency: 'GEL',
}
beforeEach(() => {
  vi.mocked(endEmployeeEmployment).mockReset()
  salaryAgreement(monthly)
})

async function chooseGrounds(
  user: ReturnType<typeof userEvent.setup>,
  sheet: HTMLElement,
  label: string,
) {
  await user.click(
    within(sheet).getByRole('combobox', { name: /დასრულების საფუძველი/ }),
  )
  await user.click(await screen.findByRole('option', { name: label }))
}

it('requires termination grounds but not a note, and submits the last day', async () => {
  const user = userEvent.setup()
  const onSaved = vi.fn()
  const onClose = vi.fn()
  vi.mocked(endEmployeeEmployment).mockResolvedValue({
    ok: true,
    value: { endDate: '2026-11-20', scheduled: false, compensation: false },
  })
  render(
    <EndEmploymentSheet
      open
      actorId="manager"
      userId="worker"
      name="ტესტის თანამშრომელი"
      today="2026-11-27"
      revision={3}
      period={{
        id: 'period',
        startDate: '2026-01-01',
        endDate: '2026-11-20',
        endType: null,
      }}
      onClose={onClose}
      onSaved={onSaved}
    />,
  )
  const sheet = await screen.findByRole('dialog', {
    name: 'დასაქმების დასრულება',
  })
  const confirm = within(sheet).getByRole('button', {
    name: 'დასაქმების დასრულება',
  })
  await user.click(confirm)
  expect(
    await within(sheet).findByText('აირჩიეთ დასრულების საფუძველი.'),
  ).toBeVisible()
  expect(endEmployeeEmployment).not.toHaveBeenCalled()
  await chooseGrounds(user, sheet, 'საკუთარი სურვილით')
  expect(
    within(sheet).queryByRole('textbox', { name: 'კომპენსაცია' }),
  ).not.toBeInTheDocument()
  await user.click(confirm)
  expect(endEmployeeEmployment).toHaveBeenCalledWith({
    data: {
      userId: 'worker',
      expectedRevision: 3,
      startDate: '2026-01-01',
      endDate: '2026-11-20',
      endType: 'resignation',
      reason: '',
      compensation: null,
    },
  })
  expect(onClose).toHaveBeenCalledOnce()
  expect(onSaved).toHaveBeenCalledOnce()
})

function renderCompanyEnding() {
  render(
    <EndEmploymentSheet
      open
      actorId="manager"
      userId="worker"
      name="ტესტის თანამშრომელი"
      today="2026-11-27"
      revision={3}
      period={{
        id: 'period',
        startDate: '2026-01-01',
        endDate: '2026-11-20',
        endType: null,
      }}
      canAddCompensation
      onClose={vi.fn()}
      onSaved={vi.fn()}
    />,
  )
  return screen.findByRole('dialog', { name: 'დასაქმების დასრულება' })
}
const confirmEnding = (
  user: ReturnType<typeof userEvent.setup>,
  sheet: HTMLElement,
) =>
  user.click(
    within(sheet).getByRole('button', { name: 'დასაქმების დასრულება' }),
  )

it('previews and submits one or two months of the fixed salary for a company ending', async () => {
  const user = userEvent.setup()
  vi.mocked(endEmployeeEmployment).mockResolvedValue({
    ok: true,
    value: { endDate: '2026-11-20', scheduled: false, compensation: true },
  })
  const sheet = await renderCompanyEnding()
  await chooseGrounds(user, sheet, 'კომპანიის ინიციატივით')
  const twoMonths = await within(sheet).findByRole('radio', {
    name: /2 თვის ხელფასი/,
  })
  expect(await within(sheet).findByText('3 000,00 ₾')).toBeVisible()
  expect(within(sheet).getByText('1 500,00 ₾')).toBeVisible()
  expect(within(sheet).getByText(/ნოემბერი 2026/)).toBeVisible()
  expect(
    within(sheet).getByRole('radio', { name: 'არ ეკუთვნის' }),
  ).toBeChecked()
  await user.click(twoMonths)
  expect(
    within(sheet).queryByRole('textbox', { name: /კომპენსაციის თანხა/ }),
  ).not.toBeInTheDocument()
  await confirmEnding(user, sheet)
  // The client sends only the multiple; the server prices it from the agreement.
  expect(endEmployeeEmployment).toHaveBeenCalledWith({
    data: expect.objectContaining({
      endType: 'company',
      compensation: { kind: 'months', months: 2 },
    }),
  })
})

it('requires and submits a typed amount for another compensation', async () => {
  const user = userEvent.setup()
  vi.mocked(endEmployeeEmployment).mockResolvedValue({
    ok: true,
    value: { endDate: '2026-11-20', scheduled: false, compensation: true },
  })
  const sheet = await renderCompanyEnding()
  await chooseGrounds(user, sheet, 'კომპანიის ინიციატივით')
  await user.click(within(sheet).getByRole('radio', { name: 'სხვა თანხა' }))
  await confirmEnding(user, sheet)
  expect(
    await within(sheet).findByText('მიუთითეთ კომპენსაციის თანხა.'),
  ).toBeVisible()
  expect(endEmployeeEmployment).not.toHaveBeenCalled()
  await user.type(
    within(sheet).getByRole('textbox', { name: /კომპენსაციის თანხა/ }),
    '1500,5',
  )
  await user.type(
    within(sheet).getByRole('textbox', { name: 'შენიშვნა' }),
    'შტატის შემცირება.',
  )
  await confirmEnding(user, sheet)
  expect(endEmployeeEmployment).toHaveBeenCalledWith({
    data: expect.objectContaining({
      reason: 'შტატის შემცირება.',
      compensation: { kind: 'manual', amountMinor: 150050 },
    }),
  })
})

it('offers only a typed amount when the employee has no fixed monthly salary', async () => {
  const user = userEvent.setup()
  salaryAgreement({ ...monthly, kind: 'hourly', amountMinor: 1200 })
  const sheet = await renderCompanyEnding()
  await chooseGrounds(user, sheet, 'კომპანიის ინიციატივით')
  expect(
    await within(sheet).findByText(/მხოლოდ ფიქსირებული თვიური ხელფასისთვისაა/),
  ).toBeVisible()
  expect(
    within(sheet).getByRole('radio', { name: /1 თვის ხელფასი/ }),
  ).toHaveAttribute('aria-disabled', 'true')
  expect(
    within(sheet).getByRole('radio', { name: /2 თვის ხელფასი/ }),
  ).toHaveAttribute('aria-disabled', 'true')
  expect(
    within(sheet).getByRole('radio', { name: 'სხვა თანხა' }),
  ).not.toHaveAttribute('aria-disabled', 'true')
})

it('does not offer compensation choices without payroll rights', async () => {
  const user = userEvent.setup()
  render(
    <EndEmploymentSheet
      open
      actorId="manager"
      userId="worker"
      name="ტესტის თანამშრომელი"
      today="2026-11-27"
      revision={3}
      period={{
        id: 'period',
        startDate: '2026-01-01',
        endDate: null,
        endType: null,
      }}
      onClose={vi.fn()}
      onSaved={vi.fn()}
    />,
  )
  const sheet = await screen.findByRole('dialog', {
    name: 'დასაქმების დასრულება',
  })
  await chooseGrounds(user, sheet, 'კომპანიის ინიციატივით')
  expect(within(sheet).queryByRole('radiogroup')).not.toBeInTheDocument()
  expect(
    within(sheet).getByText(/ხელფასების მართვის უფლების მქონე პირი/),
  ).toBeVisible()
  expect(getEmployeeSalary).not.toHaveBeenCalled()
})

it('allows selecting a future last day and shows the scheduled cutoff before confirmation', async () => {
  const user = userEvent.setup()
  const onSaved = vi.fn()
  vi.mocked(endEmployeeEmployment).mockResolvedValue({
    ok: true,
    value: { endDate: '2026-11-28', scheduled: true, compensation: false },
  })
  render(
    <EndEmploymentSheet
      open
      actorId="manager"
      userId="worker"
      name="ტესტის თანამშრომელი"
      today="2026-11-27"
      revision={3}
      period={{
        id: 'period',
        startDate: '2026-01-01',
        endDate: null,
        endType: null,
      }}
      onClose={vi.fn()}
      onSaved={onSaved}
    />,
  )
  const sheet = await screen.findByRole('dialog', {
    name: 'დასაქმების დასრულება',
  })
  await user.click(
    within(sheet).getByRole('button', { name: 'ბოლო სამუშაო დღე' }),
  )
  await user.click(
    await screen.findByRole('button', { name: /28 ნოემბერი 2026/ }),
  )
  expect(
    within(sheet).getByText(/მომდევნო დღეს, კომპანიის დროით 00:00-ზე/),
  ).toBeVisible()
  await chooseGrounds(user, sheet, 'ხელშეკრულების ვადის ამოწურვა')
  await user.click(
    within(sheet).getByRole('button', { name: 'დასრულების დაგეგმვა' }),
  )
  expect(endEmployeeEmployment).toHaveBeenCalledWith({
    data: expect.objectContaining({
      endDate: '2026-11-28',
      endType: 'contract_end',
      expectedRevision: 3,
    }),
  })
  expect(onSaved).toHaveBeenCalledOnce()
})
