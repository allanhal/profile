#!/usr/bin/env bash
set -euo pipefail

# Deployment target comes from the untracked .env (DEPLOY_HOST=...), an
# argument, or the "server" ssh alias -- never hardcoded in the repo.
if [[ -z "${DEPLOY_HOST:-}" && -f "$(dirname "$0")/.env" ]]; then
  DEPLOY_HOST="$(sed -n 's/^DEPLOY_HOST=//p' "$(dirname "$0")/.env" | tail -1)"
fi
host="${1:-${DEPLOY_HOST:-server}}"
cd "$(dirname "$0")"
revision="$(git rev-parse --short HEAD)"
if [[ -n "$(git status --porcelain)" ]]; then
  revision="${revision}-dirty"
fi

cloudflare_ready() {
  python3 - <<'EOF'
import sys
sys.path.insert(0, '.')
try:
    from cache import settings
    s = settings()
    sys.exit(0 if s.get('CLOUDFLARE_ZONE_ID') and s.get('CLOUDFLARE_API_TOKEN') else 1)
except Exception:
    sys.exit(1)
EOF
}

if cloudflare_ready; then
  python3 cache.py check
else
  echo "No Cloudflare credentials in .env; skipping cache check/purge."
fi

COPYFILE_DISABLE=1 tar --no-xattrs -czf - --exclude='.DS_Store' --exclude='._*' \
  index.html index.css index.js logo3d.js data.json images vendor Dockerfile nginx.conf compose.yaml .dockerignore checker.mjs build.mjs |
  ssh -o BatchMode=yes "$host" 'mkdir -p ~/profile && tar xzf - -C ~/profile'

ssh -o BatchMode=yes "$host" "cd ~/profile && GIT_COMMIT='$revision' docker compose up -d --build web && docker compose restart checker"
ssh -o BatchMode=yes "$host" 'set -e; cd ~/profile; port=$(sed -n "s/^PORT=//p" .env 2>/dev/null || true); port=${port:-3082}; for i in $(seq 1 30); do if wget -qO- "http://127.0.0.1:$port/version.txt"; then exit 0; fi; sleep 1; done; exit 1'
if cloudflare_ready; then
  python3 cache.py purge
fi
