import { expect, it } from 'vitest'
import {
  dedicatedRoles,
  fullAccessRoles,
  preferDedicatedRecipients,
} from './notification-recipients'

const hr = { id: 'hr', roles: 'hr_manager' }
const admin = { id: 'admin', roles: 'admin' }
const owner = { id: 'owner', roles: 'owner' }

it('treats administrators and owners as full-access roles', () => {
  expect(fullAccessRoles).toEqual(['admin', 'owner'])
  expect(dedicatedRoles('leave.review')).toEqual(['hr_manager'])
})

it('sends operational alerts to HR instead of administrators and owners', () => {
  expect(
    preferDedicatedRecipients([admin, hr, owner], 'leave.review').map(
      (account) => account.id,
    ),
  ).toEqual(['hr'])
})

it('counts an individual grant and a combined HR role as dedicated', () => {
  const granted = {
    id: 'granted',
    roles: 'employee',
    permissionOverrides: { allow: ['leave.review'], deny: [] },
  }
  const combined = { id: 'combined', roles: 'hr_manager,admin' }
  expect(
    preferDedicatedRecipients([admin, granted, combined], 'leave.review').map(
      (account) => account.id,
    ),
  ).toEqual(['granted', 'combined'])
})

it('falls back to administrators and owners when nobody else holds the duty', () => {
  expect(
    preferDedicatedRecipients([admin, owner], 'leave.review').map(
      (account) => account.id,
    ),
  ).toEqual(['admin', 'owner'])
  expect(preferDedicatedRecipients([], 'leave.review')).toEqual([])
})
