import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { PayrollMonthControl } from './payroll-month-control'

it('picks a month by name across years without a day grid', async () => {
  const user = userEvent.setup()
  const change = vi.fn()
  render(<PayrollMonthControl month="2026-11" onChange={change} />)

  await user.click(
    screen.getByRole('button', { name: 'სახელფასო თვე: ნოემბერი 2026' }),
  )
  expect(screen.queryByRole('grid')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'ნოემბერი 2026' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await user.click(screen.getByRole('button', { name: 'შემდეგი წელი' }))
  await user.click(screen.getByRole('button', { name: 'იანვარი 2027' }))
  expect(change).toHaveBeenCalledWith('2027-01')
})
