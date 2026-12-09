import { act, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { RealtimeProvider } from '#/providers/realtime-provider'
import { useLeaveRealtime } from './use-leave-realtime'

vi.mock('../leave.functions', () => ({
  getOwnLeave: vi.fn(),
  getReviewLeave: vi.fn(),
}))
class TestSource extends EventTarget {
  static source: TestSource
  close = vi.fn()
  constructor() {
    super()
    TestSource.source = this
  }
  send(data: unknown, topic = 'leave') {
    this.dispatchEvent(new MessageEvent(topic, { data: JSON.stringify(data) }))
  }
}
beforeEach(() => vi.stubGlobal('EventSource', TestSource))
afterEach(() => vi.unstubAllGlobals())

it('tracks validated leave flags and refreshes lists only for request changes', () => {
  const client = new QueryClient()
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <RealtimeProvider actorId="worker">{children}</RealtimeProvider>
      </QueryClientProvider>
    )
  }
  const { result } = renderHook(() => useLeaveRealtime('worker'), { wrapper })
  act(() =>
    TestSource.source.send({ changed: true, hasPendingLeaveRequests: 1 }),
  )
  expect(result.current).toEqual({
    hasPendingLeaveRequests: false,
    hasUnreadOwnLeave: false,
  })
  expect(invalidate).not.toHaveBeenCalled()
  act(() =>
    TestSource.source.send({
      changed: true,
      hasPendingLeaveRequests: true,
      hasUnreadOwnLeave: true,
    }),
  )
  expect(result.current).toEqual({
    hasPendingLeaveRequests: true,
    hasUnreadOwnLeave: true,
  })
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['leave', 'worker'] })
  invalidate.mockClear()
  // A seen receipt clears the sidebar dot but leaves the open list's row dots in place.
  act(() =>
    TestSource.source.send({
      changed: false,
      hasPendingLeaveRequests: true,
      hasUnreadOwnLeave: false,
    }),
  )
  expect(result.current.hasUnreadOwnLeave).toBe(false)
  expect(invalidate).not.toHaveBeenCalled()
})
