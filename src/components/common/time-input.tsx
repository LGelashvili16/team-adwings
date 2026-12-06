import { useState } from 'react'
import type { ComponentProps } from 'react'
import { Input } from '#/components/ui/input'

/**
 * Shapes typed text into a 24-hour `HH:MM` draft: keeps digits, places the
 * colon after the hours, and pads an hour that cannot start a two-digit hour
 * (3-9) so `930` reads as `09:30`.
 */
export function formatTimeDraft(raw: string): string {
  const digitsOf = (text: string) => text.replace(/\D/g, '')
  const colon = raw.indexOf(':')
  if (colon === -1) {
    let digits = digitsOf(raw)
    if (/^[3-9]/.test(digits)) digits = `0${digits}`
    const minutes = digits.slice(2, 4)
    return minutes ? `${digits.slice(0, 2)}:${minutes}` : digits
  }
  const hours = digitsOf(raw.slice(0, colon)).slice(0, 2)
  if (!hours) return ''
  const minutes = digitsOf(raw.slice(colon + 1)).slice(0, 2)
  return `${hours.padStart(2, '0')}:${minutes}`
}

/** The complete `HH:MM` value of a draft, or an empty string while it is incomplete or out of range. */
export function parseTimeDraft(draft: string): string {
  const match = /^(\d{2}):(\d{2})$/.exec(draft)
  if (!match) return ''
  const [, hours = '', minutes = ''] = match
  return Number(hours) <= 23 && Number(minutes) <= 59 ? draft : ''
}

/** Completes a draft that only names the hour, for example `9` or `14`, to a full time. */
function completeTimeDraft(draft: string): string {
  return /^\d{1,2}:?$/.test(draft)
    ? formatTimeDraft(`${draft.replace(':', '').padStart(2, '0')}:00`)
    : draft
}

/**
 * Time field that always uses the 24-hour clock. The native time input follows
 * the operating system's regional setting, which shows AM/PM on some computers.
 *
 * Like the native input, `onChange` receives `HH:MM` once the time is complete
 * and an empty string while it is incomplete or invalid.
 */
export function TimeInput({
  value,
  onChange,
  onBlur,
  ...props
}: Omit<
  ComponentProps<typeof Input>,
  'type' | 'value' | 'onChange' | 'inputMode' | 'maxLength'
> & {
  value: string
  onChange: (value: string) => void
}) {
  const [draft, setDraft] = useState(value)
  const [committed, setCommitted] = useState(value)
  // A new value from outside (a reset or another field) replaces the draft;
  // the empty value sent for an incomplete draft keeps the typed text.
  if (value !== committed) {
    setCommitted(value)
    if (value !== parseTimeDraft(draft)) setDraft(value)
  }

  const update = (next: string) => {
    setDraft(next)
    const parsed = parseTimeDraft(next)
    setCommitted(parsed)
    if (parsed !== value) onChange(parsed)
  }

  return (
    <Input
      {...props}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={5}
      placeholder={props.placeholder ?? 'სს:წწ'}
      value={draft}
      onChange={(event) => update(formatTimeDraft(event.target.value))}
      onBlur={(event) => {
        const completed = completeTimeDraft(draft)
        if (completed !== draft) update(completed)
        onBlur?.(event)
      }}
    />
  )
}
