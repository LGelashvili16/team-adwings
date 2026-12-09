import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { SplitAttendanceSession } from '#/features/payroll/attendance-payroll.types'
import { SessionSpanStrip } from './session-span-strip'
import { buildSessionSpanView } from './session-span.presentation'

const TZ = 'Asia/Tbilisi'

// 1 Dec 10:00 to 2 Dec 10:00 in Tbilisi (UTC+4).
const overnight: SplitAttendanceSession = {
  id: 'night',
  startedAt: '2026-12-01T06:00:00.000Z',
  endedAt: '2026-12-02T06:00:00.000Z',
  parts: [
    { date: '2026-12-01', seconds: 14 * 3600 },
    { date: '2026-12-02', seconds: 10 * 3600 },
  ],
}

function viewFor(date: string) {
  const view = buildSessionSpanView(overnight, date, TZ)
  if (!view) throw new Error('expected a view')
  return view
}

describe('buildSessionSpanView', () => {
  it('describes the whole session and marks the card day as current', () => {
    const view = viewFor('2026-12-01')
    expect(view.startLabel).toBe('1 დეკ 10:00')
    expect(view.endLabel).toBe('2 დეკ 10:00')
    expect(view.totalLabel).toBe('24:00:00')
    expect(view.segments.map((segment) => segment.current)).toEqual([
      true,
      false,
    ])
    expect(view.ticks.map((tick) => tick.label)).toEqual([
      '10:00',
      '00:00',
      '10:00',
    ])
    expect(view.previousDate).toBeNull()
    expect(view.nextDate).toBe('2026-12-02')
  })

  it('points the second part back to the first and skips unrelated days', () => {
    const view = viewFor('2026-12-02')
    expect(view.previousDate).toBe('2026-12-01')
    expect(view.nextDate).toBeNull()
    expect(buildSessionSpanView(overnight, '2026-12-03', TZ)).toBeNull()
  })
})

describe('SessionSpanStrip', () => {
  it('moves focus to the card of the other part', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    render(
      <>
        <SessionSpanStrip
          view={viewFor('2026-12-01')}
          isDateVisible={() => true}
        />
        <article data-review-date="2026-12-02" tabIndex={-1}>
          მეორე დღე
        </article>
      </>,
    )
    const target = screen.getByText('მეორე დღე')
    target.scrollIntoView = vi.fn()

    await user.click(
      screen.getByRole('button', { name: 'სესიის გაგრძელება: 2 დეკ' }),
    )

    expect(target).toHaveFocus()
    vi.unstubAllGlobals()
  })

  it('shows plain text when the other part has no card on screen', () => {
    render(
      <SessionSpanStrip
        view={viewFor('2026-12-02')}
        isDateVisible={() => false}
      />,
    )
    expect(screen.getByText('სესიის დასაწყისი: 1 დეკ')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
