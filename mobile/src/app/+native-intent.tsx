// Rewrites incoming system URLs before Expo Router matches them (native only).
// OAuth redirects (trusttag://...#access_token=...) are consumed by
// WebBrowser.openAuthSessionAsync; send any copy that reaches the router home
// instead of to an unmatched route.
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (/access_token=|id_token=|[?&]code=/.test(path)) return '/';
    return path;
  } catch {
    return '/';
  }
}
