import {
  IconPlus,
  IconX,
  IconCalendarDue,
  IconExclamationMark,
  IconMap2,
  IconBuilding,
} from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { GpsMapLegendSections } from '#/features/gps/components/gps-map-legend'
import { jobKinds, jobStatuses } from '../jobs.presentation'
import { companyOfficeColor, jobGeofenceColor } from '../jobs.geofence'
import { jobStatusSchema } from '../jobs.schemas'
import { JobPinShape } from './job-pin-shape'
import { JobStatusBadge } from './job-status-badge'
import type { CSSProperties, ReactNode } from 'react'
import type { ResolvedLocation } from '../job-locations.types'
import type { JobMapPosition } from '../jobs.types'

export function JobsMapOverlays({
  location,
  canCreate,
  onCreate,
  onLocation,
}: {
  location: ResolvedLocation | null
  canCreate: boolean
  onCreate: (position: JobMapPosition) => void
  onLocation: (location: ResolvedLocation | null) => void
}) {
  return (
    <>
      {location ? (
        <div className="absolute bottom-3 left-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-control-gap rounded-xl border bg-background p-2.5 shadow-popover md:bottom-4 md:left-4 md:max-w-[calc(100%-6rem)] md:gap-3 md:p-3">
          <p className="min-w-0 flex-1 text-xs leading-relaxed break-words md:text-sm">
            {location.labelKa ?? location.labelEn}
          </p>
          {canCreate ? (
            <Button
              onClick={() =>
                onCreate({
                  longitude: location.longitude,
                  latitude: location.latitude,
                  address: location.labelKa ?? location.labelEn ?? '',
                })
              }
            >
              <IconPlus aria-hidden="true" />
              სამუშაოს დამატება
            </Button>
          ) : null}
          <Button
            variant="outline"
            depth="raised"
            size="icon"
            aria-label="ნაპოვნი მდებარეობის დახურვა"
            onClick={() => onLocation(null)}
          >
            <IconX aria-hidden="true" />
          </Button>
        </div>
      ) : null}
    </>
  )
}

const legendGroupClass =
  'flex min-w-0 flex-col gap-2.5 rounded-xl border border-border/60 bg-muted/25 p-3'
const legendChipClass =
  'inline-flex items-center gap-2 rounded-lg border border-border/70 bg-card py-1.5 pr-2.5 pl-2 text-xs font-medium text-foreground shadow-2xs'

/** The job and office pin from the map at a smaller size, with the same outline and icon colors. */
function LegendPin({
  fill,
  color,
  children,
}: {
  fill: string
  color: string
  children: ReactNode
}) {
  return (
    <span
      aria-hidden="true"
      className="job-pin-trigger block shrink-0"
      // Keeps the tip in proportion: 8px on the 44px map pin.
      style={{ '--job-pin-tip-height': '5px', color } as CSSProperties}
    >
      <span className="relative flex size-7 items-center justify-center">
        <JobPinShape fill={fill} />
        {children}
      </span>
    </span>
  )
}

const CompletedKindIcon = jobKinds.installation.icon
const CompletedIcon = jobStatuses.completed.icon

export function JobsMapLegend({ showGps = false }: { showGps?: boolean }) {
  return (
    <Card
      size="sm"
      role="group"
      aria-label="რუკის ნიშნების განმარტება"
      className="gap-0 rounded-2xl bg-gradient-to-br from-primary/[0.03] via-card to-card"
    >
      <CardHeader className="border-b border-border/60 py-3">
        <CardTitle
          role="heading"
          aria-level={2}
          className="text-card-title flex items-center gap-control-gap"
        >
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted/80 text-muted-foreground ring-1 ring-inset ring-border/70 md:size-9 md:rounded-xl"
            aria-hidden="true"
          >
            <IconMap2 className="size-icon-md md:size-icon-lg" />
          </span>
          რუკის ნიშნები
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 p-3.5 md:grid-cols-2 md:p-4 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.05fr)_minmax(0,1.3fr)]">
        <div
          role="group"
          aria-label="სამუშაოს ტიპები"
          className={legendGroupClass}
        >
          <span className="text-caption font-medium">სამუშაოს ტიპები</span>
          <div className="flex flex-wrap items-center gap-2">
            {Object.entries(jobKinds).map(([kind, item]) => {
              const Icon = item.icon
              return (
                <span key={kind} className={legendChipClass}>
                  <LegendPin
                    fill={item.markerStyle.backgroundColor}
                    color={item.markerStyle.color}
                  >
                    <Icon className="relative size-3.5" />
                  </LegendPin>
                  {item.label}
                </span>
              )
            })}
          </div>
        </div>

        <div
          role="group"
          aria-label="სამუშაოს სტატუსები"
          className={legendGroupClass}
        >
          <span className="text-caption font-medium">სამუშაოს სტატუსები</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {jobStatusSchema.options.map((status) => (
              <JobStatusBadge
                key={status}
                status={status}
                className="h-6 px-2.5"
              />
            ))}
          </div>
        </div>

        <div
          className={`${legendGroupClass} md:col-span-2 xl:col-span-1`}
          role="group"
          aria-label="სამუშაოს დამატებითი ნიშნები"
        >
          <span className="text-caption font-medium">დამატებითი ნიშნები</span>
          <div className="flex flex-wrap items-stretch gap-2">
            <span className={legendChipClass}>
              <span
                aria-hidden="true"
                className="size-7 shrink-0 rounded-full border-2"
                style={{
                  borderColor: jobGeofenceColor,
                  backgroundColor: `color-mix(in srgb, ${jobGeofenceColor} 20%, transparent)`,
                }}
              />
              გეოზონა
            </span>
            <span className={legendChipClass}>
              <LegendPin fill={companyOfficeColor} color="white">
                <IconBuilding className="relative size-3.5" />
              </LegendPin>
              ოფისი და მისი ზონა
            </span>
            <span className={legendChipClass}>
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-badge-crimson text-badge-crimson-foreground">
                <IconCalendarDue className="size-icon-xs" aria-hidden="true" />
              </span>
              ვადამდე 1 დღე
            </span>
            <span className={legendChipClass}>
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-badge-red-vivid text-badge-red-vivid-foreground">
                <IconExclamationMark
                  className="size-icon-xs"
                  aria-hidden="true"
                />
              </span>
              ვადაგადაცილებული
            </span>
            <span className={legendChipClass}>
              <Badge variant="red-vivid">ახალი</Badge>
              <span>ჯერ არ გაგიხსნიათ</span>
            </span>
            <span className={legendChipClass}>
              {/* Completed pins turn green and keep their job type icon, as on the map. */}
              <LegendPin
                fill={jobStatuses.completed.markerStyle.backgroundColor}
                color={jobStatuses.completed.markerStyle.color}
              >
                <CompletedKindIcon className="relative size-3.5" />
                <span
                  className="absolute -right-1 -bottom-0.5 flex size-3.5 items-center justify-center rounded-full border"
                  style={{
                    ...jobStatuses.completed.markerStyle,
                    borderColor: 'var(--background)',
                  }}
                >
                  <CompletedIcon className="size-2.5" />
                </span>
              </LegendPin>
              დასრულებული სამუშაო
            </span>
          </div>
        </div>
      </CardContent>
      {showGps ? (
        <CardFooter className="border-t border-border/60 bg-muted/15 p-3.5 md:p-4">
          <GpsMapLegendSections className="grid w-full gap-3 md:grid-cols-2" />
        </CardFooter>
      ) : null}
    </Card>
  )
}
