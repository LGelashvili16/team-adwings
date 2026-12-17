import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import { permissionsMiddleware } from '#/lib/auth/auth.middleware'
import { guideTopicsFor } from './server/guide.content.server'

/**
 * The whole guide in one read: it is small and static, so switching topics needs no round trip.
 * The middleware rechecks guide.read on every call; the page guard alone is not authorization.
 * Topics with their own permission (the VPS server commands) are left out here, on the server,
 * for readers without it, so their text never reaches those browsers.
 */
export const getGuide = createServerFn({ method: 'GET' })
  .middleware([permissionsMiddleware('guide.read')])
  .handler(({ context }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    return { topics: guideTopicsFor(context.actor) }
  })
