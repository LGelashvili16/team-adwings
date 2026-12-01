import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { z } from 'zod'
import { useRealtimeEvents } from '#/hooks/use-realtime-events'
import { deviceRealtimeSchema } from '../attendance-security.schemas'

function invalidateDeviceQueries(
  client: ReturnType<typeof useQueryClient>,
  actorId: string,
  data: z.infer<typeof deviceRealtimeSchema>,
) {
  if (typeof data.hasPendingDeviceRequests === 'boolean') {
    void client.invalidateQueries({
      queryKey: ['attendance-security', 'review', actorId],
    })
  }
  if (data.recipientId === actorId) {
    void client.invalidateQueries({
      queryKey: ['attendance-security', 'status', actorId],
    })
    void client.invalidateQueries({
      queryKey: ['attendance-security', 'own', actorId],
    })
  }
}

export function useDeviceCacheRealtime(actorId: string) {
  const client = useQueryClient()
  useRealtimeEvents('devices', (input) => {
    const parsed = deviceRealtimeSchema.safeParse(input)
    if (!parsed.success) return
    invalidateDeviceQueries(client, actorId, parsed.data)
  })
}

export function useDeviceRealtime(actorId: string) {
  const client = useQueryClient()
  const [hasPendingDeviceRequests, setHasPendingDeviceRequests] =
    useState(false)
  useRealtimeEvents('devices', (input) => {
    const parsed = deviceRealtimeSchema.safeParse(input)
    if (!parsed.success) return
    if (typeof parsed.data.hasPendingDeviceRequests === 'boolean') {
      setHasPendingDeviceRequests(parsed.data.hasPendingDeviceRequests)
    }
    invalidateDeviceQueries(client, actorId, parsed.data)
  })
  return { hasPendingDeviceRequests }
}
