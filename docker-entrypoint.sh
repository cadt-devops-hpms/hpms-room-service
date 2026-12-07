#!/bin/sh
# Migrations run before the app starts, on every deploy (guide §3.6).
set -e
./node_modules/.bin/prisma migrate deploy
exec node dist/main.js
