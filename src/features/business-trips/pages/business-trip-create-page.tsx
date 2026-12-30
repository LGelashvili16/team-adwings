import { Link, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ListBackLink } from '#/components/common/list-back-link'
import { LoadErrorAlert } from '#/components/common/load-error-alert'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Skeleton } from '#/components/ui/skeleton'
import { businessTripDefaultsQuery } from '../business-trips.queries'
import {
  businessTripSearchSchema,
  dailyAllowanceInput,
} from '../business-trips.schemas'
import { BusinessTripForm } from '../components/business-trip-form'

/** `/manage/business-trips/new`: a new trip starting today with the rate rules' daily money. */
export function BusinessTripCreatePage({ actorId }: { actorId: string }) {
  const navigate = useNavigate()
  const defaults = useQuery(businessTripDefaultsQuery(actorId))
  return (
    <section className="flex min-w-0 flex-col gap-section-gap">
      <header className="flex flex-col gap-group-gap">
        <ListBackLink
          searchSchema={businessTripSearchSchema}
          renderLink={(search) => (
            <Link to="/manage/business-trips" search={search ?? {}} />
          )}
        >
          მივლინებები
        </ListBackLink>
        <h1 className="text-page-title">ახალი მივლინება</h1>
      </header>
      {defaults.isPending ? (
        <div
          role="status"
          aria-busy="true"
          className="flex flex-col gap-section-gap"
        >
          <span className="sr-only">ფორმა იტვირთება</span>
          {[0, 1, 2].map((block) => (
            <Skeleton
              key={block}
              aria-hidden="true"
              className="h-48 w-full rounded-2xl motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : defaults.isError ? (
        <LoadErrorAlert
          onRetry={() => void defaults.refetch()}
          retrying={defaults.isFetching}
        >
          ფორმა ვერ ჩაიტვირთა. გადაამოწმეთ წვდომა და სცადეთ ხელახლა.
        </LoadErrorAlert>
      ) : (
        <>
          {!defaults.data.officeSet ? (
            <Alert variant="warning">
              <AlertTitle>ოფისი მონიშნული არ არის</AlertTitle>
              <AlertDescription>
                მგზავრობა ოფისიდან ითვლება. ჯერ მონიშნეთ ოფისი{' '}
                <Link to="/jobs" className="underline underline-offset-2">
                  სამუშაოების რუკაზე
                </Link>
                .
              </AlertDescription>
            </Alert>
          ) : null}
          <BusinessTripForm
            actorId={actorId}
            initial={{
              title: '',
              startDate: defaults.data.today,
              endDate: defaults.data.today,
              dailyAllowance: dailyAllowanceInput(
                defaults.data.dailyAllowanceMinor,
              ),
              origin: { kind: 'office' },
              stops: [],
              members: [],
            }}
            initialNames={{}}
            office={defaults.data.office}
            canPreviewPay={defaults.data.canPreviewPay}
            onSaved={(tripId) =>
              void navigate({
                to: '/manage/business-trips/$tripId',
                params: { tripId },
                // The new trip's back link still returns to the list this form was opened from.
                state: true,
              })
            }
          />
        </>
      )}
    </section>
  )
}
