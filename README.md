<p align="center">
  <img src="apps/mobile/assets/icon.png" width="96" alt="ordo" />
</p>

<h1 align="center">ordo</h1>

<p align="center">A bookmark manager. Save a link, read the article, and keep it.</p>

## App

Download the Android app from [Releases](https://github.com/axoletlabs/ordo/releases) and sign in. New installs use [ordo Cloud](https://ordo-cloud.axolet.com); you can also point the app at a server you run (below).

## Server

Optional. You keep it online, updated, and backed up. Axolet does not operate a server you host.

You need Node.js 22.13 or newer on a Linux or macOS machine. The database is SQLite (a file), the web server is built in, and if pnpm is missing the installer offers to install it.

```bash
curl -fsSL https://ordo.axolet.com/install | bash
```

The latest release is downloaded into `~/ordo` (set `ORDO_DIR` for another folder, `--release v0.1.0` for a specific version, `--pre` for pre-releases) and checked against its checksum. A short wizard then asks for the **port**, **who may create accounts**, **sign-up email codes**, **mail (SMTP)** and **network** (localhost, LAN, or behind a proxy). Arrow keys move, enter selects, and nothing is written until you confirm the summary. It then writes a complete, documented `apps/server/.env` with generated secrets, installs dependencies, builds, and creates the database. Add `--yes` plus any flag from `./scripts/deploy-server --help` to skip the questions.

Start it in that terminal and check that it answers:

```bash
cd ~/ordo/apps/server && NODE_ENV=production pnpm start
curl http://localhost:3000/api/server/info
```

To keep it running, use systemd. `deploy/systemd-ordo.service.example` is a ready unit:

```bash
sudo cp deploy/systemd-ordo.service.example /etc/systemd/system/ordo.service   # edit User and the paths
sudo systemctl daemon-reload && sudo systemctl enable --now ordo
```

For anything internet-facing, put nginx or Caddy in front; both terminate TLS (examples in `deploy/`):

```
ordo.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

Behind a proxy, `TRUST_PROXY=1` must be set in `apps/server/.env` so rate limiting sees real visitor addresses; the wizard's "a proxy is in front" answer does this.

### Update

From the install folder. `.env`, secrets, the database, backups and avatars stay; a running server is stopped, migrated and started again.

```bash
cd ~/ordo
./scripts/deploy-server update
```

### Backups

Keep copies of exactly two things: `apps/server/prisma/ordo.db` (the database) and `apps/server/.env` (the settings and secrets). Restore both together and run `./scripts/deploy-server` once; it applies any pending migrations, including to an older database file. Updates also snapshot the database next to it before migrating.

### Uninstall

Stops the server and removes `~/ordo`, database included. It asks first; `--yes` skips the question.

```bash
curl -fsSL https://ordo.axolet.com/install | bash -s -- uninstall
```

### Settings

Edit `apps/server/.env` (every key is listed in `apps/server/.env.example`) and restart, or re-run `./scripts/deploy-server install` and answer the questions again. `./scripts/deploy-server --help` lists every flag.

## Point the app at your server

On the sign-in screen, choose **Use your own server**, agree that you run it, and enter the URL. You can switch later under Settings → Hosting. Switching signs you out. Libraries are not copied between ordo Cloud and a server you run.

## Privacy

The app sends anonymous daily counts to ordo Cloud: a random install ID and, for the day, the number of opens, timeouts, server errors and sign-in failures. Nothing else: no account, email, device name, server URL, app version, platform or hosting mode. A server you host does not receive these counts. A diagnostics report is built on the device and leaves it only when you save, copy or share one.

## Development

To run from source you need Node.js 22.13+ and [pnpm](https://pnpm.io) 11:

```bash
pnpm install
pnpm --filter @ordo/shared build
pnpm --filter @ordo/mobile start

# Backend (also generate the Prisma client first):
pnpm --filter @ordo/server db:generate
pnpm --filter @ordo/server dev
```

```
packages/shared   API contract
apps/server       NestJS, Prisma, SQLite
apps/mobile       Expo app
```

## Reporting security issues

Please report privately through [GitHub security advisories](https://github.com/axoletlabs/ordo/security/advisories/new) rather than opening a public issue.

## License

[AGPL-3.0](LICENSE)
