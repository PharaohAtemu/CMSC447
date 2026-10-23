#!/bin/sh
# Runs once, on first initialization of an empty MySQL data volume.
#
# Creates the API's runtime account with data-only privileges. It cannot
# CREATE/ALTER/DROP anything; schema changes go through the owner account
# (MYSQL_USER) via the `migrate` service. The schema-level grant also covers
# tables that migrations create later.
#
# Passwords must not contain a single quote (') or backslash (\), and should
# be URL-safe because compose interpolates them into DATABASE_URL.
set -e

mysql -uroot -p"${MYSQL_ROOT_PASSWORD}" <<SQL
CREATE USER IF NOT EXISTS '${MYSQL_APP_USER}'@'%' IDENTIFIED BY '${MYSQL_APP_PASSWORD}';
GRANT SELECT, INSERT, UPDATE, DELETE ON \`${MYSQL_DATABASE}\`.* TO '${MYSQL_APP_USER}'@'%';
FLUSH PRIVILEGES;
SQL
