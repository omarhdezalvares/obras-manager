# Respaldos de Bitácora

Supabase está en plan **Free**, que no incluye respaldos automáticos. Mientras tanto, el workflow
[`.github/workflows/respaldo.yml`](../.github/workflows/respaldo.yml) hace un respaldo propio todos los días a las 03:00 (hora de CDMX):

1. `pg_dump` del schema `public` (la base de producción; `preview` y `dev` no se respaldan).
2. **Restauración de prueba** en un Postgres 17 desechable dentro del runner. Compara las filas tabla por tabla contra el origen y revisa que las migraciones estén al día. Si algo no cuadra, el job falla y GitHub manda correo.
3. Descarga todos los archivos del bucket `evidencias` y verifica el tamaño de cada uno.
4. Cifra todo con AES-256 y lo guarda como artefacto del run por **30 días**.

En un PR que toque el respaldo corre un simulacro con la base de demo, sin secretos y sin tocar producción.

## Secretos (GitHub → Settings → Secrets and variables → Actions)

| Secreto | Valor |
|---|---|
| `RESPALDO_DATABASE_URL` | URL del pooler en modo sesión (puerto **5432**) **sin** `?schema=` ni `?pgbouncer=`: `postgresql://postgres.<ref>:<password>@aws-0-us-east-2.pooler.supabase.com:5432/postgres` |
| `RESPALDO_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `RESPALDO_SERVICE_KEY` | La service key (`sb_secret_...`) |
| `RESPALDO_CLAVE` | Contraseña larga y aleatoria para cifrar. **Guárdala también fuera de GitHub**: sin ella los respaldos no se pueden abrir. |

Sin secretos, la corrida diaria falla a propósito: un respaldo que no corre no debe pasar desapercibido.

## Restaurar

1. GitHub → Actions → Respaldo → el run del día → descargar el artefacto y descomprimir el `.zip`.
2. Descifrar (en Git Bash, macOS o Linux):
   ```bash
   openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in respaldo-AAAA-MM-DD.tgz.enc -pass pass:'<RESPALDO_CLAVE>' | tar -xzf -
   ```
   Queda `respaldo/base.dump` y `respaldo/archivos/`.
3. **Base:** restaurar en una base **nueva** (un proyecto nuevo de Supabase o un Postgres 17 local), nunca encima de producción. El respaldo se restaura en el schema `public` de esa base:
   ```bash
   pg_restore --list respaldo/base.dump | grep -v ' SCHEMA - public ' > indice.txt
   pg_restore --dbname="<url de la base nueva>" --no-owner --no-privileges --exit-on-error --use-list=indice.txt respaldo/base.dump
   ```
   La primera línea salta el `CREATE SCHEMA public`, que ya existe en cualquier base nueva.
   Necesita `pg_restore` 17 o más nuevo.
4. **Archivos:** desde `server/`, con `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` y `STORAGE_BUCKET=<bucket nuevo>`:
   ```bash
   npx tsx scripts/respaldo-archivos.ts --subir ../respaldo/archivos
   ```
   Crea el bucket si no existe y verifica cada archivo. Luego apuntar `STORAGE_BUCKET` de la app a ese bucket.

## Opciones de Supabase según el plan

| Opción | Costo | Qué da | Qué no da |
|---|---|---|---|
| **Free + este workflow** (hoy) | $0 | Respaldo diario de base y archivos, restauración probada cada día, 30 días de historial | Se puede perder hasta un día de datos; restaurar es manual |
| **Pro** | 25 USD/mes | Respaldos diarios automáticos de la base, 7 días, restaurables desde el panel | No incluye los archivos del bucket; restaurar regresa **todo el proyecto** (también `preview`) y deja la app sin servicio mientras tanto |
| **Pro + PITR** | ~25 + 100 USD/mes (+ cómputo Small ~15 USD) | Restaurar a cualquier segundo de los últimos 7 días | Tampoco incluye archivos |

Aun con Pro conviene seguir corriendo este workflow para los archivos, porque los respaldos de Supabase no los incluyen.
