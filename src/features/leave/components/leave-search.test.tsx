import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { LeaveSearch } from './leave-search'

describe('vacation URL filter behavior', () => {
  it('debounces search, resets pagination, and preserves focus when the applied URL arrives', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const view = render(
      <LeaveSearch
        search={{ page: 3, status: 'pending' }}
        onChange={onChange}
      />,
    )
    const input = screen.getByLabelText('მოთხოვნების ძიება')
    await user.type(input, 'ანა')
    expect(onChange).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledExactlyOnceWith(
        { page: 1, q: 'ანა', status: 'pending', sort: 'newest' },
        true,
      ),
    )
    view.rerender(
      <LeaveSearch
        search={{ page: 1, q: 'ანა', status: 'pending', sort: 'newest' }}
        onChange={onChange}
      />,
    )
    expect(input).toHaveFocus()
    expect(input).toHaveValue('ანა')
  })
  it('cancels a stale draft when Back/Forward restores another URL', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const view = render(
      <LeaveSearch search={{ q: 'ანა' }} onChange={onChange} />,
    )
    await user.type(screen.getByLabelText('მოთხოვნების ძიება'), 'ბ')
    view.rerender(
      <LeaveSearch search={{ q: 'ბექა', page: 2 }} onChange={onChange} />,
    )
    await waitFor(() =>
      expect(screen.getByLabelText('მოთხოვნების ძიება')).toHaveValue('ბექა'),
    )
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350))
    })
    expect(onChange).not.toHaveBeenCalled()
  })
  it('commits explicit status changes immediately while preserving sorting', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <LeaveSearch search={{ page: 4, sort: 'oldest' }} onChange={onChange} />,
    )
    await user.click(
      screen.getByRole('combobox', { name: 'მოთხოვნის სტატუსი' }),
    )
    await user.click(await screen.findByRole('option', { name: 'მოლოდინში' }))
    expect(onChange).toHaveBeenCalledExactlyOnceWith(
      { page: 1, q: '', status: 'pending', sort: 'oldest' },
      false,
    )
  })
  it('leaves a notification request filter while preserving applied filters and cancelling a pending draft', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const search = {
      requestId: '019aac01-0000-7000-8000-000000000001',
      page: 3,
      q: 'ანა',
      status: 'pending' as const,
      sort: 'oldest' as const,
    }
    const view = render(<LeaveSearch search={search} onChange={onChange} />)
    const input = screen.getByLabelText('მოთხოვნების ძიება')
    await user.type(input, 'ბ')
    await user.click(screen.getByRole('button', { name: 'ყველა მოთხოვნა' }))
    const next = { ...search, requestId: undefined, page: 1 }
    expect(onChange).toHaveBeenCalledExactlyOnceWith(next, false)
    expect(input).toHaveValue('ანა')
    view.rerender(<LeaveSearch search={next} onChange={onChange} />)
    expect(
      screen.queryByRole('button', { name: 'ყველა მოთხოვნა' }),
    ).not.toBeInTheDocument()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350))
    })
    expect(onChange).toHaveBeenCalledTimes(1)
  })
  it('cancels pending drafts when Back/Forward changes only the notification request ID', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const search = { q: 'ანა', page: 1 }
    const view = render(<LeaveSearch search={search} onChange={onChange} />)
    const input = screen.getByLabelText('მოთხოვნების ძიება')
    await user.type(input, 'ბ')
    view.rerender(
      <LeaveSearch
        search={{
          ...search,
          requestId: '019aac01-0000-7000-8000-000000000001',
        }}
        onChange={onChange}
      />,
    )
    await waitFor(() => expect(input).toHaveValue('ანა'))
    expect(screen.getByRole('button', { name: 'ყველა მოთხოვნა' })).toBeVisible()
    await user.type(input, 'გ')
    view.rerender(<LeaveSearch search={search} onChange={onChange} />)
    await waitFor(() => expect(input).toHaveValue('ანა'))
    expect(
      screen.queryByRole('button', { name: 'ყველა მოთხოვნა' }),
    ).not.toBeInTheDocument()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350))
    })
    expect(onChange).not.toHaveBeenCalled()
  })
  it('clears active leave filters with the reset icon button', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <LeaveSearch
        search={{ page: 2, q: 'ანა', status: 'cancelled', sort: 'oldest' }}
        onChange={onChange}
      />,
    )
    await user.click(
      screen.getByRole('button', { name: 'ფილტრების გასუფთავება' }),
    )
    expect(onChange).toHaveBeenCalledExactlyOnceWith(
      {
        page: 1,
        q: undefined,
        status: undefined,
        sort: undefined,
      },
      false,
    )
  })
})
