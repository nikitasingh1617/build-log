/**
 * Return the origin of the app handling this request.
 *
 * Local requests must stay on localhost even if a proxy injects a production
 * x-forwarded-host header. In production, prefer the forwarded host/protocol
 * supplied by the hosting platform.
 */
export function getSiteUrl(request: Request): string {
  const requestUrl = new URL(request.url);
  const hostHeader = request.headers.get("host")?.split(",")[0]?.trim();
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();

  const isLocalHost = (value: string | null | undefined) => {
    if (!value) return false;
    const hostname = value.replace(/^https?:\/\//i, "").split("/")[0].split(":")[0].toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  };

  // The Host header is the browser-facing host in local Next.js development.
  // Do not let a stale/proxy x-forwarded-host send local OAuth to Vercel.
  if (isLocalHost(hostHeader) || isLocalHost(requestUrl.host) || isLocalHost(requestUrl.hostname)) {
    const localHost = isLocalHost(hostHeader) ? hostHeader! : requestUrl.host;
    return `http://${localHost}`;
  }

  const host = forwardedHost || hostHeader || requestUrl.host;
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();
  const protocol = forwardedProto || requestUrl.protocol.replace(":", "");

  return `${protocol}://${host}`;
}
