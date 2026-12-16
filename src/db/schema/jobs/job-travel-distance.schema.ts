import { sql } from 'drizzle-orm'
import { check, index, integer, pgTable, text, uuid } from 'drizzle-orm/pg-core'
import { user } from '../auth/auth.schema'
import { createdAt, uuidv7PrimaryKey } from '../_shared/columns'
import { job } from './job.schema'

/**
 * HR's road distance between the office and a job, used to plan paid GPS travel when the
 * straight line times the road factor is wrong, for example on mountain roads. Each save appends a
 * revision that applies from its earning month, so a month already paid keeps the distance it was
 * priced with. For a month, the latest revision starting on or before it wins; a revision with no
 * distance returns the job to the computed distance.
 */
export const jobTravelDistance = pgTable(
  'job_travel_distance',
  {
    /** PostgreSQL 18 UUIDv7 identity; also orders revisions saved in the same month. */
    id: uuidv7PrimaryKey(),
    /** Job whose distance from the office is set. Protected from deletion as pay evidence. */
    jobId: uuid('job_id')
      .notNull()
      .references(() => job.id, { onDelete: 'restrict' }),
    /** One-way road distance between the office and the job in whole meters; null removes the override. */
    distanceMeters: integer('distance_meters'),
    /** First earning month (`YYYY-MM`, company-local) the revision applies to. */
    effectiveMonth: text('effective_month').notNull(),
    /** GPS payroll reviewer who saved the revision. Protected from deletion to keep attribution. */
    actorId: text('actor_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    /** Georgian audit reason; the service stores a default note when the reviewer leaves it empty. */
    reason: text('reason').notNull(),
    /** Database-generated UTC instant the revision was saved. */
    createdAt: createdAt(),
  },
  (table) => [
    // Payroll reads the latest revision of each job for a month.
    index('job_travel_distance_job_month').on(
      table.jobId,
      table.effectiveMonth.desc(),
      table.id.desc(),
    ),
    check(
      'job_travel_distance_valid',
      sql`(${table.distanceMeters} is null or ${table.distanceMeters} between 100 and 1000000)
        and ${table.effectiveMonth} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
        and length(trim(${table.reason})) between 5 and 500`,
    ),
  ],
)
