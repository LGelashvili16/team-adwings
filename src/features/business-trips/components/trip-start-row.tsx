import { IconBuilding, IconDots, IconFlag } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import type { TripOriginInput } from '../business-trips.schemas'

/**
 * Where the drives start and end (decision 20), as one row above the stops, like the start of a
 * route in a maps app. It is usually changed on the map (right click, or a two second press); the
 * menu here does the same from the keyboard: pick another place on the map, or go back to the
 * office.
 */
export function TripStartRow({
  value,
  picking,
  officeSet,
  disabled,
  onOffice,
  onPickCustom,
}: {
  value: TripOriginInput
  /** The other place is being picked on the map. */
  picking: boolean
  officeSet: boolean
  disabled: boolean
  onOffice: () => void
  onPickCustom: () => void
}) {
  const custom = value.kind === 'custom'
  const Icon = custom || picking ? IconFlag : IconBuilding
  return (
    <div className="flex items-center gap-3 rounded-xl border border-dashed bg-muted/20 py-2 pr-2 pl-3">
      <span
        aria-hidden="true"
        className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
      >
        <Icon className="size-icon-sm" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-caption">გასვლის ადგილი</p>
        <p className="text-label break-words">
          {picking
            ? 'ინიშნება რუკაზე'
            : custom
              ? value.label
              : officeSet
                ? 'ოფისი'
                : 'ოფისი ჯერ მონიშნული არ არის'}
        </p>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              disabled={disabled}
              aria-label="გასვლის ადგილის შეცვლა"
              title="გასვლის ადგილის შეცვლა"
            />
          }
        >
          <IconDots aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-56">
          <DropdownMenuItem onClick={onPickCustom}>
            <IconFlag aria-hidden="true" />
            სხვა ადგილის მონიშვნა რუკაზე
          </DropdownMenuItem>
          {officeSet && (custom || picking) ? (
            <DropdownMenuItem onClick={onOffice}>
              <IconBuilding aria-hidden="true" />
              ოფისიდან გასვლა
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
