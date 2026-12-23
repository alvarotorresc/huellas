# Accounts

Passwordless sign-in: a six-digit code, a one-use link or Google (authorization
code with PKCE, run by the server). Sessions are opaque tokens: a `__Host-` cookie
for the web and a bearer token for Android.

## Configuration

| Variable                                                                                                   | Required in production | Notes                                                                                            |
| ---------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------ |
| `APP_SECRET`                                                                                               | yes                    | 32 characters or more. Codes, links, rate limits and captcha keys derive from it.                |
| `WEB_URL`, `API_URL`                                                                                       | yes                    | Public origins. Redirects only ever go to `WEB_URL`.                                             |
| `TRUSTED_PROXY_HOPS`                                                                                       | behind a proxy         | `1` behind one reverse proxy. At `0` every visitor behind it shares one limit.                   |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                                                 | no                     | Without both, Google sign-in answers 503. Redirect URI: `<API_URL>/api/v1/auth/google/callback`. |
| `SIGN_IN_CODE_MINUTES`, `SIGN_IN_LINK_MINUTES`, `SIGN_IN_ATTEMPTS`, `SIGN_IN_LOCK_MINUTES`, `SESSION_DAYS` | no                     | Default to 10, 15, 5, 15 and 180.                                                                |

## What other modules use

- Signed-in routes: `@SignedIn()` and `@CurrentUser()` from `common/session.ts`.
  `@RequireReauth()` for sensitive actions, from this module.
- `CHALLENGE_SECRETS`: the code or link of a challenge, for whoever writes the
  email. It is computed, never stored.
- `EMAIL_CHANGE_NOTICE`: tells the previous address about a change of email.
- Administration: any route with an `admin` path segment is guarded by itself.
- Deleting an account: register a provider with `@ErasureStepProvider()`.
