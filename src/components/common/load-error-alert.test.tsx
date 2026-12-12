import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { LoadErrorAlert } from './load-error-alert'

const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast: toasts }))

const reload = vi.hoisted(() => vi.fn())
vi.mock('#/lib/reload-page', () => ({ reloadPage: reload }))

beforeEach(() => vi.clearAllMocks())

it('always offers a full page reload for installed apps without a browser toolbar', async () => {
  render(<LoadErrorAlert>ხელფასი ვერ ჩაიტვირთა.</LoadErrorAlert>)
  expect(screen.getByRole('alert')).toHaveTextContent('ხელფასი ვერ ჩაიტვირთა.')
  expect(
    screen.queryByRole('button', { name: 'ხელახლა ცდა' }),
  ).not.toBeInTheDocument()
  await userEvent.click(
    screen.getByRole('button', { name: 'გვერდის განახლება' }),
  )
  expect(reload).toHaveBeenCalledOnce()
})

it('reports the outcome of an in-place retry once', async () => {
  const onRetry = vi
    .fn()
    .mockResolvedValueOnce({ isError: true, data: undefined })
    .mockResolvedValueOnce({ isError: false, data: { ok: false } })
    .mockResolvedValueOnce({ isError: false, data: { ok: true } })
  render(<LoadErrorAlert onRetry={onRetry}>სია ვერ ჩაიტვირთა.</LoadErrorAlert>)
  const retry = screen.getByRole('button', { name: 'ხელახლა ცდა' })
  await userEvent.click(retry)
  await userEvent.click(retry)
  expect(toasts.error).toHaveBeenCalledTimes(2)
  await userEvent.click(retry)
  expect(toasts.success).toHaveBeenCalledExactlyOnceWith('მონაცემები განახლდა.')
  expect(reload).not.toHaveBeenCalled()
})

it('leaves outcome reporting to callers that handle it themselves', async () => {
  const onRetry = vi.fn()
  render(
    <LoadErrorAlert onRetry={onRetry} retrying>
      სია ვერ ჩაიტვირთა.
    </LoadErrorAlert>,
  )
  const retry = screen.getByRole('button', { name: 'ხელახლა ცდა' })
  expect(retry).toBeDisabled()
  expect(retry).toHaveAttribute('aria-busy', 'true')
  expect(toasts.success).not.toHaveBeenCalled()
})
