/**
 * Runtime environment guard for dev-only verification surfaces.
 * Hard product rule: verification panels and dev routes MUST NEVER appear on
 * production or shareable surfaces unless ENABLE_DEV_VERIFY_ROUTES === 'true'.
 */

export const SHAREABLE_ROUTES: ReadonlySet<string> = new Set([
  '/',
  '/explore',
  '/trips',
  '/api/snapshots',
]);

export function isDevVerifyEnabled(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  return env.ENABLE_DEV_VERIFY_ROUTES === 'true';
}

export function isShareablePath(pathname: string): boolean {
  if (pathname === '/' || pathname === '/explore') return true;
  if (pathname.startsWith('/trips/')) return true;
  if (pathname.startsWith('/api/snapshots')) return true;
  return false;
}

/**
 * Ensures dev verification controls are never mounted on a shareable route,
 * even when ENABLE_DEV_VERIFY_ROUTES is enabled in local development.
 */
export function canRenderDevControlsOnPath(
  pathname: string,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if (isShareablePath(pathname)) {
    return false;
  }
  return isDevVerifyEnabled(env) && pathname.startsWith('/dev/verify');
}
