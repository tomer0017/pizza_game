# Running the live server

For whoever keeps the game online. Everything here is done from a development computer with SSH access; nothing has to
be edited on the server by hand except its settings.

## What is where

| On the server | What it is |
| --- | --- |
| `/home/<user>/htdocs/<domain>/current` | Link to the release that is live |
| `/home/<user>/htdocs/<domain>/releases/<commit>` | The last five releases: one server file, the built client, checksums |
| `/etc/<user>/server.env` | Settings, readable by root and the service only |
| `<user>.service` | The game server, on a local port, restarted by systemd if it ever stops |
| `<user>-backup.timer` | The nightly backup |
| `<user>-health.timer` | Asks the server every minute whether it still answers, and restarts it when it does not |
| `/var/backups/<user>` | Backups of the last 14 days, readable by PostgreSQL's user only |
| `/etc/nginx/sites-enabled/<domain>.conf` | Web server configuration; the hosting panel holds the same text as its template |

The name of the site's user is also the name of the service and of the database. PostgreSQL recognises that user by
itself, so there is no database password anywhere.

## Set up

```bash
cp infrastructure/deploy.env.example infrastructure/deploy.env    # address of the server, domain, user, port
infrastructure/provision.sh
```

It can be run again at any time and changes this project only. It first saves the web server configuration and the
panel's database to `/root/backups`, and at the end compares the answer and the certificate of every other site, and
the start time of every other service, with what they were before. It stops if installing PostgreSQL would touch any
package that is already there.

## Deploy

```bash
infrastructure/deploy.sh            # the pushed state of main
infrastructure/deploy.sh v1.0.0     # or any commit, tag or branch that is pushed
```

1. Builds the commit in a clean folder and runs types, lint and rule tests on it.
2. Uploads it and checks every file against its checksum.
3. Backs up the database and restores the backup on trial.
4. Moves the link and restarts the service. Running games are saved, and players are back in them within seconds.
5. Asks the live address for everything a player needs: page, files, headers, certificate, API, and a game between two
   guests. If anything is wrong, the previous release comes back by itself.

GitHub Actions runs all tests on every push, but does not deploy: that would need a key to the server stored at GitHub.

## Go back

```bash
infrastructure/rollback.sh                 # what is there
infrastructure/rollback.sh 0123456789ab    # takes seconds
```

The database stays as it is. Migrations only add things, so an older release works with a newer database.

## Settings

`/etc/<user>/server.env` starts with everything filled in except two groups. After a change:
`systemctl restart <user>`.

| Setting | Effect |
| --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Both filled in: the button "Google" appears. Redirect address at Google: `https://<domain>/api/auth/google/callback` |
| `SMTP_URL`, `MAIL_FROM` | Both filled in: signing in by email appears |
| `LOG_LEVEL` | `info`; `debug` for more |

## Look at it

```bash
node infrastructure/verify.mjs https://<domain>             # everything a player depends on, in seconds
infrastructure/check-live.sh                                # real browsers play a whole game, in minutes
curl https://<domain>/api/health                            # alive, and which version
curl https://<domain>/api/ready                             # with its database
ssh root@<server> journalctl -u <user> -n 100 -o cat        # the log, one JSON object per line
ssh root@<server> systemctl status <user> <user>-backup.timer
```

The game's own log holds no names, addresses, cookies or tokens. The web server keeps its usual access log with IP
addresses in `/home/<user>/logs/nginx`; the hosting panel rotates it.

## Backups

Every night the whole database is written to one file, and that file is restored into a trial database before it counts
as a backup. To bring one back:

```bash
systemctl stop <user>
sudo -u postgres pg_restore --clean --if-exists --no-owner --role=<user> --dbname=<user> /var/backups/<user>/<file>.dump
systemctl start <user>
```

The backups are on the same server as the database. A copy somewhere else protects against losing the server itself;
that is not set up.

## When something is wrong

| What you see | Look here |
| --- | --- |
| "The oven is warming up" for more than a few seconds | `journalctl -u <user> -n 50`: the service does not start |
| `/api/ready` answers 503 | `systemctl status postgresql` |
| The server restarted by itself | `journalctl -u <user>-health`: it did not answer. `journalctl -u <user>`: it stopped |
| Everybody gets "too many requests" | `TRUSTED_PROXIES` must be `1`, or all players look like one |
| The page works, but games do not connect | The `/socket` part of the web server configuration |
| A new version made it worse | `infrastructure/rollback.sh` |
