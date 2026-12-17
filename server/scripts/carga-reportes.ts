// Crea (o borra) una empresa "Prueba de carga" con una obra grande para medir PDF, Excel y ZIP en Vercel.
// Solo para staging: se niega a correr contra el schema public o el bucket de produccion.
// Uso:
//   CARGA_PASSWORD=... npx tsx scripts/carga-reportes.ts --crear --fotos <carpeta con .jpg> [--dias 180] [--personas 20] [--fotos-por-avance 3]
//   npx tsx scripts/carga-reportes.ts --borrar
// Las fotos se suben una vez y muchas evidencias apuntan al mismo archivo: el PDF y el ZIP las
// descargan una por evidencia igual que con fotos distintas, sin llenar el bucket.
import "dotenv/config";
import fs from "fs";
import path from "path";
import { v4 as uuid } from "uuid";
import { prisma } from "../src/lib/prisma";
import { env } from "../src/env";
import { crearEmpresa } from "../src/lib/empresa";
import { hashPassword } from "../src/lib/password";
import { nuevaKey, urlDeSubida, borrar } from "../src/lib/storage";

const EMAIL = "carga@bitacora.test";
const args = process.argv.slice(2);
const opcion = (nombre: string, def: number) => {
  const i = args.indexOf(nombre);
  return i >= 0 ? Number(args[i + 1]) : def;
};

function asegurarStaging() {
  const schema = new URL(process.env.DATABASE_URL ?? "").searchParams.get("schema") ?? "public";
  if (schema === "public") throw new Error("DATABASE_URL apunta al schema public (produccion): usa ?schema=preview");
  if (env.storageBucket === "evidencias") throw new Error("STORAGE_BUCKET es el bucket de produccion: usa evidencias-preview");
  console.log(`schema=${schema} bucket=${env.storageBucket}`);
}

async function subir(archivo: string, tenantId: string): Promise<string> {
  const key = nuevaKey(tenantId, "image/jpeg");
  const res = await fetch(await urlDeSubida(key), { method: "PUT", headers: { "content-type": "image/jpeg" }, body: fs.readFileSync(archivo) });
  if (!res.ok) throw new Error(`No se pudo subir ${archivo}: ${res.status} ${await res.text()}`);
  return key;
}

async function crear() {
  const password = process.env.CARGA_PASSWORD;
  if (!password) throw new Error("Falta CARGA_PASSWORD");
  const iFotos = args.indexOf("--fotos");
  if (iFotos < 0) throw new Error("Falta --fotos <carpeta>");
  const carpeta = args[iFotos + 1];
  const archivos = fs.readdirSync(carpeta).filter((f) => /\.jpe?g$/i.test(f)).map((f) => path.join(carpeta, f));
  if (archivos.length === 0) throw new Error(`No hay .jpg en ${carpeta}`);
  const dias = opcion("--dias", 180);
  const nPersonas = opcion("--personas", 20);
  const fotosPorAvance = opcion("--fotos-por-avance", 3);

  if (await prisma.usuario.findUnique({ where: { email: EMAIL } })) throw new Error(`${EMAIL} ya existe: corre --borrar primero`);
  const admin = await crearEmpresa({ empresa: "Prueba de carga", email: EMAIL, passwordHash: await hashPassword(password) });
  const tenantId = admin.tenantId;
  await prisma.tenant.update({ where: { id: tenantId }, data: { plan: "piloto", vigenteHasta: null } });

  const personas = Array.from({ length: nPersonas }, (_, i) => ({ id: uuid(), tenantId, nombreCompleto: `Trabajador ${i + 1}`, puesto: "Oficial", costoDiario: 600 }));
  await prisma.persona.createMany({ data: personas });

  const inicio = new Date();
  inicio.setUTCHours(0, 0, 0, 0);
  inicio.setUTCDate(inicio.getUTCDate() - dias);
  const obra = await prisma.obra.create({
    data: { tenantId, nombre: "Torre de carga", cliente: "Cliente de prueba", estado: "en_ejecucion", fechaInicio: inicio, presupuestoAutorizado: 5_000_000, responsableId: personas[0].id },
  });
  const partida = await prisma.partidaPresupuestal.create({
    data: { tenantId, obraId: obra.id, codigo: "GEN", nombre: "General", presupuestoInicial: 5_000_000, presupuestoActualizado: 5_000_000 },
  });
  await prisma.obraPersona.createMany({ data: personas.map((p) => ({ tenantId, obraId: obra.id, personaId: p.id })) });

  const keys = [];
  for (const archivo of archivos) keys.push(await subir(archivo, tenantId));
  const tamanos = archivos.map((a) => fs.statSync(a).size);

  const asistencias = [], transacciones = [], avances = [], avancePersonas = [], evidencias = [];
  let foto = 0;
  for (let d = 0; d < dias; d++) {
    const fecha = new Date(inicio.getTime() + d * 86_400_000);
    const avanceId = uuid();
    avances.push({ id: avanceId, tenantId, obraId: obra.id, fecha, descripcion: `Avance del dia ${d + 1}: colado, cimbra y acero en el nivel ${1 + (d % 12)}.`, registradoPor: admin.id });
    for (const p of personas) {
      const asistenciaId = uuid();
      asistencias.push({ id: asistenciaId, tenantId, obraId: obra.id, personaId: p.id, fecha, horaLlegada: "08:00", registradoPor: admin.id });
      transacciones.push({ tenantId, obraId: obra.id, partidaId: partida.id, tipo: "costo_mano_obra", monto: 600, personaId: p.id, asistenciaId, registradoPor: admin.id });
      avancePersonas.push({ avanceId, personaId: p.id, asistenciaId });
    }
    for (let f = 0; f < fotosPorAvance; f++, foto++) {
      const i = foto % keys.length;
      evidencias.push({ tenantId, entidadTipo: "avance", entidadId: avanceId, bucket: env.storageBucket, objectKey: keys[i], tipoMime: "image/jpeg", tamanoBytes: tamanos[i], subidaPor: admin.id });
    }
  }
  await prisma.asistencia.createMany({ data: asistencias });
  await prisma.transaccion.createMany({ data: transacciones });
  await prisma.avance.createMany({ data: avances });
  await prisma.avancePersona.createMany({ data: avancePersonas });
  await prisma.evidencia.createMany({ data: evidencias });
  console.log(`Creado: obra ${obra.id}, ${dias} avances, ${asistencias.length} asistencias, ${evidencias.length} fotos (${keys.length} archivos)`);
}

async function borrarTodo() {
  const usuario = await prisma.usuario.findUnique({ where: { email: EMAIL } });
  if (!usuario) return console.log("No hay empresa de prueba de carga");
  const tenantId = usuario.tenantId;
  const keys = [...new Set((await prisma.evidencia.findMany({ where: { tenantId }, select: { objectKey: true } })).map((e) => e.objectKey))];
  const avanceIds = (await prisma.avance.findMany({ where: { tenantId }, select: { id: true } })).map((a) => a.id);
  const usuarioIds = (await prisma.usuario.findMany({ where: { tenantId }, select: { id: true } })).map((u) => u.id);
  // Hijos antes que padres; todo o nada.
  await prisma.$transaction([
    prisma.avancePersona.deleteMany({ where: { avanceId: { in: avanceIds } } }),
    prisma.evidencia.deleteMany({ where: { tenantId } }),
    prisma.transaccion.deleteMany({ where: { tenantId } }),
    prisma.asistencia.deleteMany({ where: { tenantId } }),
    prisma.avance.deleteMany({ where: { tenantId } }),
    prisma.obraPersona.deleteMany({ where: { tenantId } }),
    prisma.notificacion.deleteMany({ where: { tenantId } }),
    prisma.auditLog.deleteMany({ where: { tenantId } }),
    prisma.partidaPresupuestal.deleteMany({ where: { tenantId } }),
    prisma.obra.deleteMany({ where: { tenantId } }),
    prisma.refreshToken.deleteMany({ where: { usuarioId: { in: usuarioIds } } }),
    prisma.tokenPassword.deleteMany({ where: { usuarioId: { in: usuarioIds } } }),
    prisma.usuario.deleteMany({ where: { tenantId } }),
    prisma.persona.deleteMany({ where: { tenantId } }),
    prisma.material.deleteMany({ where: { tenantId } }),
    prisma.rol.deleteMany({ where: { tenantId } }),
    prisma.tenant.delete({ where: { id: tenantId } }),
  ]);
  await borrar(keys);
  console.log(`Borrada la empresa de prueba y ${keys.length} archivos`);
}

asegurarStaging();
(args.includes("--borrar") ? borrarTodo() : args.includes("--crear") ? crear() : Promise.reject(new Error("Usa --crear o --borrar")))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
