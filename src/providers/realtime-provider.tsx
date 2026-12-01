import { useEffect, useState } from 'react'
import { RealtimeContext } from '#/contexts/realtime-context'
import { realtimeTopicSchema } from '#/lib/realtime/realtime.schemas'
import type {
  RealtimeSubscriber,
  RealtimeSubscription,
} from '#/contexts/realtime-context'
import type { RealtimeTopic } from '#/lib/realtime/realtime.schemas'
import type { ReactNode } from 'react'

/** One account-scoped connection; feature consumers only subscribe to its topics. */
export function RealtimeProvider({
  actorId,
  children,
}: {
  actorId: string
  children: ReactNode
}) {
  const [subscribers] = useState(
    () => new Map<RealtimeTopic, Set<RealtimeSubscriber>>(),
  )
  const [subscribe] = useState<RealtimeSubscription>(
    () => (topic: RealtimeTopic, subscriber: RealtimeSubscriber) => {
      let listeners = subscribers.get(topic)
      if (!listeners) {
        listeners = new Set()
        subscribers.set(topic, listeners)
      }
      listeners.add(subscriber)
      return () => {
        listeners.delete(subscriber)
        if (!listeners.size) subscribers.delete(topic)
      }
    },
  )
  const topicsKey = realtimeTopicSchema.options.join(',')
  useEffect(() => {
    if (typeof EventSource === 'undefined') return
    const closedState = EventSource.CLOSED ?? 2
    let sessionEnded = false
    let hiddenAt: number | null = null

    function connect() {
      const next = new EventSource('/api/events')
      for (const topic of realtimeTopicSchema.options) {
        next.addEventListener(topic, (event: MessageEvent<string>) => {
          let data: unknown
          try {
            data = JSON.parse(event.data)
          } catch {
            return
          }
          for (const subscriber of subscribers.get(topic) ?? []) subscriber(data)
        })
      }
      next.addEventListener('session-ended', () => {
        sessionEnded = true
        next.close()
      })
      return next
    }

    let source = connect()

    function reconnect(force = false) {
      if (sessionEnded) return
      if (!force && source.readyState !== closedState) return
      source.close()
      source = connect()
    }

    // Mobile PWAs can suspend the SSE socket while backgrounded without firing an error.
    function onVisibilityChange() {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now()
        return
      }
      const hiddenMs = hiddenAt === null ? 0 : Date.now() - hiddenAt
      hiddenAt = null
      reconnect(hiddenMs >= 20_000)
    }

    function onOnline() {
      reconnect()
    }

    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) reconnect(true)
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('online', onOnline)
    window.addEventListener('pageshow', onPageShow)

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('pageshow', onPageShow)
      source.close()
    }
  }, [actorId, subscribers, topicsKey])
  return <RealtimeContext value={subscribe}>{children}</RealtimeContext>
}
