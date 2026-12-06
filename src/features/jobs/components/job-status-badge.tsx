import { Badge } from '#/components/ui/badge'
import { jobStatuses } from '../jobs.presentation'
import type { JobStatus } from '../jobs.types'

export function JobStatusBadge({
  status,
  className,
}: {
  status: JobStatus
  className?: string
}) {
  const { label, variant, icon: Icon } = jobStatuses[status]
  return (
    <Badge variant={variant} className={className}>
      <Icon aria-hidden="true" />
      {label}
    </Badge>
  )
}
