import './job-marker.css'
import type { ReactNode } from 'react'

/** Rounded map pin outline with a pointed tip, drawn in a 44 by 52 box. */
export const jobPinPath =
  'M22 1C8 1 1 8 1 22c0 10 4 16 12 20 4 2 7 6 9 9 2-3 5-7 9-9 8-4 12-10 12-20C43 8 36 1 22 1Z'

/**
 * Pin background shared by job markers and the search result marker. Place it
 * inside a relative `size-11` box wrapped by `.job-pin-trigger`, so the tip
 * extends below the box onto the marker's bottom anchor. The outline uses the
 * current text color; `children` render underneath the filled pin.
 */
export function JobPinShape({
  fill,
  children,
}: {
  fill: string
  children?: ReactNode
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 44 52"
      className="job-pin-shape absolute inset-x-0 top-0 size-full overflow-visible drop-shadow-md"
    >
      {children}
      <path
        d={jobPinPath}
        fill={fill}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  )
}
