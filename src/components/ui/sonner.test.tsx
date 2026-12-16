import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { toast } from 'sonner'
import { Toaster } from './sonner'

afterEach(() => {
  toast.dismiss()
})

it('displays Sonner notifications without a close button', async () => {
  render(<Toaster />)
  act(() => {
    toast.success('განრიგი შენახულია.')
  })
  // Sonner renders a toast at opacity 0 and fades it in from an effect after mount
  // (`data-mounted`), so wait for that instead of checking once on a slower machine.
  const message = await screen.findByText('განრიგი შენახულია.')
  await waitFor(() => expect(message).toBeVisible())
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
