// Una sola fecha (vigenteHasta) decide el estado de la empresa; se calcula en cada peticion, sin tareas programadas.
export type Plan = "trial" | "basico" | "profesional" | "empresa" | "piloto";
export type EstadoCuenta = "prueba" | "activa" | "gracia" | "solo_lectura" | "suspendida";

export const DIAS_PRUEBA = 14;
export const DIAS_GRACIA = 7;
const DIA_MS = 86_400_000;

const GB = 1024 ** 3;
type Limites = { obras: number; usuarios: number; almacenamientoBytes: number };

// Empresa: 200 GB y mas bajo acuerdo (se sube el plan a mano, p. ej. a piloto).
const LIMITES: Record<Plan, Limites> = {
  trial: { obras: 3, usuarios: 10, almacenamientoBytes: 10 * GB },
  basico: { obras: 3, usuarios: 10, almacenamientoBytes: 10 * GB },
  profesional: { obras: 10, usuarios: 30, almacenamientoBytes: 50 * GB },
  empresa: { obras: Infinity, usuarios: Infinity, almacenamientoBytes: 200 * GB },
  piloto: { obras: Infinity, usuarios: Infinity, almacenamientoBytes: Infinity },
};

export function limitesDe(plan: string): Limites {
  return LIMITES[plan as Plan] ?? LIMITES.trial;
}

export function finDeGracia(vigenteHasta: Date): Date {
  return new Date(vigenteHasta.getTime() + DIAS_GRACIA * DIA_MS);
}

export function estadoCuenta(t: { plan: string; vigenteHasta: Date | null; activo: boolean }, ahora = new Date()): EstadoCuenta {
  if (!t.activo) return "suspendida";
  if (t.plan === "piloto") return "activa";
  if (!t.vigenteHasta) return "solo_lectura";
  if (ahora <= t.vigenteHasta) return t.plan === "trial" ? "prueba" : "activa";
  if (ahora <= finDeGracia(t.vigenteHasta)) return "gracia";
  return "solo_lectura";
}

export function finDePrueba(desde = new Date()): Date {
  return new Date(desde.getTime() + DIAS_PRUEBA * DIA_MS);
}
