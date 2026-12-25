import { z } from 'zod'
import { accountDirectorySearchSchema } from '#/lib/account-directory.schemas'
import {
  permissionOverridesSchema,
  roleSchema,
} from '#/lib/authorization/permissions'
import { accountIdSchema, boundedReasonSchema } from './access.schemas'

export const adminAccountSearchSchema = accountDirectorySearchSchema.extend({
  /** Accounts holding this role, alone or together with others. */
  role: roleSchema.optional(),
})
export const adminAccountListSchema = adminAccountSearchSchema.extend({
  page: adminAccountSearchSchema.shape.page.default(1),
  q: adminAccountSearchSchema.shape.q.default(''),
  sort: adminAccountSearchSchema.shape.sort.default('name-asc'),
})
export const updateAccountAuthorizationSchema = z.object({
  userId: accountIdSchema,
  roles: z
    .array(roleSchema, { error: 'მიუთითეთ როლების სია.' })
    .min(1, 'აირჩიეთ მინიმუმ ერთი როლი.')
    .max(roleSchema.options.length, 'როლების რაოდენობა არასწორია.'),
  permissionOverrides: permissionOverridesSchema,
  expectedRoles: z
    .string({ error: 'ანგარიშის უფლებები არასწორია.' })
    .min(1, 'ანგარიშის უფლებები არასწორია.')
    .max(512, 'ანგარიშის უფლებები არასწორია.'),
  expectedOverrides: permissionOverridesSchema,
  reason: boundedReasonSchema,
})
export const adminAccountActionSchema = z.object({
  userId: accountIdSchema,
  action: z.enum(['suspend', 'restore', 'revoke_sessions'], {
    error: 'მოქმედება არასწორია.',
  }),
  reason: boundedReasonSchema,
})
export const accountHistorySchema = z.object({
  userId: accountIdSchema,
  /** Id of the oldest entry already shown; absent for the newest page. */
  before: z.uuid({ error: 'ისტორიის გვერდი არასწორია.' }).optional(),
})
export type AdminAccountSearch = z.infer<typeof adminAccountSearchSchema>
export type AdminAccountList = z.infer<typeof adminAccountListSchema>

export const roleCatalogQuerySchema = z
  .string({ error: 'ძიება არასწორია.' })
  .trim()
  .max(100, 'ძიება მაქსიმუმ 100 სიმბოლოს უნდა შეიცავდეს.')
/**
 * URL state of the read-only role catalogue. An edited or outdated value falls back to the default
 * view instead of an error page.
 */
export const roleCatalogSearchSchema = z.object({
  view: z
    .enum(['role', 'compare'], { error: 'ხედი არასწორია.' })
    .optional()
    .catch(undefined),
  /** The role opened in the role view. */
  role: roleSchema.optional().catch(undefined),
  /** Compared roles, always in catalogue order; absent means every role. */
  roles: z
    .array(roleSchema, { error: 'როლების სია არასწორია.' })
    .min(1, 'აირჩიეთ მინიმუმ ერთი როლი.')
    .max(roleSchema.options.length, 'როლების რაოდენობა არასწორია.')
    .transform((roles) =>
      roleSchema.options.filter((role) => roles.includes(role)),
    )
    .optional()
    .catch(undefined),
  /** Hides permissions on which the compared roles agree. */
  different: z
    .boolean({ error: 'ფილტრი არასწორია.' })
    .optional()
    .catch(undefined),
  q: roleCatalogQuerySchema.optional().catch(undefined),
})
export type RoleCatalogSearch = z.infer<typeof roleCatalogSearchSchema>
