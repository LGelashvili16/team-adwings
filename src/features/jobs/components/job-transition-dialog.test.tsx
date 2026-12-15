import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { JobTransitionDialog } from './job-transition-dialog'
import { JobsStatusFilterContext } from '../jobs-status-filter-context'
import type { JobsStatusFilter } from '../jobs-status-filter-context'
import type { JobDetail } from '../jobs.types'
import type { Actor } from '#/lib/authorization/actor'

const api = vi.hoisted(() => ({ changeJobStatus: vi.fn() }))
vi.mock('../jobs.functions', () => api)
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const manager: Actor = {
  id: 'manager',
  roles: ['supervisor'],
  name: 'მენეჯერი',
  email: null,
  emailVerified: false,
}
const job = {
  id: '019a365d-37cc-7a5c-bfe1-1e0752235b68',
  title: 'ბინის აზომვა',
  version: 4,
} as const satisfies Partial<JobDetail>

function setup(statusFilter: JobsStatusFilter | null) {
  const onClose = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <JobsStatusFilterContext value={statusFilter}>
        <JobTransitionDialog
          actor={manager}
          job={{ ...job, status: 'on_site' } as JobDetail}
          status="completed"
          onClose={onClose}
        />
      </JobsStatusFilterContext>
    </QueryClientProvider>,
  )
  return onClose
}
async function complete() {
  await userEvent.click(
    screen.getByRole('button', { name: 'სამუშაოს დასრულება' }),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  api.changeJobStatus.mockResolvedValue({ ok: true, value: null })
})

it('confirms a status change plainly outside the jobs page', async () => {
  const onClose = setup(null)
  await complete()
  await waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(toast.success).toHaveBeenCalledWith('სამუშაოს სტატუსი განახლებულია.')
})

it('explains a job hidden by the status filter and offers to show it again', async () => {
  const show = vi.fn()
  setup({ statuses: ['pending', 'en_route', 'on_site'], show })
  await complete()
  await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
  const [message, options] = vi.mocked(toast.success).mock.calls[0]
  expect(message).toBe('სამუშაოს სტატუსი განახლებულია.')
  expect(options).toMatchObject({
    description: 'მიმდინარე ფილტრით ეს სამუშაო აღარ ჩანს.',
    action: { label: 'ჩვენება' },
  })
  const action = options?.action
  if (action && typeof action === 'object' && 'onClick' in action)
    action.onClick({} as Parameters<typeof action.onClick>[0])
  else throw new Error('The toast has no show action.')
  expect(show).toHaveBeenCalledWith('completed')
})

it('keeps the plain confirmation when the filter still shows the new status', async () => {
  setup({ statuses: ['on_site', 'completed'], show: vi.fn() })
  await complete()
  await waitFor(() =>
    expect(toast.success).toHaveBeenCalledWith(
      'სამუშაოს სტატუსი განახლებულია.',
    ),
  )
})
