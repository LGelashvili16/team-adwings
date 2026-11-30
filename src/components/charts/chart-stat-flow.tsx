// Bklit UI chart-stat-flow, https://ui.bklit.com/r/chart-stat-flow.json. Adapted for local aliases, Georgian numbers, existing tokens, and deterministic hydration.
'use client'

import NumberFlow from '@number-flow/react'
import { useMemo, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { cn } from '#/lib/utils'

/** Subset of `Intl.NumberFormatOptions` supported by NumberFlow */
export interface ChartStatFlowFormat {
  notation?: 'standard' | 'compact'
  compactDisplay?: 'short' | 'long'
  minimumFractionDigits?: number
  maximumFractionDigits?: number
  minimumIntegerDigits?: number
  minimumSignificantDigits?: number
  maximumSignificantDigits?: number
  style?: 'decimal' | 'percent' | 'currency'
  currency?: string
  currencyDisplay?: 'symbol' | 'narrowSymbol' | 'code' | 'name'
  unit?: string
  unitDisplay?: 'short' | 'long' | 'narrow'
}

export const defaultChartStatFlowFormat: ChartStatFlowFormat = {
  notation: 'standard',
  maximumFractionDigits: 0,
}

function formatStatValue(
  value: number,
  formatOptions: ChartStatFlowFormat,
  prefix?: string,
  suffix?: string,
): string {
  const formatted = new Intl.NumberFormat('ka-GE', formatOptions).format(value)
  return `${prefix ?? ''}${formatted}${suffix ?? ''}`
}

function isNumberFlowDefined(): boolean {
  return (
    typeof customElements !== 'undefined' &&
    customElements.get('number-flow-react') !== undefined
  )
}

function subscribeNumberFlowDefined(onStoreChange: () => void): () => void {
  if (typeof customElements === 'undefined' || isNumberFlowDefined()) {
    return () => {}
  }
  let cancelled = false
  void customElements.whenDefined('number-flow-react').then(() => {
    if (!cancelled) {
      onStoreChange()
    }
  })
  return () => {
    cancelled = true
  }
}

function getServerNumberFlowSnapshot(): boolean {
  return false
}

function useNumberFlowElementReady(): boolean {
  return useSyncExternalStore(
    subscribeNumberFlowDefined,
    isNumberFlowDefined,
    getServerNumberFlowSnapshot,
  )
}

export interface ChartStatFlowProps {
  value: number
  label: string
  formatOptions?: ChartStatFlowFormat
  prefix?: string
  suffix?: string
  valueClassName?: string
  labelClassName?: string
  icon?: ReactNode
}

/**
 * Shared value + label stack using NumberFlow (same layout as pie / ring centers).
 * Parent should provide flex alignment and sizing when needed.
 */
export function ChartStatFlow({
  value,
  label,
  formatOptions = defaultChartStatFlowFormat,
  prefix,
  suffix,
  valueClassName = 'text-2xl font-bold',
  labelClassName = 'text-xs',
  icon,
}: ChartStatFlowProps) {
  const numberFlowReady = useNumberFlowElementReady()
  const staticValue = useMemo(
    () => formatStatValue(value, formatOptions, prefix, suffix),
    [value, formatOptions, prefix, suffix],
  )

  return (
    <>
      {icon ? (
        <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-muted/50">
          {icon}
        </div>
      ) : null}
      <span className={cn('text-foreground tabular-nums', valueClassName)}>
        {numberFlowReady ? (
          <NumberFlow
            locales="ka-GE"
            format={formatOptions}
            isolate
            prefix={prefix}
            suffix={suffix}
            value={value}
          />
        ) : (
          <span className="inline-block py-[0.25em] leading-none">
            {staticValue}
          </span>
        )}
      </span>
      <span className={cn('mt-0.5 text-muted-foreground', labelClassName)}>
        {label}
      </span>
    </>
  )
}

ChartStatFlow.displayName = 'ChartStatFlow'
