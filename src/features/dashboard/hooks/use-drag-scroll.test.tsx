import { fireEvent, render, screen } from '@testing-library/react'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { useDragScroll } from './use-drag-scroll'

// jsdom has no PointerEvent; a MouseEvent with the pointer fields is enough for the handlers.
class TestPointerEvent extends MouseEvent {
  pointerId: number
  pointerType: string
  constructor(
    type: string,
    init: MouseEventInit & { pointerId?: number; pointerType?: string } = {},
  ) {
    super(type, init)
    this.pointerId = init.pointerId ?? 1
    this.pointerType = init.pointerType ?? 'mouse'
  }
}
const originalPointerEvent = globalThis.PointerEvent

beforeAll(() => {
  globalThis.PointerEvent = TestPointerEvent as typeof PointerEvent
  window.matchMedia = vi.fn().mockReturnValue({ matches: false })
})
afterAll(() => {
  globalThis.PointerEvent = originalPointerEvent
})

function Row({ onOpen }: { onOpen: () => void }) {
  const dragScroll = useDragScroll<HTMLUListElement>()
  return (
    <ul aria-label="ტრეკერები" {...dragScroll}>
      <li>
        <button type="button" onClick={onOpen}>
          ფურგონი 1
        </button>
      </li>
    </ul>
  )
}

function renderScrollableRow(onOpen = vi.fn()) {
  render(<Row onOpen={onOpen} />)
  const row = screen.getByRole('list', { name: 'ტრეკერები' })
  // A 400px row holding 1000px of tiles, as layout would measure it.
  Object.defineProperty(row, 'scrollWidth', { value: 1000 })
  Object.defineProperty(row, 'clientWidth', { value: 400 })
  const captured = new Set<number>()
  row.setPointerCapture = (id) => void captured.add(id)
  row.hasPointerCapture = (id) => captured.has(id)
  row.releasePointerCapture = (id) => void captured.delete(id)
  row.scrollBy = vi.fn() as typeof row.scrollBy
  return { row, onOpen }
}

describe('useDragScroll', () => {
  it('follows a mouse drag, pauses snapping meanwhile and does not open the tile', () => {
    const { row, onOpen } = renderScrollableRow()
    const tile = screen.getByRole('button', { name: 'ფურგონი 1' })

    fireEvent.pointerDown(tile, { clientX: 300, button: 0 })
    fireEvent.pointerMove(tile, { clientX: 220 })
    expect(row.scrollLeft).toBe(80)
    expect(row).toHaveAttribute('data-dragging', 'true')

    fireEvent.pointerUp(tile, { clientX: 220 })
    expect(row).not.toHaveAttribute('data-dragging')
    // The release hands the remaining momentum to a smooth scroll that the snap settles.
    expect(row.scrollBy).toHaveBeenCalledWith(
      expect.objectContaining({ behavior: 'smooth' }),
    )
    fireEvent.click(tile)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('treats a press without movement as an ordinary click', () => {
    const { row, onOpen } = renderScrollableRow()
    const tile = screen.getByRole('button', { name: 'ფურგონი 1' })

    fireEvent.pointerDown(tile, { clientX: 300, button: 0 })
    fireEvent.pointerMove(tile, { clientX: 297 })
    fireEvent.pointerUp(tile, { clientX: 297 })
    fireEvent.click(tile)

    expect(row.scrollLeft).toBe(0)
    expect(row.scrollBy).not.toHaveBeenCalled()
    expect(onOpen).toHaveBeenCalledOnce()
  })

  it('leaves touch input to native scrolling', () => {
    const { row } = renderScrollableRow()
    const tile = screen.getByRole('button', { name: 'ფურგონი 1' })

    fireEvent.pointerDown(tile, {
      clientX: 300,
      button: 0,
      pointerType: 'touch',
    })
    fireEvent.pointerMove(tile, { clientX: 200, pointerType: 'touch' })

    expect(row.scrollLeft).toBe(0)
    expect(row).not.toHaveAttribute('data-dragging')
  })
})
