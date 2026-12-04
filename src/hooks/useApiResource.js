import { useCallback, useEffect, useState } from 'react'

/**
 * Loads one API resource with loading, error, and retry state, cancelling the
 * request when the component unmounts or the loader changes. Blog and admin
 * views share it so every request handles aborts and failures the same way.
 *
 * @template T
 * @param {(options: {signal: AbortSignal}) => Promise<T>} loader The request; memoize it with useCallback.
 * @returns {{status: 'loading'|'ready'|'error', data: T|null, error: import('../utils/blogApi.js').ApiError|null, reload: () => void, setData: (value: T|((current: T) => T)) => void}} The resource state.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function useApiResource(loader) {
  const [state, setState] = useState({ status: 'loading', data: null, error: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setState((current) => ({ ...current, status: 'loading', error: null }))

    loader({ signal: controller.signal })
      .then((data) => setState({ status: 'ready', data, error: null }))
      .catch((error) => {
        if (error?.name !== 'AbortError') setState({ status: 'error', data: null, error })
      })

    return () => controller.abort()
  }, [loader, attempt])

  const reload = useCallback(() => setAttempt((count) => count + 1), [])
  const setData = useCallback((value) => {
    setState((current) => ({
      ...current,
      data: typeof value === 'function' ? value(current.data) : value,
    }))
  }, [])

  return { ...state, reload, setData }
}
