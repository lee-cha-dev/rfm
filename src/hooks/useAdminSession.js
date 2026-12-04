import { useCallback, useEffect, useState } from 'react'
import { blogApi } from '../utils/blogApi.js'
import { clearSessionState } from './useSessionState.js'

const ADMIN_STATE_PREFIX = 'rfm.blogAdmin.'

/**
 * Tracks the blog administrator's server session. The admin shell consumes
 * it to decide between the sign-in gate and the admin panels, and panels use
 * `expire` when an API call reports the session ended. Signing out also
 * forgets the searches, filters, and planned schedule remembered for the tab.
 *
 * @returns {{status: 'loading'|'signedIn'|'signedOut'|'error', author: object|null, error: Error|null, setAuthor: (author: object) => void, expire: () => void, signOut: () => Promise<void>, retry: () => void}} Session state.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function useAdminSession() {
  const [state, setState] = useState({ status: 'loading', author: null, error: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    blogApi.getSession({ signal: controller.signal })
      .then(({ author }) => setState({ status: 'signedIn', author, error: null }))
      .catch((error) => {
        if (error?.name === 'AbortError') return
        if (error.status === 401 || error.status === 403) setState({ status: 'signedOut', author: null, error: null })
        else setState({ status: 'error', author: null, error })
      })

    return () => controller.abort()
  }, [attempt])

  const setAuthor = useCallback((author) => setState({ status: 'signedIn', author, error: null }), [])
  const expire = useCallback(() => setState({ status: 'signedOut', author: null, error: null }), [])
  const retry = useCallback(() => {
    setState({ status: 'loading', author: null, error: null })
    setAttempt((count) => count + 1)
  }, [])
  const signOut = useCallback(async () => {
    try {
      await blogApi.signOut()
    } finally {
      clearSessionState(ADMIN_STATE_PREFIX)
      setState({ status: 'signedOut', author: null, error: null })
    }
  }, [])

  return { ...state, setAuthor, expire, signOut, retry }
}
