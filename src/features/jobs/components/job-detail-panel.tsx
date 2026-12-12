import { useQuery } from '@tanstack/react-query'
import { IconArrowLeft } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import { Skeleton } from '#/components/ui/skeleton'
import { jobQueryOptions } from '../jobs.queries'
import { JobDetails } from './job-details'
import { useMarkJobRead } from '../hooks/use-mark-job-read'
import type { JobDetail } from '../jobs.types'
import type { Actor } from '#/lib/authorization/actor'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

function ReadJobDetails({
  actor,
  job,
  inSheet,
}: {
  actor: Actor
  job: JobDetail
  inSheet: boolean
}) {
  useMarkJobRead(actor.id, job.id)
  return <JobDetails actor={actor} job={job} inSheet={inSheet} />
}

export function JobDetailSkeleton() {
  return (
    <div className="space-y-4 p-5" role="status" aria-busy="true">
      <span className="sr-only">სამუშაო იტვირთება</span>
      <div aria-hidden="true" className="space-y-4">
        <Skeleton className="h-6 w-3/4" />
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    </div>
  )
}
export function JobDetailPanel({
  actor,
  id,
  onClose,
  inSheet = false,
}: {
  actor: Actor
  id: string
  onClose: () => void
  inSheet?: boolean
}) {
  const query = useQuery(jobQueryOptions(actor.id, id))
  return (
    <section
      aria-label="სამუშაოს დეტალები"
      className="flex h-full min-w-0 flex-col"
    >
      {!inSheet ? (
        <div className="border-b p-3 md:p-4">
          <Button variant="outline" depth="raised" size="md" onClick={onClose}>
            <IconArrowLeft aria-hidden="true" />
            სამუშაოების სია
          </Button>
        </div>
      ) : null}
      {query.isPending ? (
        <JobDetailSkeleton />
      ) : query.isError ? (
        <LoadErrorAlert
          className="p-3.5 md:p-4"
          title="სამუშაო ვერ ჩაიტვირთა"
          retrying={query.isFetching}
          onRetry={async () => {
            const result = await query.refetch()
            if (result.isError)
              toast.error('სამუშაო ვერ ჩაიტვირთა. სცადეთ ხელახლა.')
            else toast.success('სამუშაო განახლებულია.')
          }}
        >
          სამუშაო შეიძლება აღარ იყოს ხელმისაწვდომი. გადაამოწმეთ წვდომა და სცადეთ
          ხელახლა.
        </LoadErrorAlert>
      ) : (
        <ReadJobDetails
          key={query.data.id}
          job={query.data}
          actor={actor}
          inSheet={inSheet}
        />
      )}
    </section>
  )
}
