-- Initialize isolated non-privileged runtime role (no DDL, no BYPASSRLS)
-- and dedicated Hatchet database so workflow engine never shares OLTP schema.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'keylo_console_app') THEN
    CREATE ROLE keylo_console_app LOGIN PASSWORD 'keylo_console_app_dev' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  -- 初始化连接使用 POSTGRES_DB，带连字符的库名须作为完整标识符引用。
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO keylo_console_app', current_database());
END
$$;

GRANT USAGE ON SCHEMA public TO keylo_console_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO keylo_console_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO keylo_console_app;

SELECT 'CREATE DATABASE hatchet'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'hatchet')\gexec
