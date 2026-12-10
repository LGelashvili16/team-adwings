import { Slider as SliderPrimitive } from '@base-ui/react/slider'
import { cn } from '#/lib/utils'

/** Single-value shadcn slider on Base UI. The thumb carries the accessible name and value text. */
function Slider({
  className,
  thumbLabel,
  getAriaValueText,
  ...props
}: SliderPrimitive.Root.Props<number> & {
  thumbLabel: string
  getAriaValueText?: (value: number) => string
}) {
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      thumbAlignment="edge"
      className={cn('w-full', className)}
      {...props}
    >
      <SliderPrimitive.Control className="relative flex h-6 w-full touch-none items-center select-none data-disabled:opacity-50">
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-muted select-none"
        >
          <SliderPrimitive.Indicator
            data-slot="slider-range"
            className="h-full bg-primary select-none"
          />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          data-slot="slider-thumb"
          aria-label={thumbLabel}
          getAriaValueText={
            getAriaValueText
              ? (_formatted, value) => getAriaValueText(value)
              : undefined
          }
          className="relative block size-4 shrink-0 rounded-full border border-primary bg-background shadow-sm ring-ring/40 transition-[box-shadow] duration-(--duration-normal) select-none after:absolute after:-inset-3 hover:ring-4 focus-visible:ring-4 focus-visible:outline-hidden active:ring-4 data-disabled:pointer-events-none"
        />
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

export { Slider }
