import { useRef, useState } from 'react'
import {
  IconArrowDown,
  IconArrowUp,
  IconMapPinPlus,
  IconPencil,
  IconTrash,
} from '@tabler/icons-react'
import { DatePicker } from '#/components/common/date-picker'
import { Button } from '#/components/ui/button'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { BUSINESS_TRIP_MAX_STOPS } from '../business-trips.rules'
import { TripPlaceDraftPanel } from './trip-place-draft-panel'
import { TripMapWorkspace } from './trip-map-workspace'
import { TripRouteMap } from './trip-route-map'
import { TripStartRow } from './trip-start-row'
import { tripStopInputSchema } from '../business-trips.schemas'
import type { BusinessTripForm } from '../hooks/use-business-trip-form'
import type { TripDraftMode } from './trip-place-draft-panel'
import type { TripRouteStart } from './trip-route-preview'

type Point = { latitude: number; longitude: number }

/**
 * The route of a trip, top to bottom: where it starts (decision 20), the map where places are
 * searched and picked, the place being picked with its road route, and the stops in visiting order
 * with the day the crew arrives (decision 19). Everything happens on the page: a search result or
 * a click on the map starts a draft under the map, which is confirmed or cancelled there.
 */
export function TripStopsSection({
  actorId,
  form,
  office,
  disabled,
}: {
  actorId: string
  form: BusinessTripForm
  /** The current office, or null before it is set on the jobs map. */
  office: Point | null
  disabled: boolean
}) {
  const searchRef = useRef<HTMLInputElement>(null)
  // Opens the map and the route editor almost full screen, as on the jobs map.
  const [expanded, setExpanded] = useState(false)
  // The place being picked: a new stop, a stop being moved, or the trip's own start.
  const [draft, setDraft] = useState<{
    mode: TripDraftMode
    index: number | null
    place: Point | null
    label: string
    startId: string | null
    error: string
  } | null>(null)
  function beginDraft(
    mode: TripDraftMode,
    index: number | null,
    place: Point | null,
    label: string,
  ) {
    setDraft({ mode, index, place, label, startId: null, error: '' })
  }
  /** After a move or removal the new first stop is reached on the trip's first day. */
  function keepFirstOnStart() {
    if (form.state.values.stops.length > 0)
      form.setFieldValue('stops[0].arrivalDate', form.state.values.startDate)
  }
  return (
    <form.Subscribe selector={(state) => state.values.origin}>
      {(origin) => {
        const start =
          origin.kind === 'custom'
            ? {
                latitude: origin.latitude,
                longitude: origin.longitude,
                custom: true,
              }
            : office
              ? { ...office, custom: false }
              : null
        return (
          <div className="flex flex-col gap-group-gap">
            <form.Field name="stops" mode="array">
              {(stopsField) => {
                const stops = stopsField.state.value
                const editingIndex = draft?.mode === 'edit' ? draft.index : null
                const editing =
                  editingIndex === null ? undefined : stops.at(editingIndex)
                // The preview can start from the trip's start or any stop before the one picked.
                const before =
                  editingIndex === null ? stops : stops.slice(0, editingIndex)
                const routeStarts: TripRouteStart[] = [
                  ...(start
                    ? [
                        {
                          id: 'start',
                          label:
                            origin.kind === 'custom' ? origin.label : 'ოფისი',
                          latitude: start.latitude,
                          longitude: start.longitude,
                          kind: origin.kind,
                          number: null,
                        },
                      ]
                    : []),
                  ...before.map((stop, index) => ({
                    id: `stop:${index}`,
                    label: stop.label,
                    latitude: stop.latitude,
                    longitude: stop.longitude,
                    kind: 'stop' as const,
                    number: index + 1,
                  })),
                ]
                // The paid drive comes from the previous stop, or from the trip's start.
                const draftStartId =
                  draft?.startId ?? routeStarts.at(-1)?.id ?? null
                const draftFrom =
                  draft && draft.mode !== 'start'
                    ? (routeStarts.find((item) => item.id === draftStartId) ??
                      null)
                    : null

                function confirmDraft() {
                  if (!draft) return
                  const parsed = tripStopInputSchema
                    .pick({ label: true, latitude: true, longitude: true })
                    .safeParse({
                      label: draft.label,
                      latitude: draft.place?.latitude,
                      longitude: draft.place?.longitude,
                    })
                  if (!parsed.success) {
                    setDraft({
                      ...draft,
                      error:
                        draft.place === null
                          ? 'მოძებნეთ ადგილი ან დააწკაპუნეთ რუკაზე.'
                          : (parsed.error.issues[0]?.message ??
                            'აირჩიეთ ადგილი.'),
                    })
                    return
                  }
                  const place = parsed.data
                  if (draft.mode === 'start') {
                    form.setFieldValue('origin', { kind: 'custom', ...place })
                  } else if (editing && editingIndex !== null) {
                    // A new place is a new stop for routing; the server drops its old drives.
                    const samePlace =
                      editing.latitude === place.latitude &&
                      editing.longitude === place.longitude
                    stopsField.replaceValue(editingIndex, {
                      ...editing,
                      ...place,
                      id: samePlace ? editing.id : undefined,
                    })
                  } else {
                    const values = form.state.values
                    stopsField.pushValue({
                      ...place,
                      arrivalDate:
                        values.stops.at(-1)?.arrivalDate ?? values.startDate,
                    })
                  }
                  setDraft(null)
                }

                return (
                  <TripMapWorkspace
                    expanded={expanded}
                    onExpandedChange={setExpanded}
                    map={
                      <TripRouteMap
                        expanded={expanded}
                        onExpandedChange={setExpanded}
                        actorId={actorId}
                        start={start}
                        stops={stops}
                        disabled={disabled}
                        searchRef={searchRef}
                        canAdd={stops.length < BUSINESS_TRIP_MAX_STOPS}
                        officeSet={office !== null}
                        routeChoice={{
                          starts: routeStarts,
                          startId: draftStartId,
                          onStartChange: (startId) =>
                            setDraft((current) =>
                              current ? { ...current, startId } : current,
                            ),
                        }}
                        onSetStart={(place) => {
                          beginDraft('start', null, place, '')
                        }}
                        onOfficeStart={() => {
                          form.setFieldValue('origin', { kind: 'office' })
                          if (draft?.mode === 'start') setDraft(null)
                        }}
                        draft={
                          draft
                            ? {
                                place: draft.place,
                                from: draftFrom,
                                editingIndex,
                                start: draft.mode === 'start',
                              }
                            : null
                        }
                        onPick={(picked) => {
                          if (stops.length >= BUSINESS_TRIP_MAX_STOPS && !draft)
                            return
                          const point = {
                            latitude: picked.latitude,
                            longitude: picked.longitude,
                          }
                          // A pick without a draft starts a new stop; a search result names it.
                          setDraft((current) =>
                            current
                              ? {
                                  ...current,
                                  place: point,
                                  label:
                                    current.label.trim() || !picked.label
                                      ? current.label
                                      : picked.label,
                                  error: '',
                                }
                              : {
                                  mode: 'add',
                                  index: null,
                                  place: point,
                                  label: picked.label ?? '',
                                  startId: null,
                                  error: '',
                                },
                          )
                        }}
                      />
                    }
                  >
                    {draft ? (
                      <TripPlaceDraftPanel
                        mode={draft.mode}
                        label={draft.label}
                        error={draft.error}
                        hasPlace={draft.place !== null}
                        onLabelChange={(label) =>
                          setDraft({ ...draft, label, error: '' })
                        }
                        onConfirm={confirmDraft}
                        onCancel={() => setDraft(null)}
                      />
                    ) : null}
                    <form.Field name="origin">
                      {(field) => (
                        <TripStartRow
                          value={field.state.value}
                          picking={draft?.mode === 'start'}
                          officeSet={office !== null}
                          disabled={disabled}
                          onOffice={() => {
                            field.handleChange({ kind: 'office' })
                            if (draft?.mode === 'start') setDraft(null)
                          }}
                          onPickCustom={() => {
                            const current = field.state.value
                            beginDraft(
                              'start',
                              null,
                              current.kind === 'custom' ? current : null,
                              current.kind === 'custom' ? current.label : '',
                            )
                            searchRef.current?.focus()
                          }}
                        />
                      )}
                    </form.Field>
                    {stops.length === 0 ? (
                      <p className="rounded-xl border border-dashed bg-muted/20 px-4 py-6 text-center text-body text-muted-foreground">
                        დაამატეთ მივლინების ადგილი.
                      </p>
                    ) : (
                      <ol
                        className="@container flex flex-col gap-2"
                        aria-label="მივლინების ადგილები"
                      >
                        {stops.map((stop, index) => (
                          <li
                            key={
                              stop.id ??
                              `${index}-${stop.latitude}-${stop.longitude}`
                            }
                            className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2.5 rounded-xl border bg-background/60 p-3 @md:grid-cols-[auto_minmax(0,1fr)_auto]"
                          >
                            <span
                              aria-hidden="true"
                              className="flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-semibold text-background"
                            >
                              {index + 1}
                            </span>
                            <p className="text-label min-w-0 self-center break-words">
                              {stop.label}
                            </p>
                            <div className="col-span-2 @md:col-start-2">
                              <form.Field name={`stops[${index}].arrivalDate`}>
                                {(field) => (
                                  <Field
                                    className="gap-1.5"
                                    data-invalid={!field.state.meta.isValid}
                                  >
                                    <div className="flex flex-col gap-1.5 @md:flex-row @md:items-center @md:gap-3">
                                      <FieldLabel
                                        htmlFor={`trip-stop-date-${index}`}
                                        className="text-caption shrink-0 whitespace-nowrap"
                                      >
                                        ჩასვლა
                                      </FieldLabel>
                                      <form.Subscribe
                                        selector={(state) => ({
                                          first: state.values.startDate,
                                          end: state.values.endDate,
                                          previous:
                                            index > 0
                                              ? state.values.stops.at(index - 1)
                                                  ?.arrivalDate
                                              : undefined,
                                        })}
                                      >
                                        {({ first, end, previous }) => (
                                          <div className="w-full @md:max-w-56">
                                            <DatePicker
                                              required
                                              id={`trip-stop-date-${index}`}
                                              value={field.state.value}
                                              minimum={previous ?? first}
                                              maximum={end}
                                              // The first stop is reached on the first trip day.
                                              disabled={disabled || index === 0}
                                              invalid={
                                                !field.state.meta.isValid
                                              }
                                              onChange={field.handleChange}
                                              onBlur={field.handleBlur}
                                            />
                                          </div>
                                        )}
                                      </form.Subscribe>
                                    </div>
                                    <FieldError
                                      id={`trip-stop-date-${index}-error`}
                                      errors={field.state.meta.errors}
                                    />
                                  </Field>
                                )}
                              </form.Field>
                            </div>
                            <div className="col-span-2 flex items-center justify-between gap-2 border-t pt-2 @md:col-span-1 @md:col-start-3 @md:row-start-1 @md:justify-end @md:gap-0.5 @md:border-t-0 @md:pt-0">
                              <div className="flex items-center gap-0.5">
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  disabled={disabled || index === 0}
                                  aria-label={`${stop.label}: ზემოთ გადატანა`}
                                  title="ზემოთ"
                                  onClick={() => {
                                    stopsField.moveValue(index, index - 1)
                                    keepFirstOnStart()
                                  }}
                                >
                                  <IconArrowUp aria-hidden="true" />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  disabled={
                                    disabled || index === stops.length - 1
                                  }
                                  aria-label={`${stop.label}: ქვემოთ გადატანა`}
                                  title="ქვემოთ"
                                  onClick={() => {
                                    stopsField.moveValue(index, index + 1)
                                    keepFirstOnStart()
                                  }}
                                >
                                  <IconArrowDown aria-hidden="true" />
                                </Button>
                              </div>
                              <div className="flex items-center gap-0.5">
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  disabled={disabled}
                                  aria-label={`${stop.label}: ადგილის შეცვლა`}
                                  title="ადგილის შეცვლა"
                                  onClick={() =>
                                    beginDraft('edit', index, stop, stop.label)
                                  }
                                >
                                  <IconPencil aria-hidden="true" />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  disabled={disabled}
                                  aria-label={`${stop.label}: წაშლა`}
                                  title="წაშლა"
                                  className="text-destructive"
                                  onClick={() => {
                                    stopsField.removeValue(index)
                                    keepFirstOnStart()
                                  }}
                                >
                                  <IconTrash aria-hidden="true" />
                                </Button>
                              </div>
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                    {/* While a place is being picked its own panel holds the actions. */}
                    <div hidden={draft !== null}>
                      <Button
                        type="button"
                        variant="outline"
                        depth="raised"
                        className="w-full sm:w-auto"
                        disabled={
                          disabled || stops.length >= BUSINESS_TRIP_MAX_STOPS
                        }
                        onClick={() => {
                          beginDraft('add', null, null, '')
                          searchRef.current?.focus()
                        }}
                      >
                        <IconMapPinPlus
                          data-icon="inline-start"
                          aria-hidden="true"
                        />
                        ადგილის დამატება
                      </Button>
                    </div>
                  </TripMapWorkspace>
                )
              }}
            </form.Field>
          </div>
        )
      }}
    </form.Subscribe>
  )
}
