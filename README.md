<p align="center">
  <img src="apps/mobile/assets/icon.png" width="96" alt="ordo" />
</p>

<h1 align="center">ordo</h1>

<p align="center">A bookmark manager. Save a link, read the article, and keep it.</p>

## The app

Download the Android app from [Releases](https://github.com/axoletlabs/ordo/releases) and sign in. New installs use [ordo Cloud](https://ordo-cloud.axolet.com). You can also run the server yourself and point the app at it (next section).

The app has no install telemetry: it sends no install ID and no counts of opens, timeouts, server errors, or sign-in failures, to ordo Cloud or to a server you host.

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
- [Diagnostics](docs/diagnostics.md): how to record and share a diagnostics report, and what it can contain

## Releasing

main is the only branch. A release is a tag on main; pushes never publish anything.

```bash
pnpm ship preview   # next Ordo Preview (vX.Y.Z-preview.N): builds, publishes, deploys the preview backend, updates the site
pnpm ship stable    # the line being previewed as Ordo (vX.Y.Z): same, to production
pnpm ship preview --ota   # also push the JS to Ordo Preview installs whose native layer matches; skip for big releases
```

The command drafts the notes from the commits since the last release, tags, pushes, waits for CI, and verifies the published release. It needs `gh` signed in and, for the deploy and website steps, a `scripts/ship.local.json` (never committed) with the commands for each app.

## Reporting security issues

Please report privately through [GitHub security advisories](https://github.com/axoletlabs/ordo/security/advisories/new) rather than opening a public issue.

## License

[AGPL-3.0](LICENSE)
