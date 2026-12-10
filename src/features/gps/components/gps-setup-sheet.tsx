import { useRef } from 'react'
import {
  IconDeviceMobileMessage,
  IconListNumbers,
  IconTerminal2,
} from '@tabler/icons-react'
import {
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { GpsSetupExtraCommands } from './gps-setup-extra-commands'
import { GpsSetupSteps } from './gps-setup-steps'

const panelClass =
  'min-h-0 flex-1 overflow-y-auto px-5 py-5 outline-none sm:px-6'

/**
 * Side sheet with the TKSTAR TK905 4G setup guide. A sheet keeps the long,
 * step-by-step reference out of the page until it is needed, without hiding
 * the device list for good.
 */
export function GpsSetupSheet() {
  const popupRef = useRef<HTMLDivElement>(null)
  return (
    <SheetContent
      ref={popupRef}
      initialFocus={popupRef}
      className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
    >
      <SheetHeader className="shrink-0 border-b border-border/60 px-5 py-4 pr-14 sm:px-6">
        <SheetTitle className="flex items-center gap-2.5 text-card-title">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-muted/70 text-muted-foreground">
            <IconDeviceMobileMessage className="size-4" aria-hidden="true" />
          </span>
          TK905 4G დაყენება
        </SheetTitle>
        <SheetDescription>
          ბრძანებები SMS-ით გაუგზავნეთ ტრეკერში ჩადებული SIM ბარათის ნომერს.
        </SheetDescription>
      </SheetHeader>

      <Tabs defaultValue="setup" className="min-h-0 flex-1 gap-0">
        <div className="shrink-0 border-b border-border/60 px-5 py-3 sm:px-6">
          <TabsList aria-label="ინსტრუქციის განყოფილებები">
            <TabsTrigger value="setup" className="px-3">
              <IconListNumbers aria-hidden="true" />
              დაყენება
            </TabsTrigger>
            <TabsTrigger value="commands" className="px-3">
              <IconTerminal2 aria-hidden="true" />
              ბრძანებები
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="setup" className={panelClass}>
          <GpsSetupSteps />
        </TabsContent>
        <TabsContent value="commands" className={panelClass}>
          <GpsSetupExtraCommands />
        </TabsContent>
      </Tabs>
    </SheetContent>
  )
}
