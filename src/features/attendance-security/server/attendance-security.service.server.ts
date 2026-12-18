import '@tanstack/react-start/server-only'
import { and, count, eq, gt, lt, sql } from 'drizzle-orm'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server'
import { db } from '#/db'
import {
  attendanceChallenge,
  attendanceDevice,
  attendanceEmployeeNetwork,
  attendancePunch,
  attendanceSecurityAudit,
  attendanceSecurityPolicy,
  user,
} from '#/db/schema'
import {
  getCompanyWorkday,
  remoteClockWorkDate,
} from '#/features/scheduling/server/scheduling.service.server'
import { APP_NAME } from '#/lib/app'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import {
  currentAuthorization,
  hasPermission,
} from '#/lib/authorization/permissions'
import {
  deliverNotifications,
  settleNotifications,
} from '#/features/notifications/server/notifications.service.server'
import { preferDedicatedRecipients } from '#/features/notifications/notification-recipients'
import { signalRealtime } from '#/lib/realtime/postgres-events.server'
import {
  clockIntentSchema,
  clockProofSchema,
  deviceDecisionSchema,
  employeeNetworkSchema,
  registerDeviceSchema,
  registrationProofSchema,
  securityListSchema,
  securityPolicySchema,
} from '../attendance-security.schemas'
import {
  auditSecurity,
  currentActor,
  hasPendingDeviceRequests,
  listDevices,
  policyForUpdate,
} from './attendance-security.repository.server'
import {
  AttendanceSecurityError,
  digest,
  relyingParty,
} from './attendance-security-context.server'
import { normalizeIp } from './network.server'
import {
  DEFAULT_ATTENDANCE_DEVICE_NAME,
  formatDeviceNameFromUserAgent,
  resolveAttendanceDeviceName,
} from '../device-label'
import type { ClockSecurityContext } from './attendance-security-context.server'
import type { Actor } from '#/lib/authorization/actor'
import type { AttendanceTransaction } from '#/features/attendance/server/attendance.repository.server'
import type { RealtimeSignal } from '#/lib/realtime/realtime.schemas'

const DEVICE_REAPPLY_COOLDOWN_MS = 10_000

export const defaultSecurityPolicy = {
  id: 1,
  browserApprovalRequired: true,
  ipRestrictionEnabled: false,
  passkeyRequired: false,
  allowedIps: [] as string[],
  blockedIps: [] as string[],
  revision: 0,
}
export async function readPolicy(tx: AttendanceTransaction) {
  return (
    (
      await tx
        .select()
        .from(attendanceSecurityPolicy)
        .where(eq(attendanceSecurityPolicy.id, 1))
        .for('share')
    ).at(0) ?? defaultSecurityPolicy
  )
}
function fail(message: string): never {
  throw new AttendanceSecurityError(message)
}
function requireContext(
  actor: Actor,
  context?: ClockSecurityContext,
): asserts context is ClockSecurityContext {
  if (!context || context.userId !== actor.id || !context.sessionHash)
    throw new AuthorizationError()
}
type ClockNetworkExemption =
  | { role: 'owner' | 'admin'; policyRevision: number }
  | { workDate: string; policyRevision: number }
type ClockNetworkDecision =
  | { allowed: true; exemption: ClockNetworkExemption | null }
  | { allowed: false; message: string }
/**
 * The single network rule for clock actions. Punches enforce it and the device
 * status read reports it, so the clock button can never disagree with the server.
 */
async function evaluateClockNetwork(
  tx: AttendanceTransaction,
  policy: typeof defaultSecurityPolicy,
  actor: Actor,
  ip: string | null,
  selfClockAt?: Date,
  { lock }: { lock: boolean } = { lock: true },
): Promise<ClockNetworkDecision> {
  if (
    policy.blockedIps.length &&
    (!ip || policy.blockedIps.some((value) => normalizeIp(value) === ip))
  )
    return { allowed: false, message: 'ამ ქსელიდან წვდომა აკრძალულია.' }
  if (!policy.ipRestrictionEnabled) return { allowed: true, exemption: null }
  // Callers supply the locked, persisted authorization returned by currentActor.
  const exemptRole = actor.roles.includes('owner')
    ? 'owner'
    : actor.roles.includes('admin')
      ? 'admin'
      : null
  if (exemptRole)
    return {
      allowed: true,
      exemption: { role: exemptRole, policyRevision: policy.revision },
    }
  const actorId = actor.id
  // Writes serialize with saveEmployeeNetwork; a status read only reports the current rule.
  if (lock)
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`attendance-network:${actorId}`}, 0))`,
    )
  const individual = (
    await tx
      .select()
      .from(attendanceEmployeeNetwork)
      .where(eq(attendanceEmployeeNetwork.userId, actorId))
  ).at(0)
  const allowed = individual?.allowedIps ?? policy.allowedIps
  if (ip && allowed.some((value) => normalizeIp(value) === ip))
    return { allowed: true, exemption: null }
  if (!individual && ip && selfClockAt) {
    const workDate = await remoteClockWorkDate(selfClockAt, actorId, tx)
    if (workDate)
      return {
        allowed: true,
        exemption: { workDate, policyRevision: policy.revision },
      }
  }
  return {
    allowed: false,
    message: 'ამ ქსელიდან დასწრების აღრიცხვა აკრძალულია. დაუკავშირდით HR-ს.',
  }
}
async function enforceClockNetwork(
  tx: AttendanceTransaction,
  policy: typeof defaultSecurityPolicy,
  actor: Actor,
  ip: string | null,
  selfClockAt?: Date,
) {
  const decision = await evaluateClockNetwork(
    tx,
    policy,
    actor,
    ip,
    selfClockAt,
  )
  if (!decision.allowed) fail(decision.message)
  return decision.exemption
}
async function browser(
  tx: AttendanceTransaction,
  actor: Actor,
  context: ClockSecurityContext,
  lock = false,
) {
  if (!context.tokenHash) return null
  const query = tx
    .select()
    .from(attendanceDevice)
    .where(
      and(
        eq(attendanceDevice.userId, actor.id),
        eq(attendanceDevice.tokenHash, context.tokenHash),
      ),
    )
  return (await (lock ? query.for('update') : query)).at(0) ?? null
}
async function notifyReviewers(
  tx: AttendanceTransaction,
  actorId: string,
  deviceId: string,
  revision: number,
) {
  const accounts = await tx
    .select({
      id: user.id,
      roles: user.roles,
      permissionOverrides: user.permissionOverrides,
    })
    .from(user)
    .where(eq(user.accessState, 'active'))
  const recipients = preferDedicatedRecipients(
    accounts.filter(
      (row) =>
        row.id !== actorId &&
        hasPermission(currentAuthorization(row), 'attendance.devices.manage'),
    ),
    'attendance.devices.manage',
  ).map((row) => row.id)
  if (recipients.length)
    await deliverNotifications(tx, {
      eventKey: `device:${deviceId}:${revision}`,
      recipientIds: recipients,
      actorId,
      title: 'მოწყობილობის დადასტურება',
      body: 'თანამშრომელმა დასწრების ახალი მოწყობილობის დადასტურება მოითხოვა.',
      destination: { kind: 'devices' },
      subjectUserId: actorId,
    })
}
async function enforceDeviceCapacity(
  tx: AttendanceTransaction,
  userId: string,
) {
  const [total] = await tx
    .select({ value: count() })
    .from(attendanceDevice)
    .where(
      and(
        eq(attendanceDevice.userId, userId),
        sql`${attendanceDevice.state} in ('pending','approved')`,
      ),
    )
  if (total.value >= 20)
    fail('მოწყობილობების ზღვარი მიღწეულია. დაუკავშირდით HR-ს.')
}
/** POST-only provisioning; browser reads and route preloads never create registrations. */
export async function requestDevice(
  actor: Actor,
  input: unknown,
  context: ClockSecurityContext,
  reapply = false,
) {
  return provisionDevice(actor, input, context, reapply ? 'manual' : 'clock')
}
export async function registerAutomaticDevice(
  actor: Actor,
  context: ClockSecurityContext,
) {
  return provisionDevice(
    actor,
    { name: formatDeviceNameFromUserAgent(context.userAgent) },
    context,
    'sign_in',
  )
}
async function provisionDevice(
  actor: Actor,
  input: unknown,
  context: ClockSecurityContext,
  trigger: 'manual' | 'clock' | 'sign_in',
) {
  requireContext(actor, context)
  const { name: requestedName } = registerDeviceSchema.parse(input)
  const name = resolveAttendanceDeviceName(requestedName, context.userAgent)
  if (!context.tokenHash) throw new AuthorizationError()
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`attendance-device:${actor.id}`}, 0))`,
    )
    const current = await currentActor(tx, actor)
    let policy = await readPolicy(tx)
    if (policy === defaultSecurityPolicy) {
      // Provisioning materializes defaults so clock writes can lock a real policy row.
      await tx
        .insert(attendanceSecurityPolicy)
        .values({ id: 1 })
        .onConflictDoNothing()
      policy = await readPolicy(tx)
    }
    if (trigger === 'sign_in') {
      // Registration must not block login from a network disallowed for attendance.
      // The application-wide blocklist still applies, as it does on all Start requests.
      if (
        policy.blockedIps.length &&
        (!context.ip ||
          policy.blockedIps.some((ip) => normalizeIp(ip) === context.ip))
      )
        fail('ამ ქსელიდან წვდომა აკრძალულია.')
    } else await enforceClockNetwork(tx, policy, current, context.ip)
    const existing = await browser(tx, actor, context, true)
    if (existing) {
      if (
        trigger === 'manual' &&
        ['unrequested', 'rejected', 'revoked'].includes(existing.state)
      ) {
        await enforceDeviceCapacity(tx, actor.id)
        if (
          existing.reviewedAt &&
          Date.now() - existing.reviewedAt.getTime() <
            DEVICE_REAPPLY_COOLDOWN_MS
        )
          fail('ხელახლა მოთხოვნა 10 წამში იქნება შესაძლებელი.')
        await tx
          .update(attendanceDevice)
          .set({
            state: 'pending',
            name,
            requestedIp: context.ip,
            ...(existing.state === 'unrequested'
              ? { createdAt: new Date() }
              : {}),
            reviewedBy: null,
            reviewedAt: null,
            revision: existing.revision + 1,
          })
          .where(eq(attendanceDevice.id, existing.id))
        await auditSecurity(
          tx,
          actor.id,
          existing.id,
          'device.requested',
          'მოწყობილობის აქტივაციის მოთხოვნა.',
          { before: existing.state },
        )
        if (policy.browserApprovalRequired)
          await notifyReviewers(
            tx,
            actor.id,
            existing.id,
            existing.revision + 1,
          )
        await signalRealtime(tx, { topic: 'devices', subjectId: existing.id })
        await signalRealtime(tx, {
          topic: 'devices',
          subjectId: existing.id,
          recipientId: actor.id,
        })
        return { id: existing.id, state: 'pending' }
      }
      if (
        existing.name === DEFAULT_ATTENDANCE_DEVICE_NAME &&
        name !== DEFAULT_ATTENDANCE_DEVICE_NAME
      ) {
        await tx
          .update(attendanceDevice)
          .set({ name })
          .where(eq(attendanceDevice.id, existing.id))
      }
      return { id: existing.id, state: existing.state }
    }
    await enforceDeviceCapacity(tx, actor.id)
    const [created] = await tx
      .insert(attendanceDevice)
      .values({
        userId: actor.id,
        tokenHash: context.tokenHash!,
        name,
        state: trigger === 'sign_in' ? 'unrequested' : 'pending',
        requestedIp: context.ip,
      })
      .returning()
    await auditSecurity(
      tx,
      actor.id,
      created.id,
      trigger === 'sign_in' ? 'device.identified' : 'device.requested',
      trigger === 'sign_in'
        ? 'ბრაუზერი ამოცნობილია.'
        : 'მოწყობილობის აქტივაციის მოთხოვნა.',
      { ip: context.ip, name },
    )
    if (trigger !== 'sign_in' && policy.browserApprovalRequired)
      await notifyReviewers(tx, actor.id, created.id, 0)
    if (trigger !== 'sign_in') {
      await signalRealtime(tx, { topic: 'devices', subjectId: created.id })
      await signalRealtime(tx, {
        topic: 'devices',
        subjectId: created.id,
        recipientId: actor.id,
      })
    }
    return { id: created.id, state: created.state }
  })
}
async function challengeBudget(tx: AttendanceTransaction, actorId: string) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`attendance-challenge:${actorId}`}, 0))`,
  )
  await tx
    .delete(attendanceChallenge)
    .where(lt(attendanceChallenge.expiresAt, new Date()))
  const [recent] = await tx
    .select({ value: count() })
    .from(attendanceChallenge)
    .where(
      and(
        eq(attendanceChallenge.userId, actorId),
        gt(attendanceChallenge.createdAt, new Date(Date.now() - 60_000)),
      ),
    )
  if (recent.value >= 10)
    fail('მოთხოვნების ზღვარი მიღწეულია. სცადეთ ერთ წუთში.')
}
export async function beginRegistration(
  actor: Actor,
  context: ClockSecurityContext,
) {
  requireContext(actor, context)
  return db.transaction(async (tx) => {
    const current = await currentActor(tx, actor)
    const device = await browser(tx, actor, context, true)
    if (!device || !['pending', 'approved'].includes(device.state))
      fail('ჯერ მოითხოვეთ მოწყობილობის აქტივაცია ან დაუკავშირდით HR-ს.')
    if (device.credentialId)
      fail('ამ ბრაუზერს დადასტურების გასაღები უკვე აქვს.')
    const policy = await readPolicy(tx)
    await enforceClockNetwork(tx, policy, current, context.ip)
    if (!policy.passkeyRequired)
      fail('Passkey-ით გადამოწმება გამორთულია. განაახლეთ გვერდი.')
    await challengeBudget(tx, actor.id)
    const rp = relyingParty()
    const options = await generateRegistrationOptions({
      rpName: APP_NAME,
      rpID: rp.rpID,
      userName: actor.name,
      userID: new TextEncoder().encode(digest(actor.id)),
      attestationType: 'none',
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'required',
      },
    })
    const [challenge] = await tx
      .insert(attendanceChallenge)
      .values({
        userId: actor.id,
        deviceId: device.id,
        sessionHash: context.sessionHash,
        kind: 'registration',
        challenge: options.challenge,
        expiresAt: new Date(Date.now() + 120_000),
      })
      .returning({ id: attendanceChallenge.id })
    const { extensions: _extensions, ...serializableOptions } = options
    return { challengeId: challenge.id, options: serializableOptions }
  })
}
async function consumeChallenge(
  tx: AttendanceTransaction,
  actor: Actor,
  context: ClockSecurityContext,
  id: string,
  kind: string,
  deviceId: string,
) {
  const challenge = (
    await tx
      .delete(attendanceChallenge)
      .where(
        and(
          eq(attendanceChallenge.id, id),
          eq(attendanceChallenge.userId, actor.id),
          eq(attendanceChallenge.sessionHash, context.sessionHash),
          eq(attendanceChallenge.deviceId, deviceId),
          eq(attendanceChallenge.kind, kind),
          gt(attendanceChallenge.expiresAt, new Date()),
        ),
      )
      .returning()
  ).at(0)
  if (!challenge)
    fail(
      'დადასტურების მოთხოვნა ვადაგასულია ან უკვე გამოყენებულია. სცადეთ ხელახლა.',
    )
  return challenge
}
function boundedResponse(value: unknown) {
  if (JSON.stringify(value).length > 32000)
    fail('დადასტურების პასუხი არასწორია.')
  return value
}
export async function finishRegistration(
  actor: Actor,
  input: unknown,
  context: ClockSecurityContext,
) {
  requireContext(actor, context)
  const data = registrationProofSchema.parse(input)
  return db.transaction(async (tx) => {
    const current = await currentActor(tx, actor)
    const policy = await readPolicy(tx)
    await enforceClockNetwork(tx, policy, current, context.ip)
    if (!policy.passkeyRequired)
      fail('Passkey-ით გადამოწმება გამორთულია. განაახლეთ გვერდი.')
    const device = await browser(tx, actor, context, true)
    if (
      !device ||
      device.credentialId ||
      !['pending', 'approved'].includes(device.state)
    )
      throw new AuthorizationError()
    const challenge = await consumeChallenge(
      tx,
      actor,
      context,
      data.challengeId,
      'registration',
      device.id,
    )
    const rp = relyingParty()
    let result
    try {
      result = await verifyRegistrationResponse({
        response: boundedResponse(data.response) as RegistrationResponseJSON,
        expectedChallenge: challenge.challenge,
        expectedOrigin: rp.origin,
        expectedRPID: rp.rpID,
        requireUserVerification: true,
      })
    } catch {
      fail('გასაღების რეგისტრაცია ვერ დადასტურდა. სცადეთ ხელახლა.')
    }
    if (!result.verified) fail('გასაღების რეგისტრაცია ვერ დადასტურდა.')
    const info = result.registrationInfo
    await tx
      .update(attendanceDevice)
      .set({
        credentialId: info.credential.id,
        publicKey: Buffer.from(info.credential.publicKey).toString('base64url'),
        counter: info.credential.counter,
        transports: info.credential.transports ?? [],
        backedUp: info.credentialBackedUp,
        deviceType: info.credentialDeviceType,
        state: 'pending',
        reviewedAt: null,
        reviewedBy: null,
        revision: device.revision + 1,
      })
      .where(eq(attendanceDevice.id, device.id))
    await auditSecurity(
      tx,
      actor.id,
      device.id,
      'credential.registered',
      'დადასტურების გასაღების რეგისტრაცია.',
      {
        backedUp: info.credentialBackedUp,
        deviceType: info.credentialDeviceType,
      },
    )
    await notifyReviewers(tx, actor.id, device.id, device.revision + 1)
    await signalRealtime(tx, { topic: 'devices', subjectId: device.id })
    await signalRealtime(tx, {
      topic: 'devices',
      subjectId: device.id,
      recipientId: actor.id,
    })
    return { id: device.id }
  })
}
function assertClockDevice(
  device: Awaited<ReturnType<typeof browser>>,
  policy: { browserApprovalRequired: boolean; passkeyRequired: boolean },
): asserts device is NonNullable<typeof device> {
  if (
    !device ||
    ((policy.browserApprovalRequired || policy.passkeyRequired) &&
      (device.state !== 'approved' ||
        Date.now() - device.createdAt.getTime() >= 365 * 86400_000))
  )
    fail(
      'ეს მოწყობილობა დასწრებისთვის არ არის დადასტურებული. დაელოდეთ HR-ის დადასტურებას.',
    )
}
export async function prepareClock(
  actor: Actor,
  input: unknown,
  context: ClockSecurityContext,
) {
  requireContext(actor, context)
  const intent = clockIntentSchema.parse(input)
  return db.transaction(async (tx) => {
    const current = await currentActor(
      tx,
      actor,
      intent.targetUserId ? 'attendance.clock.assist' : undefined,
    )
    if (
      intent.targetUserId &&
      (intent.targetUserId === actor.id || !intent.reason)
    )
      throw new AuthorizationError()
    const device = await browser(tx, actor, context, true)
    const policy = await readPolicy(tx)
    await enforceClockNetwork(
      tx,
      policy,
      current,
      context.ip,
      intent.targetUserId ? undefined : new Date(),
    )
    assertClockDevice(device, policy)
    if (!policy.passkeyRequired) return { challengeId: null, options: null }
    if (!device.credentialId)
      fail('დაამატეთ დადასტურების გასაღები ანგარიშის უსაფრთხოების გვერდზე.')
    await challengeBudget(tx, actor.id)
    const options = await generateAuthenticationOptions({
      rpID: relyingParty().rpID,
      userVerification: 'required',
      allowCredentials: [
        {
          id: device.credentialId,
          transports: device.transports,
        },
      ],
    })
    const [challenge] = await tx
      .insert(attendanceChallenge)
      .values({
        userId: actor.id,
        sessionHash: context.sessionHash,
        deviceId: device.id,
        kind: 'clock',
        challenge: options.challenge,
        actionHash: digest(JSON.stringify(intent)),
        expiresAt: new Date(Date.now() + 120_000),
      })
      .returning({ id: attendanceChallenge.id })
    const { extensions: _extensions, ...serializableOptions } = options
    return { challengeId: challenge.id, options: serializableOptions }
  })
}
/** Runs in the punch transaction so a successful assertion cannot authorize two writes. */
export async function authorizeClockAction(
  tx: AttendanceTransaction,
  actor: Actor,
  input: unknown,
  context?: ClockSecurityContext,
) {
  requireContext(actor, context)
  const proof = clockProofSchema.parse(input)
  const current = await currentActor(
    tx,
    actor,
    proof.intent.targetUserId ? 'attendance.clock.assist' : undefined,
  )
  if (
    proof.intent.targetUserId &&
    (proof.intent.targetUserId === actor.id || !proof.intent.reason)
  )
    throw new AuthorizationError()
  const device = await browser(tx, actor, context, true)
  const policy = await readPolicy(tx)
  const clockCheckedAt = new Date()
  const networkExemption = await enforceClockNetwork(
    tx,
    policy,
    current,
    context.ip,
    proof.intent.targetUserId ? undefined : clockCheckedAt,
  )
  assertClockDevice(device, policy)
  let userVerified = false
  if (policy.passkeyRequired) {
    if (
      !proof.challengeId ||
      !proof.response ||
      !device.credentialId ||
      !device.publicKey
    )
      fail('საჭიროა მოქმედების დამატებითი დადასტურება.')
    const challenge = await consumeChallenge(
      tx,
      actor,
      context,
      proof.challengeId,
      'clock',
      device.id,
    )
    if (challenge.actionHash !== digest(JSON.stringify(proof.intent)))
      fail('დადასტურება სხვა მოქმედებას ეკუთვნის.')
    const rp = relyingParty()
    let result
    try {
      result = await verifyAuthenticationResponse({
        response: boundedResponse(proof.response) as AuthenticationResponseJSON,
        expectedChallenge: challenge.challenge,
        expectedOrigin: rp.origin,
        expectedRPID: rp.rpID,
        requireUserVerification: true,
        credential: {
          id: device.credentialId,
          publicKey: new Uint8Array(Buffer.from(device.publicKey, 'base64url')),
          counter: device.counter,
          transports: device.transports,
        },
      })
    } catch {
      fail('მოქმედების დადასტურება ვერ შესრულდა. სცადეთ ხელახლა.')
    }
    if (!result.verified || !result.authenticationInfo.userVerified)
      fail('საჭიროა მომხმარებლის დადასტურება.')
    userVerified = true
    await tx
      .update(attendanceDevice)
      .set({
        counter: result.authenticationInfo.newCounter,
        backedUp: result.authenticationInfo.credentialBackedUp,
      })
      .where(eq(attendanceDevice.id, device.id))
  }
  return {
    networkExemption,
    remoteClockCheckedAt:
      networkExemption && 'workDate' in networkExemption
        ? clockCheckedAt
        : null,
    deviceId: device.id,
    credentialId: userVerified ? device.credentialId : null,
    userVerified,
    ip: context.ip,
    intent: proof.intent,
  }
}
export async function recordPunch(
  tx: AttendanceTransaction,
  value: typeof attendancePunch.$inferInsert,
  networkExemption: Awaited<ReturnType<typeof enforceClockNetwork>>,
) {
  await tx.insert(attendancePunch).values(value)
  if (networkExemption)
    await auditSecurity(
      tx,
      value.actorId,
      value.sessionId,
      'clock.ip_allowlist_exempted',
      'workDate' in networkExemption
        ? 'კომპანიის IP შეზღუდვის გამონაკლისი დისტანციური სამუშაო დღისთვის.'
        : 'დასწრების IP შეზღუდვის გამონაკლისი ადმინისტრატორის ან მფლობელის როლით.',
      {
        kind: value.kind,
        subjectUserId: value.subjectUserId,
        ip: value.ip,
        ...networkExemption,
      },
    )
  if (value.source === 'hr')
    await deliverNotifications(tx, {
      eventKey: `punch:${value.sessionId}:${value.kind}`,
      recipientIds: [value.subjectUserId],
      actorId: value.actorId,
      title:
        value.kind === 'in'
          ? 'სამუშაოს დაწყება HR-მ აღრიცხა'
          : 'სამუშაოს დასრულება HR-მ აღრიცხა',
      body: value.reason ?? 'დასწრების ჩანაწერი განახლდა.',
      destination: { kind: 'attendance_clock' },
    })
}
/** Bound repeated denials so a broken browser cannot flood the security journal. */
export async function recordClockDenial(actorId: string, message: string) {
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`attendance-denial:${actorId}`}, 0))`,
    )
    const [recent] = await tx
      .select({ value: count() })
      .from(attendanceSecurityAudit)
      .where(
        and(
          eq(attendanceSecurityAudit.actorId, actorId),
          eq(attendanceSecurityAudit.targetId, actorId),
          eq(attendanceSecurityAudit.action, 'clock.denied'),
          gt(attendanceSecurityAudit.createdAt, new Date(Date.now() - 60_000)),
        ),
      )
    if (recent.value < 20)
      await auditSecurity(tx, actorId, actorId, 'clock.denied', message, {})
  })
}
async function currentDeviceStatus(
  tx: AttendanceTransaction,
  actor: Actor,
  context: ClockSecurityContext,
) {
  const policy = await readPolicy(tx)
  const current = await browser(tx, actor, context)
  // Same rule, IP and exemptions as a self clock-in; the punch still enforces it on its own.
  const network = await evaluateClockNetwork(
    tx,
    policy,
    actor,
    context.ip,
    new Date(),
    { lock: false },
  )
  return {
    browserApprovalRequired: policy.browserApprovalRequired,
    passkeyRequired: policy.passkeyRequired,
    clockNetworkAllowed: network.allowed,
    currentDevice: current
      ? {
          id: current.id,
          name: current.name,
          state: current.state,
          hasPasskey: current.credentialId !== null,
        }
      : null,
  }
}
export async function deviceStatus(
  actor: Actor,
  context: ClockSecurityContext,
) {
  requireContext(actor, context)
  return db.transaction(async (tx) => {
    const current = await currentActor(tx, actor)
    return currentDeviceStatus(tx, current, context)
  })
}
export async function ownDevices(
  actor: Actor,
  input: unknown,
  context: ClockSecurityContext,
) {
  const data = securityListSchema.parse(input)
  return db.transaction(async (tx) => {
    const current = await currentActor(tx, actor)
    const status = await currentDeviceStatus(tx, current, context)
    return {
      ...(await listDevices(tx, data, actor.id)),
      ...status,
      currentDeviceId: status.currentDevice?.id ?? null,
      timezone: (await getCompanyWorkday(new Date(), tx)).timezone,
    }
  })
}
export async function reviewDevices(actor: Actor, input: unknown) {
  return db.transaction(
    async (tx) => {
      const current = await currentActor(tx, actor, 'attendance.devices.manage')
      const policy = await readPolicy(tx)
      const canViewIp =
        (current.roles.includes('admin') || current.roles.includes('owner')) &&
        hasPermission(current, 'security.configure')
      return {
        ...(await listDevices(
          tx,
          securityListSchema.parse(input),
          undefined,
          canViewIp,
        )),
        browserApprovalRequired: policy.browserApprovalRequired,
        passkeyRequired: policy.passkeyRequired,
        canApproveOwn: hasPermission(
          current,
          'attendance.devices.approve.self',
        ),
        canViewIp,
        timezone: (await getCompanyWorkday(new Date(), tx)).timezone,
      }
    },
    { isolationLevel: 'repeatable read' },
  )
}
export async function decideDevice(actor: Actor, input: unknown) {
  const data = deviceDecisionSchema.parse(input)
  return db.transaction(async (tx) => {
    const current = await currentActor(tx, actor, 'attendance.devices.manage')
    const device = (
      await tx
        .select()
        .from(attendanceDevice)
        .where(eq(attendanceDevice.id, data.id))
        .for('update')
    ).at(0)
    if (!device) throw new AuthorizationError()
    const selfApproval = device.userId === actor.id
    if (
      selfApproval &&
      (data.decision !== 'approved' ||
        !hasPermission(current, 'attendance.devices.approve.self'))
    )
      throw new AuthorizationError()
    if (device.revision !== data.revision)
      fail('ჩანაწერი შეიცვალა. განაახლეთ გვერდი.')
    if (data.decision === 'approved' && device.state !== 'pending')
      fail('მხოლოდ მიმდინარე მოთხოვნის დადასტურებაა შესაძლებელი.')
    if (data.decision === 'rejected' && device.state !== 'pending')
      fail('მოთხოვნა აღარ არის მიმდინარე.')
    if (data.decision === 'revoked' && device.state !== 'approved')
      fail('მოწყობილობა არ არის აქტიური.')
    const policy = await readPolicy(tx)
    if (
      data.decision === 'approved' &&
      policy.passkeyRequired &&
      !device.credentialId
    )
      fail('თანამშრომელმა ჯერ დადასტურების გასაღები უნდა დაამატოს.')
    await tx
      .update(attendanceDevice)
      .set({
        state: data.decision,
        reviewedBy: actor.id,
        reviewedAt: new Date(),
        revision: device.revision + 1,
      })
      .where(eq(attendanceDevice.id, device.id))
    await auditSecurity(
      tx,
      actor.id,
      device.id,
      `device.${data.decision}`,
      selfApproval
        ? 'საკუთარი მოწყობილობის დადასტურება.'
        : 'მოწყობილობის სტატუსი შეცვლილია.',
      {
        userId: device.userId,
        before: device.state,
        after: data.decision,
        ...(selfApproval ? { selfApproval: true } : {}),
      },
    )
    // Other device managers no longer need to act on this request.
    await settleNotifications(tx, `device:${device.id}:`)
    await deliverNotifications(tx, {
      eventKey: `device-decision:${device.id}:${device.revision + 1}`,
      recipientIds: [device.userId],
      actorId: actor.id,
      title: 'მოწყობილობის სტატუსი შეიცვალა',
      body:
        data.decision === 'approved'
          ? 'დასწრების მოწყობილობა დადასტურებულია. შეგიძლიათ ხელახლა სცადოთ.'
          : 'მოწყობილობა შეზღუდულია. შეკითხვებისთვის დაუკავშირდით HR-ს.',
      destination: { kind: 'security' },
    })
    await signalRealtime(tx, { topic: 'devices', subjectId: device.id })
    await signalRealtime(tx, {
      topic: 'devices',
      subjectId: device.id,
      recipientId: device.userId,
    })
    return { id: device.id }
  })
}
export async function deviceRealtimeState(actor: Actor, changed = false) {
  return db.transaction(async (tx) => {
    let current: Actor
    try {
      current = await currentActor(tx, actor)
    } catch (error) {
      if (error instanceof AuthorizationError) return null
      throw error
    }
    if (
      !hasPermission(current, 'manage.access') ||
      !hasPermission(current, 'attendance.devices.manage')
    )
      return null
    return {
      changed,
      hasPendingDeviceRequests: await hasPendingDeviceRequests(
        tx,
        current.id,
        hasPermission(current, 'attendance.devices.approve.self'),
      ),
    }
  })
}
export async function deviceRealtimeEvent(
  actor: Actor,
  changed: boolean,
  signal?: RealtimeSignal,
) {
  return db.transaction(async (tx) => {
    let current: Actor
    try {
      current = await currentActor(tx, actor)
    } catch (error) {
      if (error instanceof AuthorizationError) return null
      throw error
    }
    const isReviewer =
      hasPermission(current, 'manage.access') &&
      hasPermission(current, 'attendance.devices.manage')
    const pendingState = async () => ({
      hasPendingDeviceRequests: await hasPendingDeviceRequests(
        tx,
        current.id,
        hasPermission(current, 'attendance.devices.approve.self'),
      ),
    })
    if (!changed) {
      return {
        changed: false,
        recipientId: current.id,
        ...(isReviewer ? await pendingState() : {}),
      }
    }
    if (signal?.recipientId) {
      if (signal.recipientId !== current.id) return null
      return { changed: true, recipientId: current.id }
    }
    if (signal?.subjectId) {
      if (!isReviewer) return null
      return { changed: true, ...(await pendingState()) }
    }
    return {
      changed: true,
      recipientId: current.id,
      ...(isReviewer ? await pendingState() : {}),
    }
  })
}
export async function securitySettings(actor: Actor) {
  return db.transaction(async (tx) => {
    await currentActor(tx, actor, 'security.configure')
    return readPolicy(tx)
  })
}
export async function saveSecuritySettings(
  actor: Actor,
  input: unknown,
  context: ClockSecurityContext,
) {
  const data = securityPolicySchema.parse(input)
  if (data.passkeyRequired && !data.browserApprovalRequired)
    fail(
      'Passkey-ის გამოყენებისთვის მოწყობილობის დადასტურებაც ჩართული უნდა იყოს.',
    )
  return db.transaction(async (tx) => {
    await currentActor(tx, actor, 'security.configure')
    const before = await policyForUpdate(tx)
    if (before.revision !== data.revision)
      fail('პარამეტრები შეიცვალა. განაახლეთ გვერდი.')
    const allowedIps = [
      ...new Set(data.allowedIps.map((value) => normalizeIp(value)!)),
    ]
    const blockedIps = [
      ...new Set(data.blockedIps.map((value) => normalizeIp(value)!)),
    ]
    if (blockedIps.length && (!context.ip || blockedIps.includes(context.ip)))
      fail(
        'მიმდინარე ქსელის დაბლოკვა დაუშვებელია. გადაამოწმეთ სერვერის IP კონფიგურაცია.',
      )
    if (data.ipRestrictionEnabled && !context.ip)
      fail('სერვერი ვერ ადგენს სანდო IP მისამართს. ჯერ გამართეთ პროქსი.')
    const after = {
      browserApprovalRequired: data.browserApprovalRequired,
      ipRestrictionEnabled: data.ipRestrictionEnabled,
      passkeyRequired: data.passkeyRequired,
      allowedIps,
      blockedIps,
      revision: before.revision + 1,
    }
    await tx
      .update(attendanceSecurityPolicy)
      .set(after)
      .where(eq(attendanceSecurityPolicy.id, 1))
    await auditSecurity(
      tx,
      actor.id,
      'policy',
      'policy.updated',
      'უსაფრთხოების წესები შეიცვალა.',
      {
        before,
        after,
      },
    )
    await signalRealtime(tx, { topic: 'devices' })
    return after
  })
}
export async function readEmployeeNetwork(actor: Actor, userId: string) {
  return db.transaction(async (tx) => {
    await currentActor(tx, actor, 'security.configure')
    return {
      allowedIps:
        (
          await tx
            .select()
            .from(attendanceEmployeeNetwork)
            .where(eq(attendanceEmployeeNetwork.userId, userId))
        ).at(0)?.allowedIps ?? null,
    }
  })
}
export async function saveEmployeeNetwork(actor: Actor, input: unknown) {
  const data = employeeNetworkSchema.parse(input)
  return db.transaction(async (tx) => {
    await currentActor(tx, actor, 'security.configure')
    if (actor.id === data.userId) throw new AuthorizationError()
    if (
      !(
        await tx
          .select({ id: user.id })
          .from(user)
          .where(eq(user.id, data.userId))
      ).length
    )
      throw new AuthorizationError()
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`attendance-network:${data.userId}`}, 0))`,
    )
    const before =
      (
        await tx
          .select()
          .from(attendanceEmployeeNetwork)
          .where(eq(attendanceEmployeeNetwork.userId, data.userId))
      ).at(0)?.allowedIps ?? null
    const allowedIps =
      data.allowedIps?.map((value) => normalizeIp(value)!) ?? null
    if (allowedIps === null)
      await tx
        .delete(attendanceEmployeeNetwork)
        .where(eq(attendanceEmployeeNetwork.userId, data.userId))
    else
      await tx
        .insert(attendanceEmployeeNetwork)
        .values({ userId: data.userId, allowedIps })
        .onConflictDoUpdate({
          target: attendanceEmployeeNetwork.userId,
          set: { allowedIps },
        })
    await auditSecurity(
      tx,
      actor.id,
      data.userId,
      'network.updated',
      data.reason,
      { before, after: allowedIps },
    )
    return { allowedIps }
  })
}
