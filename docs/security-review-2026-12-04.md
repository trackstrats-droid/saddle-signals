# Saddle Signals security review — 4 December 2026

## Confirmed fixes

- Production startup and request-time access checks now reject disabled, shadow or missing paywall settings; the browser preview remains locked on invalid settings.
- Startup verifies authentication/feed/data credentials and approved HTTPS service origins. Added /api/health for safe deployment readiness checks without exposing configuration values.
- Login/logout return links use the canonical production origin rather than arbitrary forwarded headers. Only the approved central login origin is allowed.
- Shared identity cookies now have bounded encoding, validated Shopify customer claims and finite expiry limits. Subscription entitlement remains independently checked by the dashboard.
- Saved-angle writes require same-origin JSON, reject duplicate identities, invalid/null bodies, nested/prototype filter values and oversized inputs. Existing widgets, account ownership and optimistic revisions remain enforced by the dashboard.
- Central feed responses have a 5 MB streaming limit per day even without a truthful Content-Length. Invalid JSON and invalid payloads return generic errors; only an actual 404 represents an unavailable snapshot. Today/tomorrow partial availability behaviour is preserved.
- All API/auth responses, including failures, are uncached. Browser security headers now apply through the configuration used by Railway's Node runtime instead of relying on a separate Worker entry point.
- Updated affected framework and supporting dependencies; npm audit reports zero known vulnerabilities.
- Worker-only build plugins require an explicit Worker-preview setting. Type checking targets the deployed app rather than unused template database/Worker examples.

## Validation

- Production build and app TypeScript check passed.
- All 33 automated tests passed: real production HTTP server, access/configuration failures, cookie tampering, service-key boundaries, saved-angle ownership/revisions, malformed input, protected data routing, snapshot availability and analytics-consent regressions.
- Edge desktop (1440px) and mobile (390px): public preview locked; simulated subscriber runners and save-angle popup work with no page errors or horizontal overflow. Arbitrary remote image optimization request rejected with HTTP 400.
- Browser testing uses isolated fixture data and intercepted saves, with no writes to customer accounts.

## Scope and limits

Jockey/claimer rules and customers' saved angles are unchanged. This is a source/dependency and targeted runtime review, not an absolute security guarantee. Shared identity-cookie secrets remain a coordinated cross-service architectural consideration; no secrets were rotated or accounts modified in this release.
