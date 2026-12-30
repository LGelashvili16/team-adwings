import { describe, expect, it } from 'vitest'
import type { AbsenceHistoryItem } from '#/features/leave/leave.types'
import {
  approvedAbsenceOn,
  mergeAbsencesByDate,
} from './attendance-absences.rules'

const absence = (
  id: string,
  startDate: string,
  endDate: string | null = startDate,
  status: AbsenceHistoryItem['status'] = 'approved',
): AbsenceHistoryItem => ({
  id,
  kind: 'unpaid_day_off',
  startDate,
  endDate,
  status,
})
const order = (
  dates: string[],
  absences: AbsenceHistoryItem[],
  direction: 'asc' | 'desc' | 'none',
) =>
  mergeAbsencesByDate(dates, absences, (date) => date, direction).map(
    (entry) => (entry.kind === 'day' ? entry.row : entry.absence.id),
  )

describe('absences between attendance rows', () => {
  const absences = [
    absence('newest', '2026-12-20'),
    absence('oldest', '2026-12-01'),
    absence('middle', '2026-12-16'),
  ]
  it('follows the date direction of the rows', () => {
    expect(order(['2026-12-17', '2026-12-15'], absences, 'desc')).toEqual([
      'newest',
      '2026-12-17',
      'middle',
      '2026-12-15',
      'oldest',
    ])
    expect(order(['2026-12-15', '2026-12-17'], absences, 'asc')).toEqual([
      'oldest',
      '2026-12-15',
      'middle',
      '2026-12-17',
      'newest',
    ])
  })
  it('keeps every absence when rows are missing, on the same day or sorted by time', () => {
    expect(order([], absences, 'desc')).toEqual(['newest', 'middle', 'oldest'])
    expect(order(['2026-12-16', '2026-12-16'], [absences[2]], 'desc')).toEqual([
      '2026-12-16',
      '2026-12-16',
      'middle',
    ])
    expect(order(['2026-12-15', '2026-12-17'], absences, 'none')).toEqual([
      '2026-12-15',
      '2026-12-17',
      'oldest',
      'middle',
      'newest',
    ])
  })
  it('finds only approved absences covering a date', () => {
    const list = [
      absence('pending', '2026-12-10', '2026-12-10', 'pending'),
      absence('range', '2026-12-14', '2026-12-16'),
      absence('open', '2026-12-28', null),
    ]
    expect(approvedAbsenceOn(list, '2026-12-10')).toBeUndefined()
    expect(approvedAbsenceOn(list, '2026-12-16')?.id).toBe('range')
    expect(approvedAbsenceOn(list, '2026-12-17')).toBeUndefined()
    expect(approvedAbsenceOn(list, '2026-12-31')?.id).toBe('open')
  })
})
