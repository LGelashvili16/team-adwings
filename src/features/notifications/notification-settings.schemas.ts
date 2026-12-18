import { z } from 'zod'
import { hasPermission, roleSchema } from '#/lib/authorization/permissions'
import { fullAccessRoles } from './notification-recipients'

/**
 * Policy roles hear about new and reopened jobs. By default that is the people who take or
 * dispatch the work (claim or assign crews). Administrative roles holding every permission are
 * left out: they can still add themselves, and job creators always hear about their own jobs.
 */
export const defaultJobNotificationRoles = roleSchema.options.filter(
  (role) =>
    (hasPermission([role], 'jobs.claim') ||
      hasPermission([role], 'jobs.assign')) &&
    !fullAccessRoles.includes(role),
)

export const notificationSettingsSchema = z.strictObject({
  jobNotificationRoles: z
    .array(z.enum(roleSchema.options, { error: 'არჩეული როლი არასწორია.' }), {
      error: 'აირჩიეთ შეტყობინების მიმღები როლები.',
    })
    .max(roleSchema.options.length, 'როლების რაოდენობა არასწორია.')
    .refine(
      (roles) => new Set(roles).size === roles.length,
      'როლი სიაში მეორდება.',
    )
    .transform((roles) =>
      roleSchema.options.filter((role) => roles.includes(role)),
    ),
})
