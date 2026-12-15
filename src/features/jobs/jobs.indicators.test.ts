import { expect, it } from 'vitest'
import { jobIndicators, jobMarkerPriority } from './jobs.indicators'

const now = Date.parse('2026-11-24T20:30:00Z')
it.each(['dueTomorrow', 'isOverdue'] as const)(
  'prioritizes overlapping pins with %s and unread indicators',
  (indicator) => {
    const ordinary = { isNew: false, dueTomorrow: false, isOverdue: false }
    const deadline = { ...ordinary, [indicator]: true }
    const unread = { ...ordinary, isNew: true }
    const both = { ...deadline, isNew: true }
    expect(jobMarkerPriority(deadline, false, 'pending')).toBeGreaterThan(
      jobMarkerPriority(ordinary, false, 'pending'),
    )
    expect(jobMarkerPriority(unread, false, 'pending')).toBeGreaterThan(
      jobMarkerPriority(deadline, false, 'pending'),
    )
    expect(jobMarkerPriority(both, false, 'pending')).toBeGreaterThan(
      jobMarkerPriority(unread, false, 'pending'),
    )
    expect(jobMarkerPriority(ordinary, true, 'pending')).toBeGreaterThan(
      jobMarkerPriority(both, false, 'pending'),
    )
  },
)
it('leaves GPS trackers (priority 5) between unselected and selected jobs', () => {
  const both = { isNew: true, dueTomorrow: true, isOverdue: true }
  expect(jobMarkerPriority(both, false, 'pending')).toBeLessThan(5)
  expect(jobMarkerPriority(both, true, 'completed')).toBeGreaterThan(5)
})
it.each(['completed', 'rejected'] as const)(
  'keeps %s pins beneath every open job unless selected',
  (status) => {
    const ordinary = { isNew: false, dueTomorrow: false, isOverdue: false }
    const unread = { ...ordinary, isNew: true }
    for (const open of ['pending', 'en_route', 'on_site'] as const)
      expect(jobMarkerPriority(ordinary, false, open)).toBeGreaterThan(
        jobMarkerPriority(unread, false, status),
      )
    expect(jobMarkerPriority(ordinary, true, status)).toBeGreaterThan(
      jobMarkerPriority(unread, false, 'pending'),
    )
  },
)
it('marks unfinished jobs overdue once their Tbilisi calendar day ends', () => {
  const pending = { deadline: '2026-11-24', status: 'pending' as const }
  expect(
    jobIndicators(pending, Date.parse('2026-11-24T19:59:59Z')).isOverdue,
  ).toBe(false)
  expect(jobIndicators(pending, now)).toMatchObject({
    isOverdue: true,
    dueTomorrow: false,
  })
  expect(jobIndicators({ ...pending, deadline: null }, now).isOverdue).toBe(
    false,
  )
  for (const status of ['completed', 'rejected'] as const)
    expect(jobIndicators({ ...pending, status }, now).isOverdue).toBe(false)
})
it('uses the company calendar after local midnight and omits closed jobs', () => {
  expect(
    jobIndicators({ deadline: '2026-11-26', status: 'pending' }, now)
      .dueTomorrow,
  ).toBe(true)
  expect(
    jobIndicators({ deadline: '2026-11-25', status: 'pending' }, now)
      .dueTomorrow,
  ).toBe(false)
  for (const status of ['completed', 'rejected'] as const)
    expect(
      jobIndicators({ deadline: '2026-11-26', status }, now).dueTomorrow,
    ).toBe(false)
})
it('retains the new label after five minutes but stops pulsing and respects per-user read state', () => {
  const job = {
    status: 'pending' as const,
    isUnread: true,
    createdAt: new Date(now - 299_999).toISOString(),
  }
  expect(jobIndicators(job, now)).toMatchObject({ isNew: true, pulse: true })
  expect(jobIndicators(job, now + 1)).toMatchObject({
    isNew: true,
    pulse: false,
  })
  expect(jobIndicators({ ...job, isUnread: false }, now)).toMatchObject({
    isNew: false,
    pulse: false,
  })
  expect(
    jobIndicators(
      { ...job, createdAt: new Date(now + 1000).toISOString() },
      now,
    ).pulse,
  ).toBe(false)
})
