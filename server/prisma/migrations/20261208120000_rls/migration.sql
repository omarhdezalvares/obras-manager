-- Cierra la API REST publica de Supabase (anon/authenticated): RLS sin politicas = sin acceso.
-- Prisma conecta como dueno de las tablas (postgres) y la service key ignora RLS, asi que la app no cambia.
-- Las tablas nuevas deben llevar su propio ALTER TABLE ... ENABLE ROW LEVEL SECURITY.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = current_schema() LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;
