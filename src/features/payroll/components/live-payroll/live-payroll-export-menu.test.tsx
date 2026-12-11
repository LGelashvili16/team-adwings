import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { LivePayrollExportMenu } from './live-payroll-export-menu'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const fetchMock = vi.fn()

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  URL.createObjectURL = vi.fn(() => 'blob:export')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

function renderMenu() {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <LivePayrollExportMenu
        month="2026-12"
        period="all"
        q="ნინო"
        onlyFlagged={false}
        disabled={false}
      />
    </QueryClientProvider>,
  )
}

it('starts from the table period, exports the chosen half and reports the download', async () => {
  const user = userEvent.setup()
  fetchMock.mockResolvedValue(
    new Response('xlsx', {
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
    }),
  )
  renderMenu()

  await user.click(screen.getByRole('button', { name: 'ექსპორტი' }))
  expect(
    await screen.findByRole('menuitemradio', { name: 'მთელი თვე' }),
  ).toHaveAttribute('aria-checked', 'true')
  await user.click(
    screen.getByRole('menuitemradio', { name: '1/2 (1-15 რიცხვი)' }),
  )
  await user.click(screen.getByRole('menuitem', { name: 'Excel ჩამოტვირთვა' }))

  await waitFor(() =>
    expect(toast.success).toHaveBeenCalledWith(
      'salaries-2026-12-first.xlsx ჩამოიტვირთა.',
    ),
  )
  const url = new URL(String(fetchMock.mock.calls[0][0]), 'http://localhost')
  expect(url.pathname).toBe('/api/payroll/monthly-xlsx')
  expect(Object.fromEntries(url.searchParams)).toEqual({
    month: '2026-12',
    period: 'first',
    q: 'ნინო',
    onlyFlagged: 'false',
  })

  // The next opening starts again from the period the table shows.
  await user.click(screen.getByRole('button', { name: 'ექსპორტი' }))
  expect(
    await screen.findByRole('menuitemradio', { name: 'მთელი თვე' }),
  ).toHaveAttribute('aria-checked', 'true')
})

it('shows the server message when the export is refused', async () => {
  const user = userEvent.setup()
  fetchMock.mockResolvedValue(
    new Response('ხელფასების ექსპორტის უფლება არ გაქვთ.', {
      status: 403,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    }),
  )
  renderMenu()

  await user.click(screen.getByRole('button', { name: 'ექსპორტი' }))
  await user.click(
    await screen.findByRole('menuitem', { name: 'PDF ჩამოტვირთვა' }),
  )
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(
      'ხელფასების ექსპორტის უფლება არ გაქვთ.',
    ),
  )
  expect(URL.createObjectURL).not.toHaveBeenCalled()
})
