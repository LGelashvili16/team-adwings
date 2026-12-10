import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { AttendanceDayPicker } from './attendance-day-picker'

it('uses the supplied company today and supports keyboard date selection', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  render(
    <AttendanceDayPicker
      date="2026-11-04"
      today="2026-11-05"
      onChange={onChange}
    />,
  )
  await user.click(screen.getByRole('button', { name: 'დღეს' }))
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('2026-11-05'))
  await user.click(screen.getByRole('button', { name: 'სამუშაო დღის არჩევა' }))
  const day = screen.getByRole('button', { name: 'სამშაბათი, 3 ნოემბერი 2026' })
  day.focus()
  await user.keyboard('{Enter}')
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('2026-11-03'))
})

it('restores an externally changed date without remounting the focused controls', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  const { rerender } = render(
    <AttendanceDayPicker
      date="2026-11-04"
      today="2026-11-05"
      onChange={onChange}
    />,
  )
  const previous = screen.getByRole('button', { name: 'წინა დღე' })
  await user.click(previous)
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('2026-11-03'))
  rerender(
    <AttendanceDayPicker
      date="2026-11-03"
      today="2026-11-05"
      onChange={onChange}
    />,
  )
  expect(previous).toHaveFocus()
  expect(
    screen.getByRole('button', { name: 'სამუშაო დღის არჩევა' }),
  ).toHaveTextContent('3 ნოე 2026')
  await user.click(screen.getByRole('button', { name: 'შემდეგი დღე' }))
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('2026-11-04'))
})

it('navigates whole weeks and returns to the company-local current week', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  const view = render(
    <AttendanceDayPicker
      weekly
      date="2026-11-12"
      today="2026-11-12"
      onChange={onChange}
    />,
  )
  expect(
    screen.getByRole('button', { name: 'სამუშაო კვირის არჩევა' }),
  ).toHaveTextContent('9 ნოე 2026 - 15 ნოე 2026')
  expect(screen.getByRole('button', { name: 'შემდეგი კვირა' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'წინა კვირა' }))
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('2026-11-02'))
  view.rerender(
    <AttendanceDayPicker
      weekly
      date="2026-11-02"
      today="2026-11-12"
      onChange={onChange}
    />,
  )
  await user.click(screen.getByRole('button', { name: 'შემდეგი კვირა' }))
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('2026-11-09'))
  await user.click(screen.getByRole('button', { name: 'მიმდინარე კვირა' }))
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('2026-11-09'))
})

it('highlights and picks whole weeks from the week calendar', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  render(
    <AttendanceDayPicker
      weekly
      date="2026-11-12"
      today="2026-11-12"
      onChange={onChange}
    />,
  )
  await user.click(
    screen.getByRole('button', { name: 'სამუშაო კვირის არჩევა' }),
  )
  const grid = screen.getByRole('grid')
  const selectedDays = () =>
    within(grid)
      .getAllByRole('gridcell', { selected: true })
      .map((cell) => cell.dataset.day)
  expect(selectedDays()).toHaveLength(7)
  expect(selectedDays()[0]).toBe('2026-11-09')
  // Hover and keyboard focus highlight the day's whole row, which is exactly one week.
  const otherWeek = screen
    .getByRole('button', { name: 'ოთხშაბათი, 4 ნოემბერი 2026' })
    .closest('tr')
  expect(
    [...(otherWeek?.querySelectorAll('td') ?? [])].map(
      (cell) => cell.dataset.day,
    ),
  ).toEqual([
    '2026-11-02',
    '2026-11-03',
    '2026-11-04',
    '2026-11-05',
    '2026-11-06',
    '2026-11-07',
    '2026-11-08',
  ])
  expect(otherWeek).toHaveClass('has-[button:enabled:hover]:bg-primary/15')
  await user.click(
    screen.getByRole('button', { name: 'ოთხშაბათი, 4 ნოემბერი 2026' }),
  )
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('2026-11-02'))
})

it('picks a month by name instead of a day grid', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  render(
    <AttendanceDayPicker
      monthly
      date="2026-11-01"
      today="2026-11-12"
      onChange={onChange}
    />,
  )
  await user.click(screen.getByRole('button', { name: 'სამუშაო თვის არჩევა' }))
  expect(screen.queryByRole('grid')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'დეკემბერი 2026' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'წინა წელი' }))
  await user.click(screen.getByRole('button', { name: 'მარტი 2025' }))
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('2025-03-01'))
})
