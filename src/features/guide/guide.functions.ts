import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import { permissionsMiddleware } from '#/lib/auth/auth.middleware'
import { guideTopics } from './server/guide.content.server'

/**
 * The whole guide in one read: it is small and static, so switching topics needs no round trip.
 * The middleware rechecks guide.read on every call; the page guard alone is not authorization.
 */
export const getGuide = createServerFn({ method: 'GET' })
  .middleware([permissionsMiddleware('guide.read')])
  .handler(() => {
    setResponseHeader('Cache-Control', 'private, no-store')
    return { topics: guideTopics }
  })
