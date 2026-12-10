import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import { getEmployeeEmployment } from '#/features/employees/employment.functions'
import { SalaryStartDateNotice } from './salary-start-date-notice'
import type { Actor } from '#/lib/authorization/actor'

vi.mock('#/features/employees/employment.functions', () => ({
  getEmployeeEmployment: vi.fn(),
  updateEmployeeEmployment: vi.fn(),
  discardEmployeeEmployment: vi.fn(),
}))
// Payroll query keys live beside server function wrappers that would reach the database.
vi.mock('../salary.functions', () => ({}))
vi.mock('../monthly.functions', () => ({}))
vi.mock('../attendance-payroll.functions', () => ({}))
// The employees feature owns and tests its form; this checks what payroll passes to it.
vi.mock('#/features/employees/components/employment-editor', () => ({
  EmploymentEditor: (props: {
    open: boolean
    draft: { revision: number; mode: string }
    today: string
  }) =>
    props.open ? (
      <div role="dialog" aria-label="დასაქმების პერიოდის დამატება">
        {`${props.draft.mode}:${props.draft.revision}:${props.today}`}
      </div>
    ) : null,
}))
const { toast } = vi.hoisted(() => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}))
vi.mock('sonner', () => ({ toast }))

const person = (id: string, roles: Actor['roles']): Actor => ({
  id,
  name: id,
  email: null,
  emailVerified: false,
  roles,
})
const hr = person('hr', ['hr_manager'])
const accountant = person('accountant', ['accountant'])

function renderNotice(
  actor: Actor,
  { userId = 'worker', hasStartDate = false } = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <SalaryStartDateNotice
        actor={actor}
        userId={userId}
        name="ალექსანდრე"
        hasStartDate={hasStartDate}
      />
    </QueryClientProvider>,
  )
}
const employment = (confirmed: boolean) => ({
  ok: true as const,
  value: {
    revision: 3,
    today: '2026-12-09',
    timezone: 'Asia/Tbilisi',
    confirmed,
    latestPeriod: null,
    departureScheduled: false,
    periods: [],
    periodTotal: 0,
    history: [],
    historyTotal: 0,
    pageSize: 10,
  },
})

beforeEach(() => {
  vi.clearAllMocks()
})

it('renders nothing when the employee has a start date', () => {
  const { container } = renderNotice(hr, { hasStartDate: true })
  expect(container).toBeEmptyDOMElement()
})

it('opens the employment form with the current revision for HR', async () => {
  vi.mocked(getEmployeeEmployment).mockResolvedValue(employment(false))
  const user = userEvent.setup()
  renderNotice(hr)

  expect(
    screen.getByText('დასაქმების თარიღი არ არის მითითებული'),
  ).toBeInTheDocument()
  await user.click(
    screen.getByRole('button', {
      name: 'დასაქმების თარიღის დამატება',
    }),
  )

  expect(
    await screen.findByRole('dialog', {
      name: 'დასაქმების პერიოდის დამატება',
    }),
  ).toHaveTextContent('create:3:2026-12-09')
  expect(getEmployeeEmployment).toHaveBeenCalledWith({
    data: { userId: 'worker', employmentPage: 1, employmentHistoryPage: 1 },
  })
})

it('does not open the form when someone already added the date', async () => {
  vi.mocked(getEmployeeEmployment).mockResolvedValue(employment(true))
  const user = userEvent.setup()
  renderNotice(hr)

  await user.click(
    screen.getByRole('button', {
      name: 'დასაქმების თარიღის დამატება',
    }),
  )

  expect(toast.info).toHaveBeenCalledWith('დასაქმების თარიღი უკვე დამატებულია.')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('tells accountants that HR adds the date, without a button', () => {
  renderNotice(accountant)

  expect(screen.getByText(/თარიღს HR ამატებს/)).toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

it('offers no button on the actor own salary page', () => {
  renderNotice(hr, { userId: 'hr' })

  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
