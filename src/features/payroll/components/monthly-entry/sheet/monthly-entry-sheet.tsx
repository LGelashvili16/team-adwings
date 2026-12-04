import { useRef, useState } from 'react'
import type { RefObject } from 'react'
import { useQuery } from '@tanstack/react-query'
import { IconAlertCircle } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { SheetContent } from '#/components/ui/sheet'
import { Skeleton } from '#/components/ui/skeleton'
import { Tabs } from '#/components/ui/tabs'
import { DraftSheet } from '#/components/common/draft-sheet'
import { monthlyEmployeeQuery } from '#/features/payroll/monthly.queries'
import type { PayStageWindow } from '#/features/payroll/monthly.types'
import { MonthlyPaymentDialog } from '#/features/payroll/components/monthly-payment-dialog'
import { MonthlyRemoveDialog } from '#/features/payroll/components/monthly-remove-dialog'
import { EntryTabList, isEntryTab } from './entry-tab-list'
import type { EntryTab } from './entry-tab-list'
import { MonthlyEntryContent } from './monthly-entry-content'
import { editableSource } from './monthly-entry-sheet.rules'
import { MonthlyEntrySheetFooter } from './monthly-entry-sheet-footer'
import { MonthlyEntrySheetHeader } from './monthly-entry-sheet-header'

type PaymentDialogState = {
  /** Remounts the dialog for each opening so it starts from fresh amounts. */
  key: number
  open: boolean
  windows: [PayStageWindow, ...PayStageWindow[]]
  firstPaymentEnabled: boolean
}

/** One employee's monthly payroll record: salary, adjustments and history. */
export function MonthlyEntrySheet({
  actorId,
  month,
  userId,
  employeeName,
  finalFocus,
  canEdit,
  open,
  onClose,
}: {
  actorId: string
  month: string
  userId: string
  employeeName: string
  canEdit: boolean
  open: boolean
  onClose: () => void
  finalFocus?: RefObject<HTMLButtonElement | null>
}) {
  const [page, setPage] = useState(1)
  const [tab, setTab] = useState<EntryTab>('salary')
  const [pending, setPending] = useState(false)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [removeTarget, setRemoveTarget] = useState<{
    userId: string
    version: number
  } | null>(null)
  const [paymentDialog, setPaymentDialog] = useState<PaymentDialogState | null>(
    null,
  )
  const body = useRef<HTMLDivElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  const paymentButton = useRef<HTMLButtonElement>(null)
  const salaryTab = useRef<HTMLButtonElement>(null)

  const query = useQuery({
    ...monthlyEmployeeQuery(actorId, month, userId, page),
    enabled: open,
  })
  const view = query.data?.ok ? query.data.value : null
  const editable =
    view !== null && editableSource({ view, canEdit, actorId, userId }) !== null

  const changeTab = (value: EntryTab) => {
    if (value === tab) return
    setTab(value)
    if (body.current) body.current.scrollTop = 0
  }

  return (
    <DraftSheet
      open={open}
      onOpenChange={(next) => {
        // A save or an open payment dialog keeps the sheet open.
        if (!next && !pending && !paymentDialog?.open) onClose()
      }}
    >
      <SheetContent
        ref={popupRef}
        initialFocus={popupRef}
        finalFocus={finalFocus}
        showCloseButton={false}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
      >
        <MonthlyEntrySheetHeader
          employeeName={employeeName}
          month={month}
          closeDisabled={pending}
          onClose={onClose}
        />
        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (isEntryTab(value)) changeTab(value)
          }}
          className="min-h-0 flex-1 gap-0"
        >
          <EntryTabList salaryTabRef={salaryTab} />
          <div
            ref={body}
            className="app-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6"
          >
            {query.isPending ? (
              <div
                role="status"
                aria-busy="true"
                aria-label="თვის ჩანაწერი იტვირთება"
              >
                <Skeleton className="h-96" aria-hidden="true" />
              </div>
            ) : !view ? (
              <Alert variant="destructive">
                <IconAlertCircle aria-hidden="true" />
                <AlertDescription>
                  {query.data && !query.data.ok
                    ? query.data.message
                    : 'ჩანაწერი ვერ ჩაიტვირთა. ხელახლა გახსენით ფანჯარა.'}
                </AlertDescription>
              </Alert>
            ) : (
              <MonthlyEntryContent
                actorId={actorId}
                month={month}
                userId={userId}
                employeeName={employeeName}
                canEdit={canEdit}
                view={view}
                pending={pending}
                paymentButtonRef={paymentButton}
                history={{
                  page,
                  onPageChange: setPage,
                  busy: query.isPlaceholderData,
                }}
                onPendingChange={setPending}
                onSaved={onClose}
                onInvalidSection={changeTab}
                onPay={(windows) =>
                  setPaymentDialog((previous) => ({
                    key: (previous?.key ?? 0) + 1,
                    open: true,
                    windows,
                    firstPaymentEnabled: view.firstPaymentEnabled,
                  }))
                }
                onRemove={(target) => {
                  setRemoveTarget(target)
                  setRemoveOpen(true)
                }}
              />
            )}
          </div>
        </Tabs>
        {editable ? (
          <MonthlyEntrySheetFooter pending={pending} onCancel={onClose} />
        ) : null}
      </SheetContent>
      {removeTarget ? (
        <MonthlyRemoveDialog
          key={removeTarget.version}
          actorId={actorId}
          month={month}
          open={removeOpen}
          onClose={() => setRemoveOpen(false)}
          employee={removeTarget}
          onRemoved={onClose}
        />
      ) : null}
      {paymentDialog ? (
        <MonthlyPaymentDialog
          key={paymentDialog.key}
          actorId={actorId}
          month={month}
          employee={{ userId, name: employeeName }}
          windows={paymentDialog.windows}
          firstPaymentEnabled={paymentDialog.firstPaymentEnabled}
          returnFocus={(issued) =>
            issued
              ? salaryTab.current
              : (paymentButton.current ?? salaryTab.current)
          }
          open={paymentDialog.open}
          onClose={() => setPaymentDialog({ ...paymentDialog, open: false })}
        />
      ) : null}
    </DraftSheet>
  )
}
