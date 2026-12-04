import { useEffect } from 'react'
import { useApiResource } from './useApiResource.js'

/**
 * Loads an admin API resource and signs the panel out when the server says
 * the session ended or the account was removed from the allow-list.
 *
 * @template T
 * @param {(options: {signal: AbortSignal}) => Promise<T>} loader The memoized request.
 * @param {() => void} expire Ends the client-side admin session.
 * @returns {ReturnType<typeof useApiResource<T>>} The resource state.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function useAdminResource(loader, expire) {
  const resource = useApiResource(loader)
  const errorStatus = resource.error?.status

  useEffect(() => {
    if (errorStatus === 401 || errorStatus === 403) expire()
  }, [errorStatus, expire])

  return resource
}
