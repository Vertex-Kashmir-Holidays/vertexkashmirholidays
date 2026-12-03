-- Limited database login for the running app: read/write rows, nothing else.
-- Migrations keep using the owner login (they create and alter tables).
-- Safe to re-run. Refuses any database except the one named in -v target:
--
--   psql "<owner url>/vertex_dev" -v ON_ERROR_STOP=1 -v target=vertex_dev -f scripts/vertex-app-grants.sql
--
SELECT current_database() = :'target' AND current_database() IN ('vertex', 'vertex_dev') AS ok \gset
\if :ok
BEGIN;
-- Explicit, so it still works if CONNECT is later revoked from PUBLIC.
GRANT CONNECT ON DATABASE :"target" TO vertex_app;
GRANT USAGE ON SCHEMA public TO vertex_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO vertex_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO vertex_app;
-- Migration history is not the app's business.
REVOKE ALL ON TABLE public._prisma_migrations FROM vertex_app;
-- Tables created by future migrations (run as this same owner login).
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO vertex_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO vertex_app;
COMMIT;
\else
\warn 'Refusing: connected database is not the target (vertex or vertex_dev).'
\endif
