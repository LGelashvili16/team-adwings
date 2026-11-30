import { act, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { RealtimeProvider } from '#/providers/realtime-provider'
import { useAttendanceRealtime } from './use-attendance-realtime'

class TestSource extends EventTarget {
  static source: TestSource
  close = vi.fn()
  constructor() {
    super()
    TestSource.source = this
  }
  send(data: unknown, topic = 'attendance') {
    this.dispatchEvent(new MessageEvent(topic, { data: JSON.stringify(data) }))
  }
}

afterEach(() => vi.unstubAllGlobals())

it('invalidates company attendance directory and detail queries on valid live events and reconnect snapshots', () => {
  vi.stubGlobal('EventSource', TestSource)
  const client = new QueryClient()
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <RealtimeProvider actorId="hr">{children}</RealtimeProvider>
      </QueryClientProvider>
    )
  }
  const { unmount } = renderHook(() => useAttendanceRealtime('hr'), { wrapper })

  act(() => TestSource.source.send({ recipientId: 'other', changed: true }))
  act(() => TestSource.source.send({ recipientId: 'hr', changed: 'yes' }))
  act(() => TestSource.source.send({ recipientId: 'hr', changed: true }, 'jobs'))
  expect(invalidate).not.toHaveBeenCalled()

  act(() => TestSource.source.send({ recipientId: 'hr', changed: false }))
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: ['company-attendance-users', 'hr'],
  })
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: ['company-attendance-user', 'hr'],
  })

  invalidate.mockClear()
  act(() => TestSource.source.send({ recipientId: 'hr', changed: true }))
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: ['company-attendance-users', 'hr'],
  })
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: ['company-attendance-user', 'hr'],
  })

  unmount()
  expect(TestSource.source.close).toHaveBeenCalledOnce()
})
