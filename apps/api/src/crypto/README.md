# Contact encryption

Phone numbers and email addresses that nobody else may read are encrypted in the
application with AES-256-GCM. Each value is stored as `iv || tag || ciphertext`
next to the version of the key that wrote it, and is authenticated together with
`table:rowId:column`: copied to another row or column, it does not decrypt.

## The key file

```json
{ "active": 2, "keys": { "1": "<base64>", "2": "<base64>" }, "digestKey": "<base64>" }
```

`CONTACT_KEYS_FILE` points to it. In production it is mandatory, mounted only in the
API, readable only by its owner (`0400`), and kept **apart from the database and its
backups**: a copy of the database alone reveals nothing. Without the file the data
cannot be recovered, so keep a copy in custody.

Development creates its own file on first use, and tests use throwaway keys.

## Commands

Run them with `CONTACT_KEYS_FILE` and `DATABASE_URL` set, in the environment or in
`.env`, after `pnpm build`: `pnpm contact-keys <command>`.

| Command            | What it does                                         |
| ------------------ | ---------------------------------------------------- |
| `init`             | Creates the file with version 1                      |
| `add-key`          | Adds a version and makes it active                   |
| `rotate`           | Encrypts again, in batches, what uses older versions |
| `verify`           | Reads every encrypted value and lists what fails     |
| `retire <version>` | Removes a version that no row uses                   |

`rotate` and `retire` write to the administration log.

## Rotating

1. `add-key`, update the custody copy, and restart the API.
2. `rotate`. It can be interrupted and run again; it ends with `0 left`.
3. **Keep the old key 35 more days**, as long as database backups live.
4. `retire <version>`, update the custody copy, and restart the API.

`digestKey` never rotates on its own: the hashes that find an address would have to
be computed again.

## Restore drill

Restore the database backup, take the key file from custody and run `verify`. It
exits with an error if any value cannot be read with those keys.
