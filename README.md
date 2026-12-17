<p align="center">
  <img src="apps/mobile/assets/icon.png" width="96" alt="ordo" />
</p>

<h1 align="center">ordo</h1>

<p align="center">A bookmark manager. Save a link, read the article, and keep it.</p>

## The app

Download the Android app from [Releases](https://github.com/axoletlabs/ordo/releases) and sign in. New installs use [ordo Cloud](https://ordo-cloud.axolet.com). You can also run the server yourself and point the app at it (next section).

The app sends anonymous daily counts to ordo Cloud: an install ID plus the number of opens, timeouts, server errors, and sign-in failures for the day. Nothing else: no account, email, device name, server URL, app version, platform, or hosting mode, and a server you host does not receive these counts. [docs/telemetry.md](docs/telemetry.md) has the exact payload.

A diagnostics report is built on the device and leaves it only when you save, copy or share one. [docs/diagnostics.md](docs/diagnostics.md) explains how to record one and what it can contain.

## The server (self-hosting)

Optional. You keep it online, updated, and backed up. Axolet does not operate a server you host.

**The short version.** You need a Linux or macOS machine with Node.js 22.13 or newer. The database is SQLite, a single file; if pnpm is missing, the installer offers to install it.

```bash
curl -fsSL https://ordo.axolet.com/install | bash
```

The latest release is downloaded into `~/ordo` and checked against its checksum. A short wizard then asks for the **port**, **who may create accounts**, whether sign-ups need an **email code**, your **mail (SMTP)** settings, and the **network** (localhost, LAN, or behind a proxy). Nothing is written until you confirm the summary. It then writes a complete, documented `apps/server/.env` with generated secrets, installs dependencies, builds, and creates the database.

Start it and check that it answers:

```bash
cd ~/ordo/apps/server && NODE_ENV=production pnpm start
curl http://localhost:3000/api/server/info
```

**Everything else is in the guide.** [docs/SERVER-SETUP.md](docs/SERVER-SETUP.md) walks through each wizard question, keeping it running with systemd, HTTPS behind nginx or Caddy, updating, backups, changing settings, uninstalling, and troubleshooting. It opens with a ready-made prompt you can paste into an AI agent to do the whole setup for you.

Day to day:

```bash
cd ~/ordo && ./scripts/deploy-server update                       # update: .env, database, backups and avatars stay
curl -fsSL https://ordo.axolet.com/install | bash -s -- uninstall # uninstall; it asks first
```

## Point the app at your server

On the sign-in screen, choose **Use your own server**, agree that you run it, and enter the URL. You can switch later under Settings → Hosting. Switching signs you out, and libraries are not copied between ordo Cloud and a server you run.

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

## Docs

- [Server setup guide](docs/SERVER-SETUP.md): install, every wizard question, systemd, HTTPS, backups, troubleshooting, and a prompt for an AI agent
- [Telemetry](docs/telemetry.md): exactly what the app reports to ordo Cloud, and what it never does
- [Diagnostics](docs/diagnostics.md): how to record and share a diagnostics report, and what it can contain

## Reporting security issues

Please report privately through [GitHub security advisories](https://github.com/axoletlabs/ordo/security/advisories/new) rather than opening a public issue.

## License

[AGPL-3.0](LICENSE)
