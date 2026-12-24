import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { adminAccountKeys } from '../admin-access.queries'

type ChangeResult = { ok: true } | { ok: false; message: string }

/** Runs one account change: refreshes the directories, shows one outcome toast, keeps the error. */
export function useAdminAccountChange<T>({
  mutationFn,
  successMessage,
  onSuccess,
}: {
  mutationFn: (value: T) => Promise<ChangeResult>
  successMessage: string
  onSuccess: () => void
}) {
  const client = useQueryClient()
  const [error, setError] = useState('')
  const mutation = useMutation({ mutationFn, retry: false })
  const fail = (message: string) => {
    setError(message)
    toast.error(message)
  }
  async function submit(value: T) {
    setError('')
    try {
      const result = await mutation.mutateAsync(value)
      if (!result.ok) {
        fail(result.message)
        return
      }
      await Promise.all([
        client.invalidateQueries({ queryKey: adminAccountKeys.all }),
        client.invalidateQueries({ queryKey: ['employee-accounts'] }),
      ])
      toast.success(successMessage)
      onSuccess()
    } catch {
      fail('მოქმედება ვერ შესრულდა. გადაამოწმეთ წვდომა და სცადეთ ხელახლა.')
    }
  }
  return { submit, error }
}
