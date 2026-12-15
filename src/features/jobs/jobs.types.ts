import type { z } from 'zod'
import type {
  jobKindSchema,
  jobGeofenceSettingsSchema,
  jobSearchSchema,
  jobStatusSchema,
} from './jobs.schemas'

export type JobStatus = z.infer<typeof jobStatusSchema>
export type JobKind = z.infer<typeof jobKindSchema>
export type JobGeofenceDiameter = z.infer<
  typeof jobGeofenceSettingsSchema
>['diameter']
export type JobMapPosition = {
  longitude: number
  latitude: number
  kind?: JobKind
  address?: string
}
export type JobSearch = z.infer<typeof jobSearchSchema>
/** The current company office revision: its point, zone diameter in meters and save time. */
export type CompanyOffice = {
  version: number
  latitude: number
  longitude: number
  diameter: number
  updatedAt: string
}
export type JobSummary = {
  id: string
  title: string
  address: string
  kind: JobKind
  deadline: string | null
  isOverdue?: boolean
  status: JobStatus
  longitude: number | null
  latitude: number | null
  assigneeId: string | null
  assigneeName: string | null
  version: number
  createdAt: string
  updatedAt: string
  isUnread?: boolean
  assignedEmployeeCount?: number
  /** Attached GPS device name, null when none; only filled in job list results. */
  gpsDeviceName?: string | null
}
export type JobMarker = Pick<JobSummary, 'id' | 'title' | 'kind' | 'status'> & {
  deadline?: string | null
  createdAt?: string
  isUnread?: boolean
  longitude: number
  latitude: number
}
export type JobDetail = JobSummary & {
  geofenceDiameter?: JobGeofenceDiameter
  assignments: JobAssignments
  createdBy: string
  streetNameKa: string | null
  streetNameEn: string | null
  locationLabelKa: string | null
  locationLabelEn: string | null
  locationResolvedAt: string | null
  notes: string
  creatorName: string
  history: Array<{
    id: string
    action: string
    status: JobStatus
    note: string
    actorName: string
    createdAt: string
  }>
  hasMoreHistory: boolean
}
export type JobAssignmentPerson = {
  id: string
  name: string
  jobTitle: string | null
}
/** Picker metadata is returned only for authorized assignment candidates. */
export type JobAssignmentCandidate = JobAssignmentPerson & {
  memberCount?: number
  reportedId?: string
  phone?: string | null
}
export type JobAssignments = {
  employees: Array<JobAssignmentPerson>
  team: { id: string; name: string } | null
  gpsDevice: { id: string; name: string } | null
}
export type JobsWorkspace = {
  geofenceDiameter: JobGeofenceDiameter
  items: Array<JobSummary>
  markers: Array<JobMarker>
  total: number
  mapTruncated: boolean
  unmappedTotal: number
}
