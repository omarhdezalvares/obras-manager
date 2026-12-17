import { HttpError } from "../middleware/auth";
import { prisma } from "./prisma";
import { limitesDe } from "./plan";

// Solo se revisa al crear o reactivar: lo que ya existe nunca se bloquea (p. ej. tras bajar de plan).
const obrasActivas = (tenantId: string) =>
  prisma.obra.count({ where: { tenantId, deletedAt: null, estado: { notIn: ["cerrada", "cancelada"] } } });
const usuariosActivos = (tenantId: string) => prisma.usuario.count({ where: { tenantId, deletedAt: null, activo: true } });

// SUM de Int puede pasar de 2^31: se pide como float8 para no desbordar.
const almacenamientoUsado = async (tenantId: string) => {
  const [r] = await prisma.$queryRaw<{ total: number }[]>`SELECT COALESCE(SUM("tamanoBytes"), 0)::float8 AS total FROM "Evidencia" WHERE "tenantId" = ${tenantId}`;
  return r.total;
};

export const OBRA_NO_CUENTA = ["cerrada", "cancelada"];

async function planDe(tenantId: string): Promise<string> {
  const t = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { plan: true } });
  return t.plan;
}

export async function uso(tenantId: string): Promise<{ obras: number; usuarios: number; almacenamientoBytes: number }> {
  const [obras, usuarios, almacenamientoBytes] = await Promise.all([obrasActivas(tenantId), usuariosActivos(tenantId), almacenamientoUsado(tenantId)]);
  return { obras, usuarios, almacenamientoBytes };
}

export async function assertCabeObra(tenantId: string): Promise<void> {
  const max = limitesDe(await planDe(tenantId)).obras;
  if ((await obrasActivas(tenantId)) >= max) throw new HttpError(403, `Tu plan permite ${max} obras activas. Sube de plan para agregar más.`);
}

export async function assertCabeUsuario(tenantId: string): Promise<void> {
  const max = limitesDe(await planDe(tenantId)).usuarios;
  if ((await usuariosActivos(tenantId)) >= max) throw new HttpError(403, `Tu plan permite ${max} usuarios. Sube de plan para agregar más.`);
}

// Lleno solo bloquea subir archivos nuevos; nada de lo ya guardado se borra.
export async function assertCabeArchivo(tenantId: string, bytes: number): Promise<void> {
  const max = limitesDe(await planDe(tenantId)).almacenamientoBytes;
  if (!Number.isFinite(max)) return;
  if ((await almacenamientoUsado(tenantId)) + bytes > max)
    throw new HttpError(403, `Tu plan incluye ${Math.round(max / 1024 ** 3)} GB de almacenamiento y ya está lleno. Sube de plan para subir más archivos.`);
}
