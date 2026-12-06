import type { Ref } from 'react'
import { TabsContent } from '#/components/ui/tabs'
import type {
  MonthlyDetail,
  PayStageWindow,
} from '#/features/payroll/monthly.types'
import { MonthlyEntryHistory } from '#/features/payroll/components/monthly-entry-history'
import { MonthlyEntryForm } from '../form/monthly-entry-form'
import type { MonthlyEntrySection } from '../form/monthly-entry-form.rules'
import {
  canRemoveEntry,
  editableSource,
  hasLegacySalary,
  mixedCalculatedBaseMinor,
  unpaidSalaryWindows,
} from './monthly-entry-sheet.rules'
import { AdjustmentsSummary } from './read-only/adjustments-summary'
import { RevisionSummary } from './read-only/revision-summary'
import { SourceMessageAlert } from './read-only/source-message-alert'
import { RemoveEntryButton } from './remove-entry-button'
import { SalaryActions } from './salary-actions'
import { SalaryFooter } from './salary-footer'

/**
 * Tab panels of a loaded monthly record: the editable form when the actor may
 * change it, otherwise read-only summaries. History is always available.
 */
export function MonthlyEntryContent({
  actorId,
  month,
  userId,
  employeeName,
  canEdit,
  view,
  pending,
  paymentButtonRef,
  history,
  onPendingChange,
  onSaved,
  onInvalidSection,
  onPay,
  onRemove,
}: {
  actorId: string
  month: string
  userId: string
  employeeName: string
  canEdit: boolean
  view: MonthlyDetail
  pending: boolean
  paymentButtonRef: Ref<HTMLButtonElement>
  history: { page: number; onPageChange: (page: number) => void; busy: boolean }
  onPendingChange: (pending: boolean) => void
  onSaved: () => void
  onInvalidSection: (section: MonthlyEntrySection) => void
  onPay: (windows: [PayStageWindow, ...PayStageWindow[]]) => void
  onRemove: (target: { userId: string; version: number }) => void
}) {
  const access = { view, canEdit, actorId, userId }
  const source = editableSource(access)
  const legacySalary = hasLegacySalary(view)
  const unpaidWindows = unpaidSalaryWindows(view)
  const firstUnpaidWindow = unpaidWindows.at(0)
  const revision = view.current
  const removeAction =
    revision && canRemoveEntry(access) ? (
      <RemoveEntryButton
        disabled={pending}
        onClick={() => onRemove({ userId, version: revision.version })}
      />
    ) : null
  const salaryFooter = (
    <SalaryFooter view={view} month={month} employeeName={employeeName} />
  )

  return (
    <>
      {source ? (
        <MonthlyEntryForm
          actorId={actorId}
          month={month}
          userId={userId}
          source={source}
          current={view.current}
          baseNeedsReview={view.baseNeedsReview}
          suggestedBaseMinor={mixedCalculatedBaseMinor(view.attendanceSummary)}
          firstPaymentEnabled={view.firstPaymentEnabled}
          firstAlreadyPaid={view.payments.some(
            (payment) => payment.stage !== 'adjustments',
          )}
          defaultFineStage={view.defaultFineStage}
          paymentWindows={view.paymentWindows}
          payments={view.payments}
          onSaved={onSaved}
          showSubmit={false}
          onPending={onPendingChange}
          tabs={{
            onInvalid: onInvalidSection,
            salaryAction:
              firstUnpaidWindow || removeAction
                ? (hasUnsavedChanges) => (
                    <SalaryActions
                      canPay={!!firstUnpaidWindow}
                      paymentButtonRef={paymentButtonRef}
                      hasUnsavedChanges={hasUnsavedChanges}
                      pending={pending}
                      onPay={() => {
                        if (firstUnpaidWindow) {
                          onPay([firstUnpaidWindow, ...unpaidWindows.slice(1)])
                        }
                      }}
                      removeAction={removeAction}
                    />
                  )
                : undefined,
            salaryFooter,
          }}
        />
      ) : (
        <>
          <TabsContent value="salary" className="flex flex-col gap-4">
            {view.sourceMessage || legacySalary ? (
              <SourceMessageAlert
                view={view}
                userId={userId}
                legacySalary={legacySalary}
              />
            ) : null}
            <RevisionSummary revision={revision} closed={view.closed} />
            {salaryFooter}
            {removeAction}
          </TabsContent>
          <TabsContent value="adjustments">
            <AdjustmentsSummary adjustments={revision?.adjustments ?? []} />
          </TabsContent>
        </>
      )}
      <TabsContent value="history">
        <MonthlyEntryHistory
          view={view}
          page={history.page}
          onPageChange={history.onPageChange}
          busy={history.busy}
          disabled={pending || history.busy}
        />
      </TabsContent>
    </>
  )
}
