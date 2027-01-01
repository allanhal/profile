# NOTES

## Workflow (user-mandated)
- After every change: run tests, commit, push, and `pnpm ship` (deploy to homelab).

## Project
- Portfolio site, served from homelab (Docker: nginx web + node checker + cloudflared tunnel) behind Cloudflare.
- Deploy target: `DEPLOY_HOST` in untracked `.env` (never hardcode in repo).
- Tests: `pnpm test` (node --test). Build: `pnpm build`.