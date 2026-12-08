import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { useMarkComplaintRead } from './use-mark-complaint-read'

const api = vi.hoisted(() => ({ acknowledgeComplaint: vi.fn() }))
vi.mock('../complaints.functions', () => api)
const id = '019aac01-0000-7000-8000-000000000001'
function setup() {
  const client = new QueryClient()
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return { invalidate, wrapper }
}
beforeEach(() => vi.clearAllMocks())

it('waits for loaded detail, then acknowledges each displayed revision for this account', async () => {
  api.acknowledgeComplaint.mockResolvedValue({ ok: true, value: { id } })
  const { invalidate, wrapper } = setup()
  const view = renderHook(
    ({ revision }: { revision: number | undefined }) =>
      useMarkComplaintRead('viewer', id, revision),
    {
      wrapper,
      initialProps: { revision: undefined as number | undefined },
    },
  )
  expect(api.acknowledgeComplaint).not.toHaveBeenCalled()
  view.rerender({ revision: 2 })
  await waitFor(() =>
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['complaints', 'viewer', 'list'],
    }),
  )
  view.rerender({ revision: 2 })
  expect(api.acknowledgeComplaint).toHaveBeenCalledExactlyOnceWith({
    data: { id, revision: 2 },
  })
  view.rerender({ revision: 3 })
  await waitFor(() =>
    expect(api.acknowledgeComplaint).toHaveBeenLastCalledWith({
      data: { id, revision: 3 },
    }),
  )
})

it('keeps the unread state quietly when acknowledgement fails', async () => {
  api.acknowledgeComplaint.mockRejectedValue(new Error('offline'))
  const { invalidate, wrapper } = setup()
  renderHook(() => useMarkComplaintRead('viewer', id, 1), { wrapper })
  await waitFor(() => expect(api.acknowledgeComplaint).toHaveBeenCalledOnce())
  expect(invalidate).not.toHaveBeenCalled()
})
