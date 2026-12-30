#!/bin/sh
# Container entry point. In a shop with no configuration, a secret is created once and kept on the data volume.
set -e
if [ -z "$JWT_SECRET" ] && [ "$TABLIYA_MODE" = "local" ]; then
  [ -s /data/jwt-secret ] || node -e "process.stdout.write(require('crypto').randomBytes(48).toString('hex'))" > /data/jwt-secret
  JWT_SECRET=$(cat /data/jwt-secret)
  export JWT_SECRET
fi
./node_modules/.bin/prisma migrate deploy
node dist/prisma/seed.js --if-empty
[ "$TABLIYA_MODE" = "local" ] && node dist/src/cli/banner.js
exec node --enable-source-maps dist/src/main.js
