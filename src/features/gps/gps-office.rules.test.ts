import { describe, expect, it } from 'vitest'
import { initialOfficePresence, officeCrossings } from './gps-office.rules'

const zone = { latitude: 41.7151, longitude: 44.8271, diameterMeters: 200 }
const fix = (latitude: number, longitude: number) => ({
  id: 'fix',
  fixAt: new Date('2026-11-21T06:00:00Z'),
  valid: true,
  latitude,
  longitude,
})

describe('office presence', () => {
  it('starts inside or outside from the first fix without a pending crossing', () => {
    expect(initialOfficePresence(fix(41.7152, 44.82715), zone)).toEqual({
      state: 'inside',
      candidateSince: null,
      candidateFixId: null,
      lastFixAt: new Date('2026-11-21T06:00:00Z'),
      lastInsideFixAt: new Date('2026-11-21T06:00:00Z'),
    })
    expect(initialOfficePresence(fix(41.7185, 44.8271), zone)).toMatchObject({
      state: 'outside',
      lastInsideFixAt: null,
    })
  })

  it('turns confirmed transitions into dated crossings', () => {
    const at = new Date('2026-11-21T06:30:00Z')
    expect(officeCrossings({ kind: 'none' })).toEqual([])
    expect(
      officeCrossings({ kind: 'confirm_exit', exitAt: at, exitFixId: 'out' }),
    ).toEqual([{ kind: 'exit', at, fixId: 'out' }])
    expect(
      officeCrossings({ kind: 'confirm_entry', entryAt: at, entryFixId: 'in' }),
    ).toEqual([{ kind: 'entry', at, fixId: 'in' }])
    // Slept inside and woke up outside: only the entry now, the exit after its dwell.
    expect(
      officeCrossings({
        kind: 'confirm_entry_then_pending_exit',
        entryAt: at,
        entryFixId: 'in',
        exitCandidateAt: new Date('2026-11-21T07:00:00Z'),
        exitCandidateFixId: 'out',
      }),
    ).toEqual([{ kind: 'entry', at, fixId: 'in' }])
  })
})
