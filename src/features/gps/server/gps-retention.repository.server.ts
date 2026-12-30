import '@tanstack/react-start/server-only'
import { sql } from 'drizzle-orm'
import { db } from '#/db'
import { gpsDevice } from '#/db/schema'

/** Every tracker, including disabled and deleted ones: they still hold old points. */
export function listGpsDeviceIds() {
  return db.select({ id: gpsDevice.id }).from(gpsDevice)
}

/**
 * Permanently deletes up to `limit` of one tracker's raw points recorded before the cutoff, in one
 * short transaction, and returns how many rows were removed. Working per tracker uses the existing
 * (device_id, fix_at) history index instead of scanning the whole table.
 *
 * Points that are still referenced are kept, whatever their age:
 * - entry and exit fixes of job visits and office crossings, which they reference as permanent
 *   evidence;
 * - the fixes the job and office presence state machines last evaluated, which they resume from;
 * - the tracker's latest valid fix and latest battery reading, so the map, the device list and the
 *   low battery widget still show the last known status of a tracker that has been off for months.
 *   A deleted tracker is no longer shown anywhere, so its last points expire like the rest.
 *
 * SKIP LOCKED lets both deployment slots run the daily task at once without waiting on each other.
 */
export function deleteGpsPositionBatch(
  deviceId: string,
  cutoff: Date,
  limit: number,
) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local statement_timeout = '30s'`)
    await tx.execute(sql`set local lock_timeout = '5s'`)
    const result = await tx.execute(sql`
      with registered as (
        select id from gps_device
        where id = ${deviceId} and removed_at is null
      ), latest_valid as (
        select id from gps_position
        where device_id = (select id from registered) and valid
        order by fix_at desc, received_at desc, id desc
        limit 1
      ), latest_battery as (
        select id from gps_position
        where device_id = (select id from registered)
          and battery_percent is not null
        order by fix_at desc, received_at desc, id desc
        limit 1
      ), doomed as (
        select p.id from gps_position p
        where p.device_id = ${deviceId}
          and p.fix_at < ${cutoff.toISOString()}::timestamptz
          and not exists (select 1 from latest_valid l where l.id = p.id)
          and not exists (select 1 from latest_battery b where b.id = p.id)
          and not exists (select 1 from gps_job_visit v where v.entry_fix_id = p.id)
          and not exists (select 1 from gps_job_visit v where v.exit_fix_id = p.id)
          and not exists (
            select 1 from gps_job_presence s
            where s.candidate_fix_id = p.id or s.last_fix_id = p.id
          )
          and not exists (select 1 from gps_office_crossing c where c.fix_id = p.id)
          and not exists (
            select 1 from gps_office_presence o
            where o.candidate_fix_id = p.id or o.last_fix_id = p.id
          )
        limit ${limit}
        for update of p skip locked
      )
      delete from gps_position target using doomed
      where target.id = doomed.id
    `)
    return result.rowCount ?? 0
  })
}
