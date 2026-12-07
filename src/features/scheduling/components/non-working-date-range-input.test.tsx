import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { NonWorkingDateRangeInput } from './non-working-date-range-input'
import type { DateRangeValue } from './non-working-date-range-input'

function Harness() {
  const [value, setValue] = useState<DateRangeValue>({
    startDate: '2026-11-10',
    endDate: '2026-11-10',
  })
  return (
    <NonWorkingDateRangeInput
      id="range"
      value={value}
      minimum="2026-11-10"
      markedDates={new Set(['2026-11-23'])}
      disabled={false}
      invalid={false}
      onChange={setValue}
      onBlur={() => {}}
    />
  )
}

const day = (name: RegExp) => screen.getByRole('button', { name })

describe('NonWorkingDateRangeInput', () => {
  it('picks a single day with one click and a range with a second click', () => {
    render(<Harness />)
    // Base UI popover triggers open on a plain click event in jsdom.
    fireEvent.click(screen.getByRole('button', { name: /10 ნოემბერი 2026/ }))
    expect(day(/ორშაბათი, 23 ნოემბერი 2026/)).toBeDisabled()
    expect(day(/ორშაბათი, 9 ნოემბერი 2026/)).toBeDisabled()

    // A click always starts a fresh selection, even next to the old one.
    fireEvent.click(day(/ხუთშაბათი, 12 ნოემბერი 2026/))
    expect(screen.getByText('1 დღე')).toBeInTheDocument()
    expect(screen.getByText('აირჩიეთ ბოლო დღე')).toBeInTheDocument()

    // An earlier second click becomes the start of the range.
    fireEvent.click(day(/სამშაბათი, 10 ნოემბერი 2026/))
    expect(screen.getByText('3 დღე')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /10 - 12 ნოემბერი 2026/ }),
    ).toBeInTheDocument()

    fireEvent.click(day(/შაბათი, 14 ნოემბერი 2026/))
    expect(screen.getByText('1 დღე')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'მზადაა' }))
    expect(
      screen.getByRole('button', { name: /14 ნოემბერი 2026/ }),
    ).toHaveAttribute('aria-expanded', 'false')
  })
})
