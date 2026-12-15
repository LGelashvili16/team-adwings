import { IconBuilding } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { companyOfficeColor } from '../jobs.geofence'
import { JobPinShape } from './job-pin-shape'
import type { CompanyOffice } from '../jobs.types'

const officeLabel = 'ოფისი'

/**
 * The company office pin, in the office color and job pin shape. Administrators and owners can open it to move
 * the office or change its zone; everyone else sees a labelled, non-interactive pin.
 */
export function OfficeMarker({
  office,
  onEdit,
}: {
  office: CompanyOffice
  onEdit?: () => void
}) {
  const label = `${officeLabel}, ზონის დიამეტრი ${office.diameter} მ`
  const pin = (
    <span className="relative flex size-11 items-center justify-center text-white">
      <JobPinShape fill={companyOfficeColor} />
      <IconBuilding className="relative size-5" aria-hidden="true" />
    </span>
  )
  if (!onEdit)
    return (
      <span
        role="img"
        aria-label={label}
        title={label}
        className="job-pin-trigger block"
      >
        {pin}
      </span>
    )
  return (
    <span className="job-pin-trigger block">
      <Button
        variant="ghost"
        className="relative size-11 rounded-2xl border-0 p-0 hover:bg-transparent focus-visible:ring-2"
        aria-label={`${label}. ოფისის მდებარეობის შეცვლა`}
        title={`${label}. დააჭირეთ შესაცვლელად`}
        onClick={(event) => {
          event.stopPropagation()
          onEdit()
        }}
      >
        {pin}
      </Button>
    </span>
  )
}
