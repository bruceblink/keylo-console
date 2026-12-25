-- 仅由 PostgreSQL 镜像在新卷上运行。业务应用、迁移所有者和任务引擎相互隔离。
\getenv app_password APP_DB_PASSWORD
\getenv owner_password OWNER_DB_PASSWORD
\getenv hatchet_password HATCHET_DB_PASSWORD
CREATE ROLE likanug_console_owner LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD :'owner_password';
CREATE ROLE likanug_console_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD :'app_password';
CREATE DATABASE likanug_console OWNER likanug_console_owner;
REVOKE ALL ON DATABASE likanug_console FROM PUBLIC;
GRANT CONNECT ON DATABASE likanug_console TO likanug_console_app;
SELECT length(:'hatchet_password') > 0 AS lite \gset
\if :lite
CREATE ROLE hatchet LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD :'hatchet_password';
CREATE DATABASE hatchet OWNER hatchet;
REVOKE ALL ON DATABASE hatchet FROM PUBLIC;
\endif
\connect likanug_console
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO likanug_console_app;
ALTER DEFAULT PRIVILEGES FOR ROLE likanug_console_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO likanug_console_app;
ALTER DEFAULT PRIVILEGES FOR ROLE likanug_console_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO likanug_console_app;
