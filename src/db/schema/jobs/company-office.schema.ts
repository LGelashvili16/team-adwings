import { sql } from 'drizzle-orm'
import {
  check,
  doublePrecision,
  integer,
  pgTable,
  smallint,
  text,
} from 'drizzle-orm/pg-core'
import { user } from '../auth/auth.schema'
import { createdAt } from '../_shared/columns'

/**
 * The company office location shown on the jobs map, with its circular GPS zone. Each save
 * appends a revision, like the job geofence setting, so the latest version is the current office
 * and earlier rows keep who moved it and when. There is no row until an administrator or owner first sets it;
 * without one the map shows no office and GPS records no office exits or entries.
 */
export const companyOffice = pgTable(
  'company_office',
  {
    /** Increasing revision used to find the current office. The first saved location is version 1. */
    version: integer('version').primaryKey(),
    /** WGS84 latitude of the office in degrees; the form only accepts a point in Georgia. */
    latitude: doublePrecision('latitude').notNull(),
    /** WGS84 longitude of the office in degrees. */
    longitude: doublePrecision('longitude').notNull(),
    /** Diameter of the office zone in whole meters (1 to 32767). A tracker inside the circle is at the office. */
    diameter: smallint('diameter').notNull(),
    /** Account that saved this revision. Protected from deletion to preserve attribution. */
    actorId: text('actor_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    /** Database-generated UTC instant when the revision was saved. */
    createdAt: createdAt(),
  },
  (table) => [
    check(
      'company_office_valid',
      sql`${table.version} > 0 and ${table.diameter} > 0 and ${table.latitude} between -85 and 85 and ${table.longitude} between -180 and 180`,
    ),
  ],
)
