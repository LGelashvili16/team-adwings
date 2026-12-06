import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { formatTimeDraft, parseTimeDraft, TimeInput } from './time-input'

describe('formatTimeDraft', () => {
  it('places the colon and pads hours that cannot start a two-digit hour', () => {
    expect(formatTimeDraft('1')).toBe('1')
    expect(formatTimeDraft('14')).toBe('14')
    expect(formatTimeDraft('1430')).toBe('14:30')
    expect(formatTimeDraft('9')).toBe('09')
    expect(formatTimeDraft('930')).toBe('09:30')
    expect(formatTimeDraft('9:5')).toBe('09:5')
    expect(formatTimeDraft('14:305')).toBe('14:30')
    expect(formatTimeDraft('1a4b')).toBe('14')
  })

  it('lets backspace remove the colon', () => {
    expect(formatTimeDraft('14:')).toBe('14:')
    expect(formatTimeDraft('14')).toBe('14')
  })
})

describe('parseTimeDraft', () => {
  it('accepts only complete 24-hour times', () => {
    expect(parseTimeDraft('00:00')).toBe('00:00')
    expect(parseTimeDraft('23:59')).toBe('23:59')
    expect(parseTimeDraft('24:00')).toBe('')
    expect(parseTimeDraft('12:60')).toBe('')
    expect(parseTimeDraft('12:3')).toBe('')
  })
})

function ControlledTimeInput({
  initial,
  onChange,
}: {
  initial: string
  onChange: (value: string) => void
}) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <label htmlFor="time">დრო</label>
      <TimeInput
        id="time"
        value={value}
        onChange={(next) => {
          setValue(next)
          onChange(next)
        }}
      />
      <button type="button" onClick={() => setValue('08:15')}>
        გადაყენება
      </button>
    </>
  )
}

describe('TimeInput', () => {
  it('shows an afternoon time on the 24-hour clock', () => {
    render(<ControlledTimeInput initial="18:45" onChange={vi.fn()} />)
    expect(screen.getByLabelText('დრო')).toHaveValue('18:45')
  })

  it('reports a time only once it is complete', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<ControlledTimeInput initial="" onChange={onChange} />)
    const input = screen.getByLabelText('დრო')

    await user.type(input, '173')
    expect(input).toHaveValue('17:3')
    expect(onChange).not.toHaveBeenCalled()

    await user.type(input, '0')
    expect(input).toHaveValue('17:30')
    expect(onChange).toHaveBeenLastCalledWith('17:30')

    await user.type(input, '{Backspace}')
    expect(input).toHaveValue('17:3')
    expect(onChange).toHaveBeenLastCalledWith('')
  })

  it('completes an hour on blur and follows outside value changes', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<ControlledTimeInput initial="" onChange={onChange} />)
    const input = screen.getByLabelText('დრო')

    await user.type(input, '9')
    await user.tab()
    expect(input).toHaveValue('09:00')
    expect(onChange).toHaveBeenLastCalledWith('09:00')

    await user.click(screen.getByRole('button', { name: 'გადაყენება' }))
    expect(input).toHaveValue('08:15')
  })
})
