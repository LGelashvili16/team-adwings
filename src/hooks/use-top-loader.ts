import { useContext } from 'react'
import { TopLoaderContext } from '#/contexts/top-loader-context'

export function useTopLoader() {
  const value = useContext(TopLoaderContext)
  if (!value) throw new Error('TopLoaderProvider is required')
  return value
}
