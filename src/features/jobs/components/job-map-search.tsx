import { useId, useRef } from 'react'
import type { ReactNode } from 'react'
import './job-map-search.css'
import { IconSearch, IconMinus, IconX } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import { Popover, PopoverContent, PopoverTitle } from '#/components/ui/popover'
import { JobMapSearchResults } from './job-map-search-results'
import type { ResolvedLocation } from '../job-locations.types'
import type {
  JobMapSearchModel,
  MapSearchItem,
} from '../hooks/use-job-map-search'

/** Credit for the address service; Geoapify's free plan requires a visible link. */
const addressSourceLinks: Record<
  ResolvedLocation['source'],
  { href: string; label: string }
> = {
  photon: { href: 'https://photon.komoot.io', label: 'Photon' },
  geoapify: { href: 'https://www.geoapify.com/', label: 'Geoapify' },
}
function AttributionLink({
  href,
  children,
}: {
  href: string
  children: ReactNode
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="underline underline-offset-2"
    >
      {children}
    </a>
  )
}

export function JobMapSearch({
  model,
  onLocation,
  onJob,
  onShowJobs,
}: {
  model: JobMapSearchModel
  onLocation: (location: ResolvedLocation) => void
  onJob: (id: string) => void
  onShowJobs: (q: string) => void
}) {
  const anchor = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const popupId = useId()
  const panelId = useId()
  const open = model.open && model.valid && !model.minimized
  function select(item: MapSearchItem) {
    model.setOpen(false)
    if (item.type === 'location') onLocation(item.location)
    else onJob(item.job.id)
  }
  return (
    <Popover open={open} onOpenChange={model.setOpen} modal={false}>
      <div className="job-map-search" data-collapsed={model.minimized}>
        <Button
          ref={trigger}
          variant="outline-solid"
          depth="raised"
          size="icon-lg"
          className="job-map-search-trigger md:size-control-touch"
          inert={!model.minimized}
          aria-hidden={!model.minimized || undefined}
          aria-expanded={!model.minimized}
          aria-controls={panelId}
          aria-label="რუკაზე ძიების გახსნა"
          title="ძიება"
          onClick={() => {
            model.setMinimized(false)
            model.setOpen(true)
            requestAnimationFrame(() => input.current?.focus())
          }}
        >
          <IconSearch aria-hidden="true" />
        </Button>
        <form
          id={panelId}
          className="job-map-search-panel"
          inert={model.minimized}
          aria-hidden={model.minimized || undefined}
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            void model.form.handleSubmit()
          }}
        >
          <model.form.Field name="q">
            {(field) => (
              <Field data-invalid={!field.state.meta.isValid}>
                <FieldLabel htmlFor="job-map-search" className="sr-only">
                  მდებარეობის ან სამუშაოს ძიება
                </FieldLabel>
                <div ref={anchor}>
                  <InputGroup className="h-control-lg rounded-xl bg-background shadow-popover md:h-control-touch dark:bg-background">
                    <InputGroupAddon className="pl-3">
                      <IconSearch
                        className="size-icon-md md:size-icon-lg"
                        aria-hidden="true"
                      />
                    </InputGroupAddon>
                    <InputGroupInput
                      ref={input}
                      id="job-map-search"
                      role="combobox"
                      aria-autocomplete="list"
                      className="text-sm placeholder:text-sm md:text-base md:placeholder:text-base"
                      placeholder="ქუჩა, მისამართი ან სამუშაო"
                      value={field.state.value}
                      onChange={(event) => {
                        field.handleChange(event.target.value)
                        model.setOpen(true)
                      }}
                      onClick={() => model.setOpen(true)}
                      onBlur={field.handleBlur}
                      aria-haspopup="dialog"
                      aria-expanded={open}
                      aria-controls={open ? popupId : undefined}
                      aria-invalid={!field.state.meta.isValid}
                      aria-describedby={
                        field.state.meta.errors.length
                          ? 'job-map-search-error'
                          : undefined
                      }
                      onKeyDown={(event) => {
                        if (event.key === 'ArrowDown') {
                          event.preventDefault()
                          model.setOpen(true)
                          const first =
                            popup.current?.querySelector<HTMLButtonElement>(
                              '[data-search-result]',
                            )
                          if (first) first.focus()
                          else
                            requestAnimationFrame(() =>
                              popup.current
                                ?.querySelector<HTMLButtonElement>(
                                  '[data-search-result]',
                                )
                                ?.focus(),
                            )
                        }
                      }}
                    />
                    <InputGroupAddon
                      align="inline-end"
                      className="gap-1 pr-1.5 has-[>button]:mr-0"
                    >
                      {model.value ? (
                        <Button
                          type="button"
                          variant="secondary"
                          depth="raised"
                          size="icon-xs"
                          className="size-7 md:size-8"
                          aria-label="რუკის ძიების გასუფთავება"
                          onClick={() => {
                            field.handleChange('')
                            input.current?.focus()
                          }}
                        >
                          <IconX className="size-icon-sm" aria-hidden="true" />
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="secondary"
                        depth="raised"
                        size="icon-xs"
                        className="size-7 md:size-8"
                        aria-label="რუკის ძიების ჩაკეცვა"
                        title="ძიების ჩაკეცვა"
                        onClick={() => {
                          model.setOpen(false)
                          model.setMinimized(true)
                          requestAnimationFrame(() => trigger.current?.focus())
                        }}
                      >
                        <IconMinus
                          className="size-icon-sm"
                          aria-hidden="true"
                        />
                      </Button>
                    </InputGroupAddon>
                  </InputGroup>
                </div>
                <FieldError
                  id="job-map-search-error"
                  errors={field.state.meta.errors}
                  className="rounded-lg bg-background p-2"
                />
              </Field>
            )}
          </model.form.Field>
        </form>
      </div>
      <PopoverContent
        id={popupId}
        ref={popup}
        anchor={anchor}
        align="start"
        sideOffset={8}
        initialFocus={false}
        finalFocus={(interaction) =>
          interaction === 'keyboard'
            ? model.minimized
              ? trigger.current
              : input.current
            : false
        }
        className="w-(--anchor-width) max-w-[calc(100vw-2rem)] gap-0 overflow-hidden rounded-xl p-0"
      >
        <PopoverTitle className="sr-only">რუკის ძიების შედეგები</PopoverTitle>
        <div className="app-scrollbar max-h-[min(28rem,50dvh,var(--available-height))] overflow-y-auto overscroll-contain p-2">
          <JobMapSearchResults model={model} onSelect={select} />
        </div>
        {model.jobsTotal > 5 ? (
          <div className="border-t p-2">
            <Button
              variant="outline"
              depth="raised"
              className="w-full"
              onClick={() => {
                model.setOpen(false)
                onShowJobs(model.query)
              }}
            >
              ყველა სამუშაოს ნახვა ({model.jobsTotal})
            </Button>
          </div>
        ) : null}
        <p className="border-t bg-muted/30 px-3.5 py-2 text-xs text-muted-foreground">
          მისამართები:{' '}
          <AttributionLink href="https://www.openstreetmap.org/copyright">
            © OpenStreetMap
          </AttributionLink>
          {model.addressSources.map((source) => (
            <span key={source}>
              {' · '}
              <AttributionLink href={addressSourceLinks[source].href}>
                {addressSourceLinks[source].label}
              </AttributionLink>
            </span>
          ))}
        </p>
      </PopoverContent>
    </Popover>
  )
}
