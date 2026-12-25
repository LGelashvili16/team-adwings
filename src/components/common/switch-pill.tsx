import { Label } from '#/components/ui/label'
import { Switch } from '#/components/ui/switch'

/** A switch styled as a rounded filter pill, matching the toolbar's other controls. */
export function SwitchPill({
  id,
  label,
  checked,
  onCheckedChange,
}: {
  id: string
  label: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <div className="inline-flex h-control-md w-full items-center gap-2.5 rounded-full border border-input bg-white px-3.5 transition-colors hover:bg-muted/50 has-[:focus-visible]:border-ring has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 dark:bg-input/30 dark:shadow-control-raised dark:hover:bg-input/50 md:w-auto">
      <Switch
        id={id}
        size="sm"
        checked={checked}
        onCheckedChange={onCheckedChange}
      />
      <Label
        htmlFor={id}
        className="cursor-pointer text-xs font-normal whitespace-nowrap md:text-sm"
      >
        {label}
      </Label>
    </div>
  )
}
