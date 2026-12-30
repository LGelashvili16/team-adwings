import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { companyAttendanceStatusFilterSchema } from '../company-attendance.schemas'
import { CompanyAttendanceStatusFilter } from './company-attendance-status-filter'

it('names the chosen status, offers every status and reports the new choice', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  render(<CompanyAttendanceStatusFilter value="blocked" onChange={onChange} />)
  const trigger = screen.getByRole('combobox', { name: 'დასწრების სტატუსი' })
  expect(trigger).toHaveTextContent('შესვლა დაბლოკილია')
  await user.click(trigger)
  expect(await screen.findAllByRole('option')).toHaveLength(
    companyAttendanceStatusFilterSchema.options.length,
  )
  // The icons are decorative, so the option is named by its text alone.
  await user.click(screen.getByRole('option', { name: 'გადასამოწმებელი' }))
  expect(onChange).toHaveBeenCalledExactlyOnceWith('needs-check')
})
