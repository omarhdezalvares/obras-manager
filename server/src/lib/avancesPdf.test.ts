import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { folioReporte, reducirFoto, resumenPeriodo } from "./avancesPdf";

test("folio: RE + fecha de emision local + 4 primeros caracteres de la obra", () => {
  assert.equal(folioReporte("26be431c-7a53-450f", new Date(2026, 9, 22, 23, 30)), "RE-20261022-26BE");
});

test("resumen: dias con registro, dias-hombre, fotos (solo imagenes) y personas distintas", () => {
  const r = resumenPeriodo(
    [
      { fecha: new Date(2026, 9, 17), fotos: [] },
      { fecha: new Date(2026, 9, 18), fotos: [{ tipoMime: "image/jpeg" }, { tipoMime: "image/png" }, { tipoMime: "application/pdf" }] },
      { fecha: new Date(2026, 9, 18), fotos: [{ tipoMime: "image/jpeg" }] },
    ],
    [{ personaId: "a" }, { personaId: "b" }, { personaId: "a" }]
  );
  assert.deepEqual(r, { dias: 2, diasHombre: 3, fotos: 3, personas: 2 });
});

test("resumen vacio", () => {
  assert.deepEqual(resumenPeriodo([], []), { dias: 0, diasHombre: 0, fotos: 0, personas: 0 });
});

test("reducirFoto: una foto de celular queda en JPEG de 800 px como maximo", async () => {
  const original = await sharp({ create: { width: 4032, height: 3024, channels: 3, background: "#7a7a7a" } }).png().toBuffer();
  const reducida = await reducirFoto(original);
  assert.ok(reducida);
  const meta = await sharp(reducida).metadata();
  assert.equal(meta.format, "jpeg");
  assert.equal(meta.width, 800);
  assert.equal(meta.height, 600);
});

test("reducirFoto: un archivo danado da null en lugar de romper el reporte", async () => {
  assert.equal(await reducirFoto(Buffer.from("no es una imagen")), null);
});
