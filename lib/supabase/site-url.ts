
export function getSiteUrl(request: Request): string {
  const url = new URL(request.url);

  // Always use the actual local development host.
  if (
    url.hostname === "localhost" ||
    url.hostname === "127.0.0.1"
  ) {
    return `${url.protocol}//${url.host}`;
  }

  // On production, respect the forwarded host.
  const host = request.headers.get("x-forwarded-host") || url.host;
  const proto =
    request.headers.get("x-forwarded-proto") ||
    url.protocol.replace(":", "");

  return `${proto}://${host}`;
}
