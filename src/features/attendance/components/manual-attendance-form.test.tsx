import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import { ManualAttendanceForm } from './manual-attendance-form'
import type { RestPeriod } from '../attendance.types'

const call = vi.hoisted(() => vi.fn())
vi.mock('../attendance.functions', () => ({ recordManualAttendance: call }))
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }))
beforeEach(() =>
  call.mockReset().mockResolvedValue({ ok: true, value: { id: 'created' } }),
)
function mount(restPeriod: RestPeriod | null = null, canApprove = false) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ManualAttendanceForm
        userId="worker"
        employeeName="ანა"
        timezone="Asia/Tbilisi"
        serverNow="2026-11-17T08:00:00Z"
        restPeriod={restPeriod}
        canApprove={canApprove}
        onPending={vi.fn()}
        close={vi.fn()}
      />
    </QueryClientProvider>,
  )
}
it('creates an open record with checkout off and no mandatory note', async () => {
  const user = userEvent.setup()
  mount()
  expect(
    screen.getByRole('switch', { name: 'გასვლის დამატება' }),
  ).not.toBeChecked()
  expect(screen.queryByLabelText(/^გასვლის დრო/)).not.toBeInTheDocument()
  await user.clear(screen.getByLabelText(/^შესვლის დრო/))
  await user.type(screen.getByLabelText(/^შესვლის დრო/), '10:00')
  await user.click(screen.getByRole('button', { name: 'ჩანაწერის შენახვა' }))
  await waitFor(() =>
    expect(call).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'worker',
        start: '2026-11-17T10:00',
        includeEnd: false,
        end: '',
        reason: '',
      }),
    }),
  )
})
it('requires a later checkout only when the switch is enabled', async () => {
  const user = userEvent.setup()
  mount()
  await user.click(screen.getByRole('switch', { name: 'გასვლის დამატება' }))
  await user.click(screen.getByRole('button', { name: 'ჩანაწერის შენახვა' }))
  expect(
    await screen.findByText('დასრულება უნდა იყოს დაწყების შემდეგ.'),
  ).toBeVisible()
  expect(call).not.toHaveBeenCalled()
  await user.clear(screen.getByLabelText(/^შესვლის დრო/))
  await user.type(screen.getByLabelText(/^შესვლის დრო/), '10:00')
  await user.click(screen.getByRole('button', { name: 'ჩანაწერის შენახვა' }))
  await waitFor(() =>
    expect(call).toHaveBeenCalledWith({
      data: expect.objectContaining({
        start: '2026-11-17T10:00',
        includeEnd: true,
        end: '2026-11-17T12:00',
      }),
    }),
  )
})
it('tells HR about the rest period but still saves an open record inside it', async () => {
  const user = userEvent.setup()
  // 18:15 to 20:00 Tbilisi.
  mount({
    startsAt: '2026-11-17T14:15:00Z',
    endsAt: '2026-11-17T16:00:00Z',
  })
  await user.clear(screen.getByLabelText(/^შესვლის დრო/))
  await user.type(screen.getByLabelText(/^შესვლის დრო/), '18:30')
  expect(
    await screen.findByText('შესვლის დრო დასვენების პერიოდშია'),
  ).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'ჩანაწერის შენახვა' }))
  await waitFor(() =>
    expect(call).toHaveBeenCalledWith({
      data: expect.objectContaining({
        start: '2026-11-17T18:30',
        includeEnd: false,
      }),
    }),
  )
})
it('offers approval on save only to a reviewer and only with a checkout', async () => {
  const user = userEvent.setup()
  mount(null, true)
  expect(
    screen.queryByRole('switch', { name: 'დადასტურება შენახვისას' }),
  ).not.toBeInTheDocument()
  await user.click(screen.getByRole('switch', { name: 'გასვლის დამატება' }))
  await user.click(
    screen.getByRole('switch', { name: 'დადასტურება შენახვისას' }),
  )
  await user.click(
    screen.getByRole('checkbox', { name: 'ზეგანაკვეთურის დამტკიცება' }),
  )
  await user.clear(screen.getByLabelText(/^შესვლის დრო/))
  await user.type(screen.getByLabelText(/^შესვლის დრო/), '10:00')
  await user.click(screen.getByRole('button', { name: 'ჩანაწერის შენახვა' }))
  await waitFor(() =>
    expect(call).toHaveBeenCalledWith({
      data: expect.objectContaining({
        includeEnd: true,
        approve: true,
        approveOutside: true,
      }),
    }),
  )
})
it('drops the approval when the checkout is switched off again', async () => {
  const user = userEvent.setup()
  mount(null, true)
  const checkout = screen.getByRole('switch', { name: 'გასვლის დამატება' })
  await user.click(checkout)
  await user.click(
    screen.getByRole('switch', { name: 'დადასტურება შენახვისას' }),
  )
  await user.click(checkout)
  await user.click(screen.getByRole('button', { name: 'ჩანაწერის შენახვა' }))
  await waitFor(() =>
    expect(call).toHaveBeenCalledWith({
      data: expect.objectContaining({
        includeEnd: false,
        approve: false,
        approveOutside: false,
      }),
    }),
  )
})
it('never offers approval without review authority', async () => {
  const user = userEvent.setup()
  mount()
  await user.click(screen.getByRole('switch', { name: 'გასვლის დამატება' }))
  expect(
    screen.queryByRole('switch', { name: 'დადასტურება შენახვისას' }),
  ).not.toBeInTheDocument()
})
