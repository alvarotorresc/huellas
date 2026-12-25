# Running your own installation

Everything runs with Docker Compose on one machine: PostgreSQL with PostGIS, the API, the web and a
container that makes the backups. A reverse proxy of your own puts HTTPS in front.

## What you need

- A Linux machine with Docker (Compose 2.24 or later, with Buildx), `git`, `bash` and `openssl`.
  The images build within 2 GB of memory. Running takes about 250 MB at rest and under 1 GB
  when busy, and the images about 2.5 GB of disk.
- Two names pointing to it, for example `pets.example.org` and `api.pets.example.org`. Both must be
  under the same domain, or the browser will not send the session to the API.
- An account with [Brevo](https://www.brevo.com) to send email, and a sender it has verified.
- Before opening it to people: your own name, domain and legal texts. The product name, the domain
  and the application identifier are in
  [`app-config.ts`](../packages/shared/src/app-config.ts).

## Set it up

Run everything as an ordinary user that may use Docker, not as root.

```bash
git clone <your fork> && cd huellas
cp deploy/.env.example deploy/.env
$EDITOR deploy/.env        # the two addresses, the sender, how the proxy reaches it, the folders
./deploy/stack secrets     # creates every secret that can be generated, in SECRETS_DIR
printf '%s' 'your-brevo-key' > ~/.config/levy/secrets/brevo_api_key
./deploy/stack secrets     # says what is still missing
./deploy/stack update      # builds, migrates and starts
```

Then point your proxy at it: see [`Caddyfile.example`](./Caddyfile.example). The web listens on
`127.0.0.1:8081` and the API on `127.0.0.1:8082`, and nothing else is published. If the proxy runs in
a container, set `PROXY_NETWORK` to its network instead.

`TRUSTED_PROXY_HOPS` is the number of proxies that append to `X-Forwarded-For`: 1 with only yours, 2
with a CDN in front of it. Get it wrong and either everybody shares one rate limit, or anybody can
invent their address.

**Copy `contact-keys.json` and `restic_password` from the secrets directory somewhere off the
machine, apart from the backups.** Without the first, no contact detail can ever be read again;
without the second, no backup can be opened.

## The administrator

There is one, and it is made by hand. Sign in on the web with the address it will use, then:

```bash
./deploy/stack compose exec db psql -U levy -d levy \
  -c "UPDATE users SET is_admin = true WHERE email = 'you@example.org'"
```

Open `/es/admin`, which asks for a second factor to be set up, and keep its recovery codes.

## Secrets and settings

Secrets are files in `SECRETS_DIR`, mounted only into the containers that use them. `deploy/.env`
holds settings, none secret. The API refuses to start in production with an empty, copied or repeated
key, a weak database password, or addresses that are not `https` or are still the example ones.

The optional parts are off until configured: signing in with Google (`GOOGLE_CLIENT_ID`,
`GOOGLE_SIGN_IN=1` and the secret `google_client_secret`), push to the Android app (the Firebase
service account in the secret `fcm.json` and `FCM_CREDENTIALS_FILE=/run/secrets/fcm.json`). The keys
for push in browsers are generated.

## Update and go back

```bash
git pull
./deploy/stack update      # builds, backs up, migrates, switches
./deploy/stack rollback    # the release before, from the images still there
```

Migrations only go forwards. `rollback` changes the application and leaves the database as it is,
then lists the migrations the old release does not know. Most migrations only add, and the old code
does not mind. If it does, go forward again, or restore the backup `update` made just before, losing
what was written since.

A release from before the job queue leaves its jobs waiting in `queue.jobs`: they carry nothing, and
the next release that knows them goes through them.

To build elsewhere, run `./deploy/stack compose build` there, copy the images with
`docker save … | ssh … docker load` with the same `IMAGE_TAG` and `COMPOSE_PROJECT_NAME`, and run
`./deploy/stack update --no-build`. The web image only works for the addresses it was built with.

## Backups

The `backup` container saves the database and the photos once a day at `BACKUP_HOUR` (UTC), into an
encrypted [restic](https://restic.net) repository in `DATA_DIR/backups/restic`, and keeps nothing
older than 35 days. It is unhealthy when the last good one is more than a day old: watch for that.

A backup on the same machine is not one. Copy that directory to another machine, at least daily, in a
way that also deletes there what was deleted here, for example `rsync -a --delete` pulled from the
other side.

```bash
./deploy/stack backup              # now
./deploy/stack snapshots           # what there is; runs are tagged run-<date>
./deploy/stack restore             # the newest
./deploy/stack restore run-20260101T030000Z
```

### What was erased stays erased

A restore would bring back the accounts and photos people deleted after the backup. So the database
notes every erasure as it happens (which row, which columns, never the values), and those notes are
copied out every quarter of an hour. `restore` applies them over the restored database before
opening the service, and stops with the service closed if one cannot be applied.

The notes come from the current database, if it can still be read, and from the newest copies in the
repository. `restore` ends by checking that the contact keys open what was restored.

**If the machine is lost**, on the new one: clone the repository, copy `deploy/.env`, the secrets
directory and the newest copy of the backup repository you have (not an older one: erasures made
after its last copy of the notes are not in it), and run `./deploy/stack restore`. Do not run
`update` first: it would back up an empty database, which `restore` would then take as the newest
(name a run if you did). A snapshot of the whole disk restored by your provider is also a backup: run
`./deploy/stack restore` over it, with the current copy of the repository in place.

Try a restore before you need it, and then from time to time: on another machine, with the same
secrets and a copy of the repository. It holds real people, and the restored application would write
to them: set `MAIL_TRANSPORT=sink`, leave FCM unconfigured and replace the two `vapid_*` secrets with
new ones (delete them and run `./deploy/stack secrets`) before you do.

## Looking at it

```bash
./deploy/stack status
./deploy/stack compose logs -f api
curl -s http://127.0.0.1:8082/health
```

Logs rotate and carry no personal data. Each container has a memory limit, set in
[`compose.yaml`](./compose.yaml): 512 MB for the database, 768 MB for the API, which re-encodes
photos in processes of its own, 384 MB for the web and 384 MB for the backups.
