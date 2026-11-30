import { useEffect, useState } from 'react'
import {
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconShare2,
} from '@tabler/icons-react'
import { usePwa } from '#/hooks/use-pwa'
import { APP_NAME } from '#/lib/app'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { Alert, AlertDescription } from '#/components/ui/alert'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { cn } from '#/lib/utils'

export const PWA_INSTALL_AUTO_COLLAPSE_MS = 18_000

export function PwaInstallButton() {
  const pwa = usePwa()
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [interacting, setInteracting] = useState(false)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const canInstall = !pwa.installed && (Boolean(pwa.requestInstall) || pwa.ios)

  useEffect(() => {
    if (!canInstall || collapsed || interacting || pending || open) {
      return
    }

    const timer = window.setTimeout(() => {
      setCollapsed(true)
    }, PWA_INSTALL_AUTO_COLLAPSE_MS)

    return () => window.clearTimeout(timer)
  }, [canInstall, collapsed, interacting, pending, open])

  async function install() {
    setFailed(false)
    if (!pwa.requestInstall) {
      setOpen(true)
      return
    }
    setPending(true)
    try {
      await pwa.requestInstall()
    } catch {
      setFailed(true)
      setOpen(true)
    } finally {
      setPending(false)
    }
  }

  if (pwa.installed) return null

  return (
    <>
      {/* A desktop install action is available only when the browser offers it. */}
      {canInstall ? (
        <div
          className={cn(
            'fixed bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex items-center gap-1.5',
            collapsed
              ? 'right-0'
              : 'right-[max(1rem,env(safe-area-inset-right))]',
          )}
          onPointerEnter={(event) => {
            if (event.pointerType === 'mouse') setInteracting(true)
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') setInteracting(false)
          }}
          onFocus={() => setInteracting(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              setInteracting(false)
            }
          }}
        >
          {!collapsed ? (
            <div className="pwa-install-border">
              <span aria-hidden="true" className="pwa-install-border-track" />
              <Button
                variant="outline-solid"
                depth="raised"
                className="relative z-10 h-10 min-w-10 border-transparent font-medium"
                onClick={() => void install()}
                disabled={pending}
                aria-busy={pending}
                aria-label="აპის დაყენება"
                title="აპის დაყენება"
              >
                {pending ? (
                  <Spinner aria-hidden="true" />
                ) : (
                  <IconDownload className="text-primary" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">აპის დაყენება</span>
              </Button>
            </div>
          ) : null}
          <Button
            type="button"
            variant="outline-solid"
            depth="raised"
            size="icon-sm"
            className={cn(
              'h-10 w-7 shadow-lg',
              collapsed && 'rounded-r-none border-r-0',
            )}
            onClick={() => setCollapsed((value) => !value)}
            aria-expanded={!collapsed}
            aria-label={
              collapsed ? 'აპის დაყენების ჩვენება' : 'აპის დაყენების დამალვა'
            }
            title={collapsed ? 'აპის დაყენების ჩვენება' : 'დამალვა'}
          >
            {collapsed ? (
              <IconChevronLeft className="size-4" aria-hidden="true" />
            ) : (
              <IconChevronRight className="size-4" aria-hidden="true" />
            )}
          </Button>
        </div>
      ) : null}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{APP_NAME} თქვენს მოწყობილობაზე</DialogTitle>
            <DialogDescription>
              დაამატეთ აპი მთავარ ეკრანზე და გახსენით ცალკე ფანჯარაში.
            </DialogDescription>
          </DialogHeader>
          {failed ? (
            <Alert variant="destructive">
              <AlertDescription>
                დაყენების ფანჯარა ვერ გაიხსნა. სცადეთ ბრაუზერის მენიუდან.
              </AlertDescription>
            </Alert>
          ) : null}
          {pwa.ios ? (
            <ol className="list-decimal space-y-3 pl-5 leading-7">
              <li>
                ბრაუზერის მენიუში აირჩიეთ გაზიარება{' '}
                <IconShare2 className="inline size-4" aria-hidden="true" />.
              </li>
              <li>აირჩიეთ მთავარ ეკრანზე დამატება.</li>
              <li>
                დაადასტურეთ დამატება. თუ ეს პუნქტი არ ჩანს, გახსენით გვერდი
                Safari-ში.
              </li>
            </ol>
          ) : (
            <p className="leading-7">
              ბრაუზერის მისამართის ზოლში ან მენიუში მოძებნეთ აპის დაყენება. თუ
              ეს ფუნქცია არ ჩანს, სცადეთ Chrome ან Edge.
            </p>
          )}
          <p className="text-sm leading-6 text-muted-foreground">
            შესვლასა და სამუშაო მოქმედებებს ინტერნეტთან კავშირი სჭირდება.
          </p>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              დახურვა
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
