import { lazy, Suspense, useRef, useState } from 'react'
import { ClientOnly } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'

import { Skeleton } from '#/components/ui/skeleton'
import { Button } from '#/components/ui/button'
import { IconGps } from '@tabler/icons-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { cn } from '#/lib/utils'
import { hasPermission } from '#/lib/authorization/permissions'
import { GpsMapToggleLayer } from '#/features/gps/components/gps-map-toggle-layer'
import { canManageCompanyOffice, hasJobCoordinates } from '../jobs.rules'
import { companyOfficeQueryOptions } from '../jobs.queries'
import { defaultOfficeDiameter } from '../jobs.schemas'
import { CompanyOfficeDialog } from './company-office-dialog'
import type { CompanyOfficeDraft } from './company-office-dialog'
import { useJobMapSearch } from '../hooks/use-job-map-search'
import { JobsMapOverlays, JobsMapLegend } from './jobs-map-overlays'
import { JobMapSearch } from './job-map-search'
import type { ReactNode } from 'react'
import type { MapCamera } from '#/components/ui/map'
import type {
  JobDetail,
  JobGeofenceDiameter,
  JobMarker,
  JobSearch,
  JobMapPosition,
} from '../jobs.types'
import type { ResolvedLocation } from '../job-locations.types'
import type { Actor } from '#/lib/authorization/actor'

const JobsMap = lazy(() => import('./jobs-map'))
function MapSkeleton() {
  return (
    <div role="status" aria-busy="true" className="h-full min-h-96">
      <span className="sr-only">რუკა იტვირთება</span>
      <Skeleton className="h-full min-h-96 rounded-none" aria-hidden="true" />
    </div>
  )
}

export function JobsMapPanel({
  actor,
  search,
  pins,
  pinsReady,
  geofenceDiameter,
  selected,
  canCreate,
  location,
  sidebar,
  editor,
  onSelect,
  onLocation,
  onCreate,
  onShowJobs,
  onQueryChange,
  onShowCompletedChange,
  showEmpty,
}: {
  actor: Actor
  search: JobSearch
  pins: Array<JobMarker>
  pinsReady: boolean
  geofenceDiameter?: JobGeofenceDiameter
  selected?: JobDetail
  canCreate: boolean
  location: ResolvedLocation | null
  sidebar: ReactNode
  editor: ReactNode
  onSelect: (id: string) => void
  onLocation: (location: ResolvedLocation | null) => void
  onCreate: (position: JobMapPosition) => void
  onShowJobs: (q: string) => void
  onQueryChange: (q: string) => void
  /** Adds or removes completed jobs from the URL status filter. */
  onShowCompletedChange: (show: boolean) => void
  showEmpty: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const [showPlaces, setShowPlaces] = useState(false)
  const [showBuildings, setShowBuildings] = useState(false)
  const [showGeofences, setShowGeofences] = useState(true)
  const [showGps, setShowGps] = useState(true)
  const office = useQuery(companyOfficeQueryOptions(actor.id)).data ?? null
  // Administrators and owners only; the server checks the same permissions again.
  const canManageOffice = canManageCompanyOffice(actor)
  // The draft outlives the dialog's open state, so the form stays mounted while it closes.
  const [officeDraft, setOfficeDraft] = useState<CompanyOfficeDraft | null>(
    null,
  )
  const [officeOpen, setOfficeOpen] = useState(false)
  function pickOffice(position: JobMapPosition) {
    setOfficeDraft({
      latitude: position.latitude,
      longitude: position.longitude,
      diameter: office?.diameter ?? defaultOfficeDiameter,
      moving: office !== null,
    })
    setOfficeOpen(true)
  }
  // The map tool mirrors the status filter, so the server already leaves
  // completed jobs out while it is off.
  const showCompleted = search.status.includes('completed')
  // The server also requires these permissions; this only decides whether to offer the layer.
  const canViewGps =
    hasPermission(actor, 'manage.access') && hasPermission(actor, 'gps.read')
  // A job whose new status the filter excludes leaves the map,
  // even while its details stay open in the side panel.
  const mapSelected =
    selected &&
    hasJobCoordinates(selected) &&
    search.status.includes(selected.status)
      ? selected
      : undefined
  const mapLocation = search.pin ? undefined : (location ?? undefined)
  // GPS pins move aside for these, so a vehicle parked at a job or the office never hides it.
  const fixedPins = [mapSelected, mapLocation, office, ...pins].filter(
    (pin) => pin != null,
  )
  const camera = useRef<MapCamera | null>(null)
  const focused = useRef<string | null>(null)
  const initialPin = useRef(search.pin)
  const inline = useRef<HTMLDivElement>(null)
  const model = useJobMapSearch(actor.id, search, onQueryChange)
  const [focusRequest, setFocusRequest] = useState(0)
  function selectJob(id: string) {
    setFocusRequest((value) => value + 1)
    onSelect(id)
  }
  function toggleExpanded() {
    model.setOpen(false)
    setExpanded((value) => !value)
  }
  const content = (
    <div
      className={cn(
        'grid min-w-0 gap-group-gap lg:grid-cols-[minmax(0,1fr)_22rem]',
        expanded &&
          'min-h-0 flex-1 grid-rows-[minmax(22rem,1fr)_auto] overflow-y-auto lg:grid-rows-1',
      )}
    >
      <div
        className={cn(
          'relative h-[24rem] min-w-0 overflow-hidden rounded-2xl border sm:h-[32rem] lg:h-[min(72dvh,52rem)]',
          expanded && 'h-full min-h-88 lg:h-full lg:min-h-0',
        )}
      >
        <ClientOnly fallback={<MapSkeleton />}>
          <Suspense fallback={<MapSkeleton />}>
            <JobsMap
              actor={actor}
              showCompleted={showCompleted}
              onCompletedChange={onShowCompletedChange}
              controlExtras={
                canViewGps ? (
                  <Button
                    type="button"
                    variant={showGps ? 'default' : 'outline-solid'}
                    depth="raised"
                    size="icon"
                    aria-label="GPS მოწყობილობების ჩვენება"
                    aria-pressed={showGps}
                    title={
                      showGps
                        ? 'GPS მოწყობილობების დამალვა'
                        : 'GPS მოწყობილობების ჩვენება'
                    }
                    onClick={() => setShowGps(!showGps)}
                  >
                    <IconGps aria-hidden="true" />
                  </Button>
                ) : undefined
              }
              showPlaces={showPlaces}
              onPlacesChange={setShowPlaces}
              showBuildings={showBuildings}
              onBuildingsChange={setShowBuildings}
              showGeofences={showGeofences}
              onGeofencesChange={setShowGeofences}
              pins={pins}
              pinsReady={pinsReady}
              geofenceDiameter={geofenceDiameter}
              initialPin={initialPin.current}
              selected={mapSelected}
              location={mapLocation}
              onSelect={selectJob}
              onPick={onCreate}
              showEmpty={showEmpty}
              focusRequest={focusRequest}
              camera={camera}
              focused={focused}
              canCreate={canCreate}
              office={office}
              onOfficePick={canManageOffice ? pickOffice : undefined}
              expanded={expanded}
              onExpand={toggleExpanded}
            >
              {/* The wrapper spans the map width and would otherwise swallow taps on the
                  map tools toggle beneath it; only the search controls take pointer input. */}
              <div className="pointer-events-none absolute top-3 right-14 left-3 z-20 max-w-md md:top-4 md:right-32 md:left-4 md:max-w-lg">
                <JobMapSearch
                  model={model}
                  onLocation={(result) => {
                    setFocusRequest((value) => value + 1)
                    onLocation(result)
                  }}
                  onJob={selectJob}
                  onShowJobs={(q) => {
                    setExpanded(false)
                    onShowJobs(q)
                  }}
                />
              </div>
              {canViewGps ? (
                <GpsMapToggleLayer
                  actorId={actor.id}
                  enabled={showGps}
                  showToggle={false}
                  onEnabledChange={setShowGps}
                  fixedPins={fixedPins}
                />
              ) : null}
              <JobsMapOverlays
                location={search.pin ? null : location}
                canCreate={canCreate}
                onCreate={onCreate}
                onLocation={onLocation}
              />
            </JobsMap>
          </Suspense>
        </ClientOnly>
      </div>
      <aside
        className={cn(
          'min-w-0 overflow-hidden rounded-2xl border bg-card shadow-card lg:max-h-[min(72dvh,52rem)] lg:overflow-y-auto',
          expanded && 'max-h-[40dvh] overflow-y-auto lg:max-h-none',
        )}
      >
        {sidebar}
      </aside>
    </div>
  )
  return (
    <>
      <Dialog
        open={expanded}
        onOpenChange={(open) => {
          model.setOpen(false)
          setExpanded(open)
        }}
      >
        <div
          ref={inline}
          tabIndex={-1}
          className="flex min-w-0 flex-col gap-group-gap rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {expanded ? (
            <div className="h-[24rem] rounded-2xl border bg-muted sm:h-[32rem] lg:h-[min(72dvh,52rem)]" />
          ) : (
            content
          )}
          <JobsMapLegend showGps={canViewGps} />
        </div>
        {expanded ? (
          <DialogContent
            className="flex h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-none flex-col gap-3 rounded-2xl p-3 sm:max-w-none"
            finalFocus={() =>
              inline.current?.querySelector<HTMLButtonElement>(
                '[aria-controls="jobs-map-controls"]',
              ) ??
              inline.current ??
              false
            }
          >
            <DialogHeader className="pr-10">
              <DialogTitle className="text-card-title">
                სამუშაოების რუკა
              </DialogTitle>
              <DialogDescription className="sr-only">
                გაშლილი რუკა, მისამართების ძიება და სამუშაოების მართვა.
              </DialogDescription>
            </DialogHeader>
            {content}
            {editor}
          </DialogContent>
        ) : null}
      </Dialog>
      {!expanded ? editor : null}
      {canManageOffice ? (
        <CompanyOfficeDialog
          actorId={actor.id}
          draft={officeDraft}
          open={officeOpen}
          onOpenChange={setOfficeOpen}
        />
      ) : null}
    </>
  )
}
