// Respaldo y restauracion de los archivos del bucket (fotos, logos). La base se respalda aparte con pg_dump.
// Uso:
//   npx tsx scripts/respaldo-archivos.ts --bajar <carpeta>   baja todo STORAGE_BUCKET y verifica tamanos
//   npx tsx scripts/respaldo-archivos.ts --subir <carpeta>   sube la carpeta a STORAGE_BUCKET (lo crea si falta)
// Restaurar a un bucket nuevo y luego apuntar STORAGE_BUCKET a el evita pisar archivos que si existen.
import "dotenv/config";
import fs from "fs";
import path from "path";
import { env } from "../src/env";
import { descargar, urlDeSubida, EXTENSION_POR_MIME } from "../src/lib/storage";

type Item = { name: string; id: string | null; metadata: { size: number } | null };

const MIME_POR_EXTENSION = Object.fromEntries(Object.entries(EXTENSION_POR_MIME).map(([mime, ext]) => [ext, mime]));

async function listar(prefijo = ""): Promise<{ key: string; size: number }[]> {
  const archivos: { key: string; size: number }[] = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await fetch(`${env.supabaseUrl}/storage/v1/object/list/${env.storageBucket}`, {
      method: "POST",
      headers: { authorization: `Bearer ${env.supabaseServiceKey}`, apikey: env.supabaseServiceKey, "content-type": "application/json" },
      body: JSON.stringify({ prefix: prefijo, limit: 1000, offset, sortBy: { column: "name", order: "asc" } }),
    });
    if (!res.ok) {
      const texto = await res.text();
      // El bucket se crea con la primera subida: si aun no existe, no hay archivos que respaldar.
      if (!prefijo && /bucket not found/i.test(texto)) return [];
      throw new Error(`No se pudo listar ${prefijo || "/"}: ${res.status} ${texto}`);
    }
    const items = (await res.json()) as Item[];
    for (const it of items) {
      const key = prefijo ? `${prefijo}/${it.name}` : it.name;
      // Las carpetas vienen sin id; las keys son <tenantId>/<uuid>.<ext>, pero se recorre a cualquier profundidad.
      if (it.id === null) archivos.push(...(await listar(key)));
      else archivos.push({ key, size: it.metadata?.size ?? 0 });
    }
    if (items.length < 1000) return archivos;
  }
}

function archivosLocales(dir: string, base = dir): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? archivosLocales(p, base) : [path.relative(base, p).split(path.sep).join("/")];
  });
}

async function bajar(dir: string) {
  const lista = await listar();
  let bytes = 0;
  for (const { key, size } of lista) {
    const datos = await descargar(key);
    if (!datos) throw new Error(`No se pudo bajar ${key}`);
    if (datos.length !== size) throw new Error(`${key}: se bajaron ${datos.length} bytes, el bucket dice ${size}`);
    fs.mkdirSync(path.join(dir, path.dirname(key)), { recursive: true });
    fs.writeFileSync(path.join(dir, key), datos);
    bytes += size;
  }
  console.log(`${env.storageBucket}: ${lista.length} archivos, ${(bytes / 1024 / 1024).toFixed(1)} MB en ${dir}`);
}

async function subir(dir: string) {
  const keys = archivosLocales(dir);
  for (const key of keys) {
    const mime = MIME_POR_EXTENSION[path.extname(key).toLowerCase()] ?? "application/octet-stream";
    const res = await fetch(await urlDeSubida(key), { method: "PUT", headers: { "content-type": mime }, body: fs.readFileSync(path.join(dir, key)) });
    if (!res.ok) throw new Error(`No se pudo subir ${key}: ${res.status} ${await res.text()}`);
  }
  // Verifica contra lo que el bucket dice tener, no contra lo que creemos haber subido.
  const enBucket = new Map((await listar()).map((a) => [a.key, a.size]));
  const faltan = keys.filter((k) => enBucket.get(k) !== fs.statSync(path.join(dir, k)).size);
  if (faltan.length) throw new Error(`No coinciden ${faltan.length} archivos, p. ej. ${faltan[0]}`);
  console.log(`${env.storageBucket}: ${keys.length} archivos restaurados y verificados`);
}

const [modo, dir] = process.argv.slice(2);
(modo === "--bajar" && dir ? bajar(dir) : modo === "--subir" && dir ? subir(dir) : Promise.reject(new Error("Usa --bajar <carpeta> o --subir <carpeta>")))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  });
