/* Install telemetry is removed. The app no longer sends install pings, so the
   install ids and daily usage counts are dropped. Accounts, bookmarks and the
   rest of the schema are untouched. The day table goes first: it references
   the install table. */
DROP TABLE IF EXISTS "AppInstallDay";
DROP TABLE IF EXISTS "AppInstall";
