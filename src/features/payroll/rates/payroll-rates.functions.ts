import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import {
  authenticatedMiddleware,
  permissionsMiddleware,
} from '#/lib/auth/auth.middleware'
import { enforcePolicy } from '#/lib/authorization/guards.server'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import {
  cancelPayrollRatesSchema,
  payrollRatesHistorySchema,
  savePayrollRatesSchema,
} from './payroll-rates.schemas'
import {
  cancelPayrollRates,
  PayrollRatesError,
  readOwnPayrollRates,
  readPayrollRates,
  readPayrollRatesHistory,
  savePayrollRates,
} from './server/payroll-rates.service.server'

// Readers also need payroll.read.all or payroll.configure; the service rechecks both against current grants.
const manager = permissionsMiddleware('manage.access')
const configurator = permissionsMiddleware('manage.access', 'payroll.configure')

async function mutation<T>(action: () => Promise<T>, fallback: string) {
  setResponseHeader('Cache-Control', 'private, no-store')
  try {
    return { ok: true as const, value: await enforcePolicy(action) }
  } catch (error) {
    if (error instanceof AuthorizationError) throw error
    return {
      ok: false as const,
      message: error instanceof PayrollRatesError ? error.message : fallback,
    }
  }
}

export const getPayrollRates = createServerFn({ method: 'GET' })
  .middleware([manager])
  .handler(({ context }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    return enforcePolicy(() => readPayrollRates(context.actor))
  })

export const getPayrollRatesHistory = createServerFn({ method: 'GET' })
  .middleware([manager])
  .validator(payrollRatesHistorySchema)
  .handler(({ context, data }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    return enforcePolicy(() => readPayrollRatesHistory(context.actor, data))
  })

export const updatePayrollRates = createServerFn({ method: 'POST' })
  .middleware([configurator])
  .validator(savePayrollRatesSchema)
  .handler(({ context, data }) =>
    mutation(
      () => savePayrollRates(context.actor, data),
      'წესები ვერ შეინახა. სცადეთ ხელახლა.',
    ),
  )

export const withdrawPayrollRates = createServerFn({ method: 'POST' })
  .middleware([configurator])
  .validator(cancelPayrollRatesSchema)
  .handler(({ context, data }) =>
    mutation(
      () => cancelPayrollRates(context.actor, data),
      'ცვლილება ვერ გაუქმდა. სცადეთ ხელახლა.',
    ),
  )

/** Self-service: the subject is always the signed-in account; no input is accepted. */
export const getOwnPayrollRates = createServerFn({ method: 'GET' })
  .middleware([authenticatedMiddleware])
  .handler(({ context }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    return enforcePolicy(() => readOwnPayrollRates(context.actor))
  })
