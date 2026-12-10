import '@tanstack/react-start/server-only'
import { assertPermissions } from '#/lib/authorization/access'
import type { Actor } from '#/lib/authorization/actor'
import { notificationCleanupSchema } from '../notification-cleanup.schemas'
import * as repository from './notification-cleanup.repository.server'

/**
 * Company-wide cleanup is part of notification administration, so it uses the same admin-only grant
 * as the notification policy. It removes other accounts' inbox entries, never only the actor's own.
 */
export async function readNotificationCleanupPreview(
  actor: Actor,
  input: unknown,
) {
  assertPermissions(actor, ['notifications.configure'])
  const { retentionPeriod } = notificationCleanupSchema.parse(input)
  return repository.previewNotificationCleanup(retentionPeriod)
}

export async function runNotificationCleanup(actor: Actor, input: unknown) {
  assertPermissions(actor, ['notifications.configure'])
  const { retentionPeriod } = notificationCleanupSchema.parse(input)
  return repository.purgeNotificationsBefore(actor.id, retentionPeriod)
}
