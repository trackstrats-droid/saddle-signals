export function publicRequestOrigin(request: Request) {
  const canonical = "https://saddlesignals.trackstrats.com";
  if (process.env.NODE_ENV === "production" || process.env.APP_ENV === "production" || process.env.RAILWAY_ENVIRONMENT_NAME === "production") return canonical;
  // A trusted development proxy may identify the canonical tool, never an arbitrary host.
  if(request.headers.get("x-forwarded-host") === "saddlesignals.trackstrats.com" && request.headers.get("x-forwarded-proto") === "https") return canonical;
  return new URL(request.url).origin;
}
