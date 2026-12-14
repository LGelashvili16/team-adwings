import { act, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { RealtimeProvider } from '#/providers/realtime-provider'
import { useGpsPresenceRealtime } from './use-gps-presence-realtime'

// Keeps server functions and the database out of this browser-only unit test.
vi.mock('../attendance.functions', () => ({ readMyAttendance: vi.fn() }))

class TestSource extends EventTarget {
  static source: TestSource
  close = vi.fn()
  constructor() {
    super()
    TestSource.source = this
  }
  send(data: unknown, topic = 'gps-presence') {
    this.dispatchEvent(new MessageEvent(topic, { data: JSON.stringify(data) }))
  }
}

afterEach(() => vi.unstubAllGlobals())

it('refreshes only the signed-in employee overview on their own GPS zone change', () => {
  vi.stubGlobal('EventSource', TestSource)
  const client = new QueryClient()
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <RealtimeProvider actorId="crew">{children}</RealtimeProvider>
      </QueryClientProvider>
    )
  }
  const { unmount } = renderHook(() => useGpsPresenceRealtime('crew'), {
    wrapper,
  })

  act(() => TestSource.source.send({ recipientId: 'other' }))
  act(() => TestSource.source.send({ recipientId: 'crew', extra: true }))
  act(() => TestSource.source.send({ recipientId: 'crew' }, 'jobs'))
  expect(invalidate).not.toHaveBeenCalled()

  act(() => TestSource.source.send({ recipientId: 'crew' }))
  expect(invalidate).toHaveBeenCalledExactlyOnceWith({
    queryKey: ['my-attendance', 'crew'],
  })

  unmount()
  expect(TestSource.source.close).toHaveBeenCalledOnce()
})
