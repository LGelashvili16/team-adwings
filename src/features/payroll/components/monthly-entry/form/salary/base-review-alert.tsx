import { IconAlertTriangle } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'

/** Asks the accountant to confirm the month's base salary before saving. */
export function BaseReviewAlert({
  baseNeedsReview,
}: {
  /** True when the agreement or employment dates changed after the last save. */
  baseNeedsReview: boolean
}) {
  return (
    <Alert variant="warning" role="status">
      <IconAlertTriangle aria-hidden="true" />
      <AlertDescription>
        {baseNeedsReview
          ? 'ხელფასის შეთანხმება ან დასაქმების თარიღები შეიცვალა. გადაამოწმეთ და შეინახეთ თვის ხელფასი.'
          : 'მიუთითეთ ამ თვის გასაცემი ხელფასი ველში „ხელფასი(თვე) ლარში“ და შეინახეთ ჩანაწერი. ეს საჭიროა, თუ თანამშრომელი თვის მხოლოდ ნაწილში იყო დასაქმებული, ხელფასი თვის დაწყების შემდეგ ამოქმედდა ან ტარიფი თვის განმავლობაში შეიცვალა.'}
      </AlertDescription>
    </Alert>
  )
}
