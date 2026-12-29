#!/usr/bin/env bash
# Checks a built runtime image (specs/033-tenant-projects-not-forks.md
# § Verification): it holds no dev package, and it boots. Needs Docker and curl.
#
#   docker build -t agent-image . && scripts/check-image.sh agent-image
set -euo pipefail

image=${1:?usage: check-image.sh <image>}
root=$(cd "$(dirname "$0")/.." && pwd)
name=agent-image-check-$$
config=$(mktemp -d)

cleanup() {
  docker rm -f "$name-app" "$name-db" "$name-size" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
  rm -rf "$config"
}
trap cleanup EXIT

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

in_image() {
  docker run --rm --entrypoint sh "$image" -c "$1"
}

# Runs a command every second until it succeeds, for up to a minute.
wait_for() {
  for _ in $(seq 60); do
    if "$@" >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  return 1
}

docker create --name "$name-size" "$image" >/dev/null
echo "image, uncompressed: $(($(docker export "$name-size" | wc -c) / 1024 / 1024)) MB"
in_image 'echo "node_modules: $(du -sm node_modules | cut -f1) MB, $(ls node_modules/.pnpm | wc -l) entries in .pnpm"'

# --- no dev package ----------------------------------------------------------
# Every depth is searched: pnpm can leave a package that nothing links any more
# in node_modules/.pnpm. Every devDependency is refused except those a runtime
# package depends on too; a new one of those fails here until it is added.
also_runtime=' yaml '
dev_packages=$(in_image "node -p 'Object.keys(require(\"/app/package.json\").devDependencies).join(\" \")'")
[ -n "$dev_packages" ] || fail 'package.json names no devDependencies'
paths=$(in_image "find /app/node_modules -path '*/node_modules/*'")
holds() {
  grep -q "/node_modules/$1\$" <<<"$paths"
}

# The search must find what is there, or finding nothing would prove nothing.
holds fastify || fail 'fastify, a runtime package, was not found'

found=''
for package in $dev_packages; do
  if [[ $also_runtime != *" $package "* ]] && holds "$package"; then found="$found $package"; fi
done
[ -z "$found" ] || fail "dev packages in the image:$found"
echo 'ok: no dev package'

# --- boots -------------------------------------------------------------------
in_image 'ffmpeg -version >/dev/null' || fail 'ffmpeg does not run'
echo 'ok: ffmpeg runs'

# A plugin that imports the bare `manychat-ai-agent` stops the boot unless the
# link in node_modules resolves (specs/036).
plugin=agent-plugin-example-crm
cp "$root"/test/fixtures/config/* "$config"
echo "{\"plugins\":[\"$plugin\"]}" >"$config/plugins.json"
chmod -R a+rX "$config"

docker network create "$name" >/dev/null
docker run -d --name "$name-db" --network "$name" \
  -e POSTGRES_USER=agent -e POSTGRES_PASSWORD=agent -e POSTGRES_DB=agent \
  postgres:19-alpine >/dev/null
# Over TCP: the server that runs the image's own setup listens on the socket only.
wait_for docker exec "$name-db" pg_isready -h 127.0.0.1 -U agent || fail 'Postgres did not start'

docker run -d --name "$name-app" --network "$name" -p 127.0.0.1::3000 \
  -e AGENT_MODEL=mock:demo \
  -e PUBLIC_BASE_URL=https://ci.example.com \
  -e MANYCHAT_SHARED_SECRET=ci-secret-ci-secret-ci-secret-xx \
  -e DATABASE_URL="postgres://agent:agent@$name-db:5432/agent" \
  -v "$config:/app/config:ro" \
  -v "$root/test/fixtures/plugins/$plugin:/app/node_modules/$plugin:ro" \
  "$image" >/dev/null

# Asked for on each try: a container that stopped has no port.
get() {
  curl -fsS "http://$(docker port "$name-app" 3000/tcp)$1"
}
if ! wait_for get /health; then
  docker logs "$name-app" >&2
  fail 'the image did not answer /health'
fi
health=$(get /health) || fail 'the image stopped answering /health'
echo "ok: /health answers $health"
ready=$(get /ready) || fail 'the image did not answer /ready'
echo "ok: /ready answers $ready"

docker logs "$name-app" 2>&1 | grep 'migrations applied' >/dev/null || fail 'no migration was applied'
echo 'ok: migrations applied'
