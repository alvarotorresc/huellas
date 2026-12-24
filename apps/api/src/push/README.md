# Push

Web Push for browsers and Firebase Cloud Messaging for the Android app, behind the
one `PushSender` that the outbox knows. Without any key there is no sender.

## Keys

Browsers need a VAPID pair, made once:

```sh
node -e "const k=require('node:crypto').generateKeyPairSync('ec',{namedCurve:'P-256'})
  .privateKey.export({format:'jwk'});
const point=[Buffer.from([4]),...[k.x,k.y].map((v)=>Buffer.from(v,'base64url'))];
console.log('VAPID_PUBLIC_KEY='+Buffer.concat(point).toString('base64url'));
console.log('VAPID_PRIVATE_KEY='+k.d)"
```

The web application subscribes with the public one. The Android app needs
`FCM_CREDENTIALS_FILE`, the JSON of a service account of the Firebase project.

## Routes

- `PUT /api/v1/me/push-subscription` keeps where to push to on the current session:
  `{ channel: 'WEB_PUSH', credential: { endpoint, keys } }` or
  `{ channel: 'FCM', credential: { token } }`. `DELETE` removes it. Only the push
  services of the known browsers are accepted as endpoints.
- `POST /api/v1/push-acks` says that a push arrived, with the `notificationId` and
  `token` that came in it. It always answers 204.

## What travels

`notificationId`, `title`, `body`, `url`, `actions`, `tag`, `kind` and `token`, and
never a phone number, a point or an address. `actions` is a JSON list of the
buttons, each with its `title` and the `url` it opens: a button decides nothing. `kind` is `urgent`, `nearby` or `updates`,
for the app to file the message under. A critical message carries no collapse key,
so that none waiting for a device that is off takes the place of another. A browser gets them encrypted for it; an Android
app as a data message, which it shows itself. A message expires at the service
(three minutes for the critical ones, when the email takes over), and a device
that the service no longer knows is forgotten.
