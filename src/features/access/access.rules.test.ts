import { describe, expect, it } from 'vitest'
import {
  accountCodeSchema,
  accountActionSchema,
  activateAccountSchema,
  provisionAccountSchema,
} from './access.schemas'
import { formatSetupCode, normalizeSetupCode } from './access.rules'

it('normalizes activation usernames before the server looks them up', () => {
  expect(
    activateAccountSchema.parse({
      code: 'ABC234',
      username: '  Giorgi   Beridze.2  ',
      newPassword: 'example-password-123',
    }).username,
  ).toBe('giorgi-beridze.2')
})

describe('setup codes', () => {
  it('groups a 6-character code for display and reads it back unchanged', () => {
    const grouped = formatSetupCode('ABC234')
    expect(grouped).toBe('ABC-234')
    expect(normalizeSetupCode(grouped)).toBe('ABC234')
  })

  it('accepts typed variations of a valid 6-character code', () => {
    expect(accountCodeSchema.parse(' abc-234 ')).toBe('ABC234')
    expect(accountCodeSchema.parse('abc 234')).toBe('ABC234')
    expect(accountCodeSchema.parse('abc234')).toBe('ABC234')
  })

  it.each(['ABC23', 'ABC2345', 'ABCDEFGH2345', 'ABC23O', 'ABC231'])(
    'rejects %s',
    (code) => {
      expect(accountCodeSchema.safeParse(code).success).toBe(false)
    },
  )
})

describe('account action reasons', () => {
  it.each(['issue_activation', 'issue_reset'] as const)(
    'allows an optional bounded reason for %s',
    (action) => {
      expect(
        accountActionSchema.parse({ userId: 'employee', action, reason: '' })
          .reason,
      ).toBe('')
      expect(
        accountActionSchema.parse({ userId: 'employee', action, reason: '   ' })
          .reason,
      ).toBe('')
      expect(
        accountActionSchema.parse({
          userId: 'employee',
          action,
          reason: ' HR ',
        }).reason,
      ).toBe('HR')
      expect(
        accountActionSchema.safeParse({
          userId: 'employee',
          action,
          reason: 'a'.repeat(501),
        }).success,
      ).toBe(false)
    },
  )
  it.each(['suspend', 'restore'] as const)(
    'retains the required reason for %s',
    (action) => {
      expect(
        accountActionSchema.safeParse({
          userId: 'employee',
          action,
          reason: ' ',
        }).success,
      ).toBe(false)
      expect(
        accountActionSchema.safeParse({
          userId: 'employee',
          action,
          reason: 'audit reason',
        }).success,
      ).toBe(true)
    },
  )
})

it('requires an employment date for manager-created accounts', () => {
  const input = { name: 'ანა მაისურაძე', contactEmail: '' }
  for (const employmentStartDate of [undefined, ''])
    expect(
      provisionAccountSchema.safeParse({ ...input, employmentStartDate }).error
        ?.issues[0]?.message,
    ).toBe('მიუთითეთ დასაქმების თარიღი.')
  expect(
    provisionAccountSchema.safeParse({
      ...input,
      employmentStartDate: '2026-12-01',
    }).success,
  ).toBe(true)
})

it('defaults omitted system access to employee without inferring it from the position', () => {
  const input = {
    name: 'ანა მაისურაძე',
    contactEmail: '',
    jobTitle: 'HR',
    employmentStartDate: '2026-12-01',
  }
  expect(provisionAccountSchema.parse(input).roles).toEqual(['employee'])
  expect(
    provisionAccountSchema.safeParse({ ...input, roles: [] }).success,
  ).toBe(false)
  expect(
    provisionAccountSchema.parse({ ...input, roles: ['supervisor'] }).roles,
  ).toEqual(['supervisor'])
})
