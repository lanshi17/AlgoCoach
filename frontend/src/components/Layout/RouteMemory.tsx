import { useEffect } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { readLastRoute, saveLastRoute } from '@/services/lastRoute'

/** Records every visited page so the next launch can resume it. */
export function RememberLastRoute() {
  const { pathname } = useLocation()
  useEffect(() => {
    if (pathname !== '/') saveLastRoute(pathname)
  }, [pathname])
  return null
}

/**
 * Entry redirect. `/` resumes the last visited page when there is one instead
 * of always landing on the learning home.
 */
export function LastRouteRedirect() {
  return <Navigate to={readLastRoute() ?? '/home'} replace />
}
