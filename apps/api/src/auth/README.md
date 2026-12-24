# Accounts

Passwordless sign-in: a six-digit code, a one-use link or Google (authorization
code with PKCE, run by the server, on the web; a token the phone gets in the app).
Sessions are opaque tokens: a `__Host-` cookie for the web and a bearer token for
Android.

## What a client does

- `POST /auth/code` answers `{ requestId }`. `POST /auth/code/verify` takes it
  with the code.
- `CAPTCHA_REQUIRED` means: solve one and send the same request again.
- The email with a code carries a link too, exchanged like any other link.
- Signing in from Android returns `deviceKey`. Keep it, also after signing out,
  and send it as `X-Known-Device`. A browser gets it as a cookie.
- Google in the Android app: `POST /auth/google/nonce` answers `{ nonce }`, good
  for one sign-in within ten minutes. Ask Google for a token that carries it and
  send `{ idToken, nonce, platform: "ANDROID", timeZone, deviceLabel? }` to
  `POST /auth/google/token`, which answers like `code/verify`. A token or number
  that does not hold answers `401 INVALID_GOOGLE_TOKEN`.
- After `POST /auth/session/refresh`, store the new token before using it: the
  old one works for one more minute and, used later, ends the session.

## Limits

Knowing an address must not be enough to keep its owner out, so what strangers
use up is never what the owner needs. A device that has signed in to an address
before is "known" for it.

| What                     | Unknown device                                                      | Known device           |
| ------------------------ | ------------------------------------------------------------------- | ---------------------- |
| Asking for a code        | 5 an hour per address and origin; 10 per origin; captcha from third | 5 an hour              |
| Emails to one address    | 10 an hour and 20 a day, then one an hour; answered alike           | 5 a day from the kept  |
| Emails from one network  | 20 a day                                                            | 5 a day from the kept  |
| All sign-in emails a day | 200, of which 50 are kept for addresses with a known device         | may use the reserve    |
| Wrong codes per request  | 5                                                                   | 5                      |
| Wrong codes per origin   | 20 every 15 minutes; 5 for one address                              | 5 for itself           |
| Wrong codes per address  | 20 a day                                                            | 25 a day, all together |

One connection also gets 10 trips to Google or tokens from the app an hour, and
20 numbers for the app.

A known device past its share of the reserve is served like an unknown one, within
the same limits, so that no connection spends what everybody shares.

While a code lives, asking again gives the same one, so nobody can cancel what
somebody else is typing. A code is compared only with the request that typing it
names, so with at most 25 guesses a day the chance of hitting a six-digit one in
a year stays under 1 % for each account.

## Configuration

| Variable                                                                                                   | Required in production | Notes                                                                                            |
| ---------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------ |
| `APP_SECRET`                                                                                               | yes                    | 32 characters or more. Codes, links, rate limits and captcha keys derive from it.                |
| `WEB_URL`, `API_URL`                                                                                       | yes                    | Public origins. Redirects only ever go to `WEB_URL`.                                             |
| `TRUSTED_PROXY_HOPS`                                                                                       | yes                    | `1` behind one reverse proxy. At `0` every visitor behind it shares one limit.                   |
| `SIGN_IN_DAILY_EMAILS`, `SIGN_IN_RESERVED_EMAILS`                                                          | no                     | Default to 200 and 50. Keep the first below what the mail provider allows.                       |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                                                 | no                     | Without both, Google sign-in answers 503. Redirect URI: `<API_URL>/api/v1/auth/google/callback`. |
| `SIGN_IN_CODE_MINUTES`, `SIGN_IN_LINK_MINUTES`, `SIGN_IN_ATTEMPTS`, `SIGN_IN_LOCK_MINUTES`, `SESSION_DAYS` | no                     | Default to 10, 120, 5, 15 and 180.                                                               |

## What other modules use

- Signed-in routes: `@SignedIn()` and `@CurrentUser()` from `common/session.ts`.
  `@RequireReauth()` for sensitive actions, from this module.
- `CHALLENGE_SECRETS`: the code or link of a challenge, for whoever writes the
  email. It is computed, never stored.
- `EMAIL_CHANGE_NOTICE`: tells the previous address about a change of email.
- Administration: any route with an `admin` path segment is guarded by itself.
  `@RequireSecondFactorFromAdmin()` for a route outside it that would hand the
  administration to somebody else.
- Writing rows that belong to an account: start the transaction with
  `holdActiveAccount` from `common/held-account.ts`.
- Deleting an account: register a provider with `@ErasureStepProvider()`.
