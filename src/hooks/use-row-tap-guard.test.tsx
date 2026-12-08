import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useRowTapGuard } from './use-row-tap-guard'

function GuardedRow({ onOpen }: { onOpen: () => void }) {
  const tapGuard = useRowTapGuard()
  return (
    <div
      role="row"
      {...tapGuard.rowPointerProps}
      onClick={() => {
        if (!tapGuard.isScrollGesture()) onOpen()
      }}
    >
      თანამშრომელი
    </div>
  )
}

function press(row: HTMLElement, init: { pointerType: string }) {
  fireEvent.pointerDown(row, {
    pointerId: 1,
    pointerType: init.pointerType,
    isPrimary: true,
    clientX: 100,
    clientY: 100,
  })
}

function setup() {
  const onOpen = vi.fn()
  render(<GuardedRow onOpen={onOpen} />)
  return { onOpen, row: screen.getByRole('row') }
}

describe('useRowTapGuard', () => {
  it('opens the row after a still touch tap', () => {
    const { onOpen, row } = setup()
    press(row, { pointerType: 'touch' })
    fireEvent.pointerUp(document, { pointerId: 1 })
    fireEvent.click(row)
    expect(onOpen).toHaveBeenCalledOnce()
  })

  it('ignores the click that follows a touch drag', () => {
    const { onOpen, row } = setup()
    press(row, { pointerType: 'touch' })
    fireEvent.pointerMove(document, {
      pointerId: 1,
      clientX: 100,
      clientY: 130,
    })
    fireEvent.pointerUp(document, { pointerId: 1 })
    fireEvent.click(row)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('ignores the click when a container scrolled during the press', () => {
    const { onOpen, row } = setup()
    press(row, { pointerType: 'touch' })
    fireEvent.scroll(document.body)
    fireEvent.pointerUp(document, { pointerId: 1 })
    fireEvent.click(row)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('keeps mouse clicks working even when the mouse moved', () => {
    const { onOpen, row } = setup()
    press(row, { pointerType: 'mouse' })
    fireEvent.pointerMove(document, {
      pointerId: 1,
      clientX: 300,
      clientY: 300,
    })
    fireEvent.click(row)
    expect(onOpen).toHaveBeenCalledOnce()
  })

  it('opens keyboard and programmatic clicks without a preceding press', () => {
    const { onOpen, row } = setup()
    fireEvent.click(row)
    expect(onOpen).toHaveBeenCalledOnce()
  })
})

function GuardedLinkRow({ onNavigate }: { onNavigate: () => void }) {
  const tapGuard = useRowTapGuard()
  return (
    <div role="row" {...tapGuard.linkRowProps}>
      <a
        href="/employees/1"
        onClick={(event) => {
          if (!event.defaultPrevented) onNavigate()
          event.preventDefault()
        }}
      >
        თანამშრომელი
      </a>
    </div>
  )
}

describe('useRowTapGuard link rows', () => {
  it('follows the link after a still touch tap', () => {
    const onNavigate = vi.fn()
    render(<GuardedLinkRow onNavigate={onNavigate} />)
    const link = screen.getByRole('link')
    press(screen.getByRole('row'), { pointerType: 'touch' })
    fireEvent.pointerUp(document, { pointerId: 1 })
    fireEvent.click(link)
    expect(onNavigate).toHaveBeenCalledOnce()
  })

  it('cancels the link click that follows a touch drag', () => {
    const onNavigate = vi.fn()
    render(<GuardedLinkRow onNavigate={onNavigate} />)
    const link = screen.getByRole('link')
    press(screen.getByRole('row'), { pointerType: 'touch' })
    fireEvent.pointerMove(document, {
      pointerId: 1,
      clientX: 100,
      clientY: 130,
    })
    fireEvent.pointerUp(document, { pointerId: 1 })
    fireEvent.click(link)
    expect(onNavigate).not.toHaveBeenCalled()
  })
})
