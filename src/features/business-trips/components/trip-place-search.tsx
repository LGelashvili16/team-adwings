import { useId, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { IconMapPin, IconSearch, IconX } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { Field, FieldLabel } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#/components/ui/input-group'
import { Popover, PopoverContent, PopoverTitle } from '#/components/ui/popover'
import { Skeleton } from '#/components/ui/skeleton'
import { jobLocationsQueryOptions } from '#/features/jobs/jobs.queries'
import { useDebouncedSearchDraft } from '#/hooks/use-debounced-search-draft'
import type { RefObject } from 'react'

export type FoundPlace = { label: string; latitude: number; longitude: number }

/**
 * The address search that sits on the route map: our Photon server, then Geoapify, as on the jobs
 * map. Results float in a popup under the field, so nothing on the page moves; before three letters
 * the popup explains what to type and that a click on the map works too.
 */
export function TripPlaceSearch({
  actorId,
  inputRef,
  disabled,
  onPick,
}: {
  actorId: string
  inputRef?: RefObject<HTMLInputElement | null>
  disabled?: boolean
  onPick: (place: FoundPlace) => void
}) {
  const id = useId()
  const anchor = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const search = useDebouncedSearchDraft({ value: query, onCommit: setQuery })
  const results = useQuery({
    ...jobLocationsQueryOptions(actorId, query),
    enabled: query.length >= 3,
  })
  const typed = search.draft.trim()
  const found =
    typed === query && results.data && results.data.length > 0
      ? results.data
      : null

  function pickResult(result: NonNullable<typeof found>[number]) {
    onPick({
      label: result.labelKa ?? result.labelEn ?? result.streetNameKa ?? '',
      latitude: result.latitude,
      longitude: result.longitude,
    })
    setOpen(false)
  }

  /** Moves focus through the result buttons with the arrow keys, like a list in a maps app. */
  function focusResult(step: 1 | -1) {
    const buttons = Array.from(
      document
        .getElementById(`${id}-results`)
        ?.querySelectorAll<HTMLButtonElement>('[data-search-result]') ?? [],
    )
    if (buttons.length === 0) return
    const current = buttons.findIndex(
      (button) => button === document.activeElement,
    )
    if (current === -1 && step === -1) {
      inputRef?.current?.focus()
      return
    }
    const next = current + step
    if (next < 0) inputRef?.current?.focus()
    else buttons[Math.min(next, buttons.length - 1)]?.focus()
  }

  return (
    <Popover open={open && !disabled} onOpenChange={setOpen} modal={false}>
      <Field>
        <FieldLabel htmlFor={`${id}-input`} className="sr-only">
          მისამართის ძიება
        </FieldLabel>
        <div ref={anchor}>
          <InputGroup className="bg-background shadow-popover dark:bg-background">
            <InputGroupAddon>
              <IconSearch aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              ref={inputRef}
              id={`${id}-input`}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={open}
              aria-controls={open ? `${id}-results` : undefined}
              autoComplete="off"
              disabled={disabled}
              placeholder="მოძებნეთ ქალაქი, ქუჩა ან ადგილი"
              value={search.draft}
              onFocus={() => setOpen(true)}
              onClick={() => setOpen(true)}
              onChange={(event) => {
                search.setDraft(event.target.value)
                setOpen(true)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setOpen(false)
                // Enter picks the first result; it never submits the trip form around the map.
                if (event.key === 'Enter') {
                  event.preventDefault()
                  if (found?.[0]) pickResult(found[0])
                }
                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  setOpen(true)
                  focusResult(1)
                }
              }}
            />
            {search.draft ? (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  aria-label="ძიების გასუფთავება"
                  onClick={() => {
                    search.setDraft('')
                    setQuery('')
                    inputRef?.current?.focus()
                  }}
                >
                  <IconX aria-hidden="true" />
                </InputGroupButton>
              </InputGroupAddon>
            ) : null}
          </InputGroup>
        </div>
      </Field>
      <PopoverContent
        id={`${id}-results`}
        anchor={anchor}
        align="start"
        sideOffset={6}
        initialFocus={false}
        finalFocus={false}
        className="w-(--anchor-width) max-w-[calc(100vw-2rem)] gap-0 overflow-hidden rounded-xl p-0 shadow-popover"
      >
        <PopoverTitle className="sr-only">ძიების შედეგები</PopoverTitle>
        <div
          className="app-scrollbar max-h-[min(20rem,45dvh)] overflow-y-auto overscroll-contain p-1.5"
          aria-busy={results.isFetching}
        >
          {typed.length < 3 ? (
            <div className="flex items-start gap-3 px-2.5 py-3 text-caption">
              <IconMapPin
                className="mt-0.5 size-icon-md shrink-0"
                aria-hidden="true"
              />
              <span>
                ჩაწერეთ მინიმუმ 3 ასო: ქალაქი, ქუჩა ან ცნობილი ადგილი. ადგილის
                მონიშვნა რუკაზე დაწკაპუნებითაც შეიძლება.
              </span>
            </div>
          ) : results.isPending || typed !== query ? (
            <div role="status" className="flex flex-col gap-1.5 p-1">
              <span className="sr-only">ძიება მიმდინარეობს</span>
              {[0, 1, 2].map((row) => (
                <Skeleton
                  key={row}
                  aria-hidden="true"
                  className="h-9 w-full rounded-lg motion-reduce:animate-none"
                />
              ))}
            </div>
          ) : results.isError ? (
            <p
              role="alert"
              className="px-2.5 py-3 text-caption text-destructive"
            >
              მისამართის ძიება ვერ მოხერხდა. მონიშნეთ ადგილი რუკაზე.
            </p>
          ) : results.data.length === 0 ? (
            <p className="px-2.5 py-3 text-caption">
              ვერ მოიძებნა. სცადეთ სხვა სიტყვა ან მონიშნეთ ადგილი რუკაზე.
            </p>
          ) : (
            <ul
              className="flex flex-col gap-0.5"
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault()
                  focusResult(event.key === 'ArrowDown' ? 1 : -1)
                }
              }}
            >
              {results.data.map((result) => {
                const name =
                  result.labelKa ?? result.labelEn ?? result.streetNameKa ?? ''
                return (
                  <li key={result.sourceId}>
                    <Button
                      type="button"
                      variant="ghost"
                      data-search-result
                      className="h-auto w-full items-start justify-start gap-2.5 px-2.5 py-2 text-left font-normal whitespace-normal"
                      onClick={() => pickResult(result)}
                    >
                      <IconMapPin
                        className="mt-0.5 size-icon-md shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 break-words">{name}</span>
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
        <p className="border-t bg-muted/30 px-3 py-1.5 text-caption">
          მისამართები: © OpenStreetMap · Photon / Geoapify
        </p>
      </PopoverContent>
    </Popover>
  )
}
