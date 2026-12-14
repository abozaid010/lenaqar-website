#!/usr/bin/env bash
# After `npm run build`: collects what production needs into release/ (nothing else is sent to the server).
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

rm -rf release
mkdir -p release
cp -R .next/standalone release/app
cp -R .next/static release/app/.next/static
# Guides + project snapshot are read from process.cwd()/content at runtime.
rm -rf release/app/public release/app/content
cp -R public content release/app/
# Next copies the build's env file, private keys included, into the package. It must never leave this machine.
rm -rf release/app/.env* release/app/.next/cache
cp Dockerfile .deploy/hostinger-lenaqar-deploy.sh .deploy/docker-compose.lenaqar.yml release/
for file in app/server.js app/.next/BUILD_ID app/content/guides; do
  [ -e "release/$file" ] || { echo "ERROR the package has no $file"; exit 1; }
done
du -sh release
