#!/bin/sh
# Runs once, on first start of an empty data volume.
# Creates the test database used by TEST_DATABASE_URL.
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-SQL
	CREATE DATABASE ${POSTGRES_DB}_test OWNER "$POSTGRES_USER";
SQL
