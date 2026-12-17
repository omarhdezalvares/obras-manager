# Checklist para distribuir Bitácora como SaaS

> Seguimiento entre sesiones. Marca `[x]` al terminar un punto y anota la fecha/commit al lado.
> Antes de marcar algo, verifica en el código (no supongas). Creado: 2026-10-22.
>
> Orden sugerido: 🔴 Seguridad → 🔴 Infraestructura → 🔴 Onboarding → 🟠 Cobro → 🟡 → 🟢.

## 🔴 Bloqueantes (antes del primer cliente que paga)

### Seguridad y aislamiento entre clientes
- [x] `/uploads` es público (`server/src/index.ts`, `express.static`). Servir archivos con `requireAuth` y validar que la evidencia sea del tenant del usuario. (2026-10-22, `dd85713`: links firmados HMAC que caducan en 6–12 h, `server/src/lib/uploadUrl.ts`; solo los emiten rutas que ya validaron tenant/obra)
- [x] Secretos JWT tienen fallback de desarrollo (`server/src/env.ts`). Fallar al arrancar si faltan en producción. (2026-10-22, `dd85713`; en Vercel configurar `JWT_ACCESS_SECRET` y `JWT_REFRESH_SECRET`)
- [x] Login busca el email en todos los tenants (`auth.routes.ts`, `findFirst`) pero el email solo es único por tenant → si se repite entre empresas entra a la equivocada. Pedir tenant (slug/subdominio) o hacer el email único global. (2026-10-22, `dd85713`: email único global, migración `20261022120000_email_unico_global`)
- [x] Rate limiting en login, refresh y subida de archivos. (2026-10-28: contador en BD, tabla `RateLimit`, `server/src/middleware/rateLimit.ts`; login 10/15 min por IP+correo y 50 por IP, refresh 60/15 min, subidas 200/h por usuario; `trust proxy` activado)
- [x] Test automático de aislamiento: usuario del tenant A no puede leer/escribir datos del tenant B (cada módulo). (2026-10-28: `server/src/aislamiento.test.ts`; encontró y se corrigió `PATCH /api/personas/:id` sin filtro de tenant. Falta cubrir `POST /api/evidencias` multipart)

### Infraestructura (Vercel + Supabase)
- [ ] Proyectos Supabase separados: `bitacora-staging` y `bitacora-prod`. (el staging `blxdwluxnuazjwhtlcep` se canceló el 2026-11-25. Hoy hay un solo proyecto, `hyphclrmesbyqjxoidml` (us-east-2), con schemas `public` = producción, `preview` y `dev`. 2026-12-17: Omar decidió seguir así por ahora)
- [x] Migrar SQLite → Postgres de Supabase. (2026-10-29: provider `postgresql`, migración base `0_init`; local usa staging schema `dev`, tests schemas `test_*`, CI con Postgres 16. Falta prod y migrar datos del piloto) Prisma: `DATABASE_URL` al pooler (puerto 6543, `?pgbouncer=true&connection_limit=1`) y `directUrl` (5432) para migraciones. Rehacer migraciones para `postgresql`.
- [x] Archivos → Supabase Storage (bucket privado `evidencias`, se crea solo). (2026-10-29, rama `saas/storage`: `server/src/lib/storage.ts` vía API REST sin dependencias; subida directa del navegador en 2 pasos `POST /evidencias/subida` → PUT al bucket → `POST /evidencias`; igual para el logo. PDF/ZIP descargan del bucket. Se quitaron `multer`, `/uploads` y los links HMAC. CSP permite el origen de Supabase)
- [x] Adaptar Express a Vercel: exportar `app` desde una función (`api/index.ts`), `app.listen` solo en local, `web/` como build estático de Vite con rewrites de SPA y `/api/*` a la función. (2026-10-30; proyecto `bitacora`, preview verificado: login, subida directa al bucket, PDF, ZIP. `vercel.json` fija `framework: null` porque con un `Dockerfile` Vercel construye un contenedor; `.vercelignore` evita subir los `.env`)
- [x] Verificar duración de función con reportes PDF/Excel/ZIP grandes (`pdfkit`, `exceljs` y `archiver` son JS puro, compatibles). (2026-12-17, rama `saas/prueba-reportes`: medido en una preview con una obra de 180 días, 20 personas y 540 fotos de ~3 MB, `server/scripts/carga-reportes.ts`. Antes: PDF de 30 días = 266 MB, el de 90 días y el ZIP completo se cortaban, Excel de avances 13.5 s. Ahora: fotos del PDF reducidas a 800 px con `sharp` (PDF de 90 días = 6 MB en 38 s; tope 300 fotos ≈ 40 s), ZIP sin recomprimir y por rango de fechas con tope de 100 MB (Vercel cortó la entrega a ~128 s con el usuario bajando a 1-2 MB/s), Excel de avances 0.8 s y los demás Excel < 1.5 s. Pendiente si se piden obras completas: ZIP armado en el navegador con URLs firmadas)
- [x] Migrar los datos del piloto (Fly SQLite + `/data/uploads`) a Supabase. (2026-12-17: se decidió no migrarlo, decisión de Omar)
- [x] Backups: Supabase diario (plan Pro para PITR) + respaldo del bucket; restauración probada en staging. (2026-12-17, rama `saas/respaldos`: Supabase Free no tiene respaldos; workflow diario `respaldo.yml` con pg_dump de `public` + bucket, cifrado, 30 días, y restauración de prueba en cada corrida (filas por tabla + `prisma migrate status`). Restauración de archivos probada con `evidencias-preview` en un bucket temporal. Primera corrida real el 2026-12-17 (run 50134922314): 24 tablas restauradas idénticas, 0 archivos porque el bucket `evidencias` aún no existe, artefacto cifrado y descifrado con éxito. Guía y opciones de plan en `docs/RESPALDOS.md`)
- [ ] Previews de Vercel apuntando a Supabase staging, producción a prod. (previews listas 2026-10-30; faltan las variables de Production cuando exista el proyecto prod)
- [ ] Apagar Fly. (2026-12-17: el piloto no se migra, así que ya no hay que esperar a nada; los archivos de Fly ya solo viven en la rama `piloto`; se quitaron de dev el 2026-10-30)

### Onboarding
- [x] Registro self-service: crea tenant + admin + roles (hoy solo `seedProd.ts` a mano). (2026-10-30, rama `saas/registro`: `POST /api/auth/registro` + pantalla `/registro`, `server/src/lib/empresa.ts`; plan `trial`, 5 registros/h por IP)
  - [x] Verificación de correo antes de crear la empresa, confirmación y contraseña segura (8+, mayúscula, minúscula, número, símbolo; también en restablecer y alta por admin). (2026-10-30, rama `saas/registro-seguro`: `RegistroPendiente` 24 h + `POST /api/auth/verificar`, pantalla `/verificar`)
- [x] Recuperar contraseña por correo. (2026-10-30: `POST /api/auth/olvide` siempre 204, link de un solo uso de 1 h en tabla `TokenPassword` (solo hash), `/restablecer` cierra las sesiones abiertas)
- [x] Invitación de usuarios por correo. (2026-10-30: crear usuario sin contraseña en Seguridad envía link de 7 días; si vence, el usuario usa "¿Olvidaste tu contraseña?")
- [ ] Correo transaccional con Resend (dominio verificado, SPF/DKIM). (código listo, `server/src/lib/correo.ts` vía API REST; `RESEND_API_KEY` cargada en Preview; plantilla HTML de marca lista. Envío real probado en dev el 2026-10-30 (registro con verificación de correo). **Dominio pendiente hasta el paso a prod**: mientras tanto Resend solo entrega al correo del dueño de la cuenta (otros destinatarios → 403). Al tener dominio: verificar SPF/DKIM, cargar `CORREO_REMITENTE` y la key en Production. Sin key en producción los correos responden 503)

## 🟠 Necesario para cobrar
- [x] Planes y cobro con Stripe (2026-11-26, en dev): Checkout (tarjeta), suscripción con factura SPEI, Customer Portal, webhook que mueve `plan`/`vigenteHasta`. Probado en modo prueba en la preview `bitacora-cobro-prueba.vercel.app`: tarjeta 4242 y SPEI durante la prueba. Para producción: llaves reales, `npx tsx scripts/stripe-setup.ts --webhook-url https://<dominio>/api/facturacion/webhook` y variables en Vercel Production; falta probar una factura SPEI con monto > 0.
- [x] Límites por plan: obras activas, usuarios y almacenamiento (`server/src/lib/plan.ts` y `limites.ts`). Almacenamiento (acordado con Omar, 2026-12-17): Básico y prueba 10 GB, Profesional 50 GB, Empresa 200 GB y más bajo acuerdo, piloto sin límite. Aviso al 80 % en la franja de cuenta; al 100 % solo se bloquean subidas nuevas y no se borra nada. Rama `saas/limite-almacenamiento`.
- [x] Trial y suspensión automática (en dev): 14 días de prueba, 7 de gracia, luego solo lectura; `Tenant.activo=false` suspende en cada petición.
- [x] Facturación CFDI (si se vende en México). Omar la cubre a mano fuera de la app (decisión de Omar, 2026-12-17).
- [x] Panel super-admin (2026-11-26, rama `saas/super-admin`): tablero de clientes, ficha con pago manual, cambio de plan, suspender/reactivar, giro y canal; tendencias por giro, canal y plan. Registro pide giro y "¿cómo te enteraste?". Para usarlo en un entorno: `SUPERADMIN_EMAILS` en Vercel y `SUPERADMIN_PASSWORD=... npx tsx scripts/crear-superadmin.ts --email <correo>` contra esa base. Pendiente: soporte (entrar como la empresa) quedó fuera. 2026-12-17: activo en producción, con `SUPERADMIN_EMAILS` en Production y la cuenta de Omar creada en `public`.

## 🟡 Operación
- [ ] Monitoreo de errores (Sentry) y logs estructurados (hoy `console.log`).
- [ ] Monitoreo de disponibilidad y alertas.
- [x] CI (no hay `.github/`): build + tests en cada push. Agregar script `test` en `server/package.json` (hay `*.test.ts` sin script). (2026-10-28: `.github/workflows/ci.yml`, `npm test` en server)
- [ ] Entorno de staging separado de producción.
- [ ] Dominio propio (no `*.fly.dev`), opcionalmente subdominio por cliente.
- [ ] Exportar todos los datos de una empresa y borrarla al terminar el contrato.

## 🟢 Legal y comercial
- [ ] Términos y condiciones, aviso de privacidad (LFPDPPP), SLA. (2026-11-26, rama `saas/legal`: borradores en `/terminos` y `/privacidad` (`web/src/pages/Legal.tsx`), casilla obligatoria en el registro; el Tenant guarda `terminosVersion` y `terminosAceptadosAt`. Falta: revisión de un abogado, correo con dominio propio. SLA no se ofrece por ahora)
- [x] Landing pública con precios y registro. (2026-10-30, rama `saas/landing`: `web/src/pages/Landing.tsx` en `/` sin sesión, login movido a `/entrar`; precios preliminares del plan de negocios 3.3. Pendiente: que la prueba de 14 días y los límites por plan existan de verdad con Stripe)
  - [x] Landing con el idioma del giro: chat de obra en la portada, franja de giros, problemas que abren su pestaña de la demo. (2026-11-25, rama `saas/landing-giro`)
  - [ ] Número de WhatsApp: poner `VITE_WHATSAPP` en Vercel (solo dígitos con lada); sin él no aparece el botón del cierre.
  - [ ] Cita de Edgar: llenar `CITA` en `web/src/pages/Landing.tsx` con texto, nombre y cargo; mientras sea `null` no se muestra.
- [x] Recorrido de bienvenida en la app (crear primera obra, invitar equipo). (2026-12-17, rama `saas/bienvenida`: tarjeta "Primeros pasos" en el Dashboard para el Administrador, `web/src/components/PrimerosPasos.tsx`: crear obra, dar de alta personas, invitar un usuario. Cada paso se marca solo con los datos reales; se oculta al terminar o con "Ocultar". Probada en el navegador a 1280 y 390 px: sin errores ni desborde, "Ocultar" persiste al recargar)
- [ ] Canal de soporte y documentación de ayuda.

## Notas / decisiones
<!-- Anota aquí decisiones tomadas (p. ej. "se eligió Neon para Postgres", fecha). -->
- 2026-10-22: email de usuario único global (no se pide empresa al entrar).
- 2026-10-22: archivos con links firmados que caducan. 2026-10-29: reemplazado por URLs firmadas de Supabase Storage (6 h).
- 2026-10-28: hosting SaaS en **Vercel** (se deja Fly). Base de datos y archivos en **Supabase** (Postgres + Storage).
- 2026-10-28: correo transaccional con **Resend**; pagos con **Stripe** (tarjeta + OXXO).
- 2026-12-17: merge de dev a main (`6b5375a`). Producción ya tiene cobro con Stripe (sin llaves reales todavía), panel de super admin y legal; se aplicaron en `public` las migraciones `vigencia_plan`, `marketing_tenant` y `terminos`. Se sigue con un solo proyecto de Supabase.
