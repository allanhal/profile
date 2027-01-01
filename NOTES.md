# NOTES

## Workflow (user-mandated)
- After every change: run tests, commit, push, and `pnpm ship` (deploy to homelab).

## Project
- Portfolio site, served from homelab (Docker: nginx web + node checker + cloudflared tunnel) behind Cloudflare.
- Deploy target: `DEPLOY_HOST` in untracked `.env` (never hardcode in repo).
- Tests: `pnpm test` (node --test). Build: `pnpm build`.

## Recent work (Dec 31 2026)
- Rewrote git history: single-author (allanhal), removed stale contributors graph source; local backup bundle at /tmp/profile-backup-20261231.bundle, local branches backup/local-*.
- checker.mjs: stale-while-revalidate status cache (15 min TTL), manual redirects with SSRF-safe target policy (https-only off-loopback, no private IPs, max 5 hops).
- nginx: CSP header (script-src 'self'), server_tokens off; index.js inline onclick handlers removed.
- deploy.sh: host from .env/arg/ssh-alias; Cloudflare steps skipped gracefully without creds.
- Footer mentions self-hosted homelab in Brazil.
- Pending: GitHub contributors graph still shows stale entries (API is clean); Support request may be needed.