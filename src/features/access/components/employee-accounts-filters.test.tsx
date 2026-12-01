import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { accountSearchSchema } from '../access.schemas'
import { EmployeeAccountsFilters } from './employee-accounts-filters'

describe('EmployeeAccountsFilters', () => {
  it('validates last-added and alphabetical employee sort options', () => {
    expect(accountSearchSchema.parse({ page: 1, sort: 'newest' }).sort).toBe(
      'newest',
    )
    expect(accountSearchSchema.parse({ page: 1, sort: 'name-desc' }).sort).toBe(
      'name-desc',
    )
    expect(
      accountSearchSchema.safeParse({ page: 1, sort: 'created_at' }).success,
    ).toBe(false)
  })

  it('switches to last-added sort, resets page to 1, and clears active filters', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const { rerender } = render(
      <EmployeeAccountsFilters
        search={{
          page: 3,
          q: undefined,
          employment: undefined,
          sort: undefined,
        }}
        onChange={onChange}
      />,
    )

    expect(
      screen.queryByRole('button', { name: 'ფილტრების გასუფთავება' }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('combobox', { name: 'დალაგება' }))
    await user.click(
      await screen.findByRole('option', { name: 'ბოლოს დამატებული' }),
    )

    expect(onChange).toHaveBeenCalledWith(
      { page: 1, q: undefined, employment: undefined, sort: 'newest' },
      false,
    )

    rerender(
      <EmployeeAccountsFilters
        search={{ page: 1, q: 'ანა', employment: 'former', sort: 'newest' }}
        onChange={onChange}
      />,
    )

    await user.click(
      screen.getByRole('button', { name: 'ფილტრების გასუფთავება' }),
    )
    expect(onChange).toHaveBeenLastCalledWith(
      { page: 1, q: undefined, employment: undefined, sort: undefined },
      false,
    )
  })

  it('debounces search input and commits immediately on Enter', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <EmployeeAccountsFilters
        search={{
          page: 2,
          q: undefined,
          employment: undefined,
          sort: undefined,
        }}
        onChange={onChange}
      />,
    )

    const input = screen.getByRole('textbox', { name: 'თანამშრომლის ძიება' })
    await user.type(input, 'ლადო{Enter}')

    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(
        { page: 1, q: 'ლადო', employment: undefined, sort: undefined },
        false,
      ),
    )
  })
})
