import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { MonthlyAmountBreakdown } from './monthly-amount-breakdown'

const amounts = {
  baseMinor: 100000,
  bonusMinor: 0,
  premiumMinor: 0,
  compensationMinor: 400000,
  fineMinor: 5000,
}

it('lists the salary and each non-zero adjustment that makes up the total', () => {
  render(<MonthlyAmountBreakdown amounts={amounts} baseLabel="ხელფასი(თვე)" />)
  const terms = screen.getAllByRole('term').map((term) => term.textContent)
  expect(terms).toEqual(['ხელფასი(თვე)', 'კომპენსაციები', 'ჯარიმები'])
  const values = screen
    .getAllByRole('definition')
    .map((value) => value.textContent.replace(/\s/g, ' '))
  expect(values).toEqual(['1 000,00 ₾', '4 000,00 ₾', '− 50,00 ₾'])
})

it('omits the salary line for an adjustment-only record', () => {
  render(<MonthlyAmountBreakdown amounts={{ ...amounts, fineMinor: 0 }} />)
  expect(screen.getAllByRole('term').map((term) => term.textContent)).toEqual([
    'კომპენსაციები',
  ])
})
