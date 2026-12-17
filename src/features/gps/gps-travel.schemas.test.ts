import { describe, expect, it } from 'vitest'
import {
  jobTravelDistanceFormSchema,
  jobTravelDistanceSchema,
} from './gps-travel.schemas'

const jobId = '01935f2e-8f1a-7cc0-9a51-2f6b6f0f3a11'

describe('job travel distance schemas', () => {
  it('accepts a distance with one decimal, or null to return to the computed one', () => {
    expect(jobTravelDistanceSchema.parse({ jobId, distanceKm: 12.3 })).toEqual({
      jobId,
      distanceKm: 12.3,
      reason: '',
    })
    expect(
      jobTravelDistanceSchema.safeParse({ jobId, distanceKm: null }).success,
    ).toBe(true)
  })

  it('rejects out-of-range and overly precise distances with Georgian messages', () => {
    const tooFar = jobTravelDistanceSchema.safeParse({
      jobId,
      distanceKm: 1200,
    })
    expect(tooFar.error?.issues[0]?.message).toBe(
      'მანძილი 1000 კმ-ს ვერ გადააჭარბებს.',
    )
    expect(
      jobTravelDistanceSchema.safeParse({ jobId, distanceKm: 12.34 }).success,
    ).toBe(false)
    expect(
      jobTravelDistanceSchema.safeParse({ jobId, distanceKm: 0 }).success,
    ).toBe(false)
    expect(
      jobTravelDistanceSchema.safeParse({ jobId, distanceKm: 5, extra: 1 })
        .success,
    ).toBe(false)
  })

  it('validates the form text, where empty removes the distance', () => {
    expect(
      jobTravelDistanceFormSchema.safeParse({ distanceKm: '', reason: '' })
        .success,
    ).toBe(true)
    expect(
      jobTravelDistanceFormSchema.safeParse({ distanceKm: '85.5', reason: '' })
        .success,
    ).toBe(true)
    expect(
      jobTravelDistanceFormSchema.safeParse({ distanceKm: 'abc', reason: '' })
        .success,
    ).toBe(false)
    expect(
      jobTravelDistanceFormSchema.safeParse({ distanceKm: '10', reason: 'ab' })
        .success,
    ).toBe(false)
  })
})
