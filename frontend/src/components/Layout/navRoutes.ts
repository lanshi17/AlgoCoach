/**
 * One active-state rule for both nav shapes. `/learning/dashboard`,
 * `/learning/lesson/*` and `/learning/guided` all belong to the「学习」entry.
 */
export function isLearningRoute(pathname: string): boolean {
  return pathname === '/home' || pathname.startsWith('/learning/')
}

export function isNavActive(to: string, pathname: string): boolean {
  if (to === '/home') return isLearningRoute(pathname)
  return pathname === to || pathname.startsWith(`${to}/`)
}
