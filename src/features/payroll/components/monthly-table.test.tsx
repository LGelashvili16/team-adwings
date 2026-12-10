import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { MonthlyTable } from './monthly-table'
import type { MonthlyDirectoryRow } from '../monthly.types'

const record: MonthlyDirectoryRow = {
  userId: 'worker',
  employeeName: 'ანა თანამშრომელი',
  status: 'draft',
  version: 1,
  bonusMinor: 10000,
  premiumMinor: 0,
  compensationMinor: 0,
  fineMinor: 2000,
  paidAdjustments: null,
  adjustments: [
    {
      kind: 'fine',
      date: '2026-11-20',
      amountMinor: 2000,
      reason: 'დაგვიანება',
    },
    { kind: 'bonus', date: '2026-11-05', amountMinor: 5000, reason: '' },
    { kind: 'bonus', amountMinor: 5000, reason: 'ძველი' },
  ],
}

it('summarizes the lines in one row and lists them by date on demand', async () => {
  const user = userEvent.setup()
  render(<MonthlyTable records={[record]} onOpen={vi.fn()} />)
  const row = screen.getByRole('row', { name: /ანა თანამშრომელი/ })
  // The row keeps one line of height: a count, the dated span and the undated flag.
  expect(within(row).queryAllByRole('listitem')).toHaveLength(0)
  expect(row).toHaveTextContent('5 ნოე - 20 ნოე')
  expect(within(row).getByText('1 თარიღის გარეშე')).toBeInTheDocument()
  expect(row).toHaveTextContent('80,00 ₾')

  await user.click(
    within(row).getByRole('button', {
      name: 'ანა თანამშრომელი: 3 ჩანაწერის ნახვა',
    }),
  )
  const items = await screen.findAllByRole('listitem')
  expect(items.map((item) => item.textContent)).toEqual([
    expect.stringMatching(/^ბონუსი5 ნოემბერი.*50,00/),
    expect.stringMatching(/^ჯარიმა20 ნოემბერი.*დაგვიანება-20,00/),
    expect.stringMatching(/^ბონუსითარიღის გარეშეძველი50,00/),
  ])
})
