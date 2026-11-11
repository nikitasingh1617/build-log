// Works out the public address the user is actually visiting
// (e.g. https://build-log-rho-nine.vercel.app or http://localhost:3000).
// It never reads environment variables, so production can't be sent to localhost.
export function getSiteUrl(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") || url.host;
  const proto =
    request.headers.get("x-forwarded-proto") ||
    url.protocol.replace(":", "");
  return `${proto}://${host}`;
}