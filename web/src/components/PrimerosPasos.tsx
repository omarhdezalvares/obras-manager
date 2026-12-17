import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Persona, UsuarioAdmin } from "../lib/types";
import { Card } from "./ui";

// Recorrido de bienvenida para el Administrador de una empresa nueva. Cada paso se marca solo con
// los datos reales; la tarjeta desaparece al completarlos o al ocultarla (por usuario, en este navegador).
export function PrimerosPasos({ obras }: { obras: number | undefined }) {
  const { usuario } = useAuth();
  const clave = `primeros-pasos-oculto:${usuario?.id}`;
  const [oculto, setOculto] = useState(() => localStorage.getItem(clave) === "1");
  const activo = usuario?.rol === "Administrador" && !oculto;
  const personas = useQuery({ queryKey: ["personas"], queryFn: () => api.get<Persona[]>("/personas").then((r) => r.data), enabled: activo });
  const usuarios = useQuery({ queryKey: ["usuarios"], queryFn: () => api.get<UsuarioAdmin[]>("/usuarios").then((r) => r.data), enabled: activo });
  if (!activo || obras === undefined || personas.isLoading || usuarios.isLoading) return null;

  const pasos = [
    { hecho: obras > 0, titulo: "Crea tu primera obra", detalle: "Con su cliente, presupuesto y responsable.", to: "/obras", accion: "Crear obra" },
    { hecho: (personas.data?.length ?? 0) > 0, titulo: "Da de alta a tu equipo", detalle: "Las personas que van a obra: con ellas se registra la asistencia.", to: "/personas", accion: "Agregar personas" },
    { hecho: (usuarios.data?.length ?? 0) > 1, titulo: "Invita a quien te ayuda", detalle: "Un supervisor o alguien de finanzas, cada quien con su correo.", to: "/seguridad", accion: "Invitar" },
  ];
  const hechos = pasos.filter((p) => p.hecho).length;
  if (hechos === pasos.length) return null;

  function ocultar() {
    localStorage.setItem(clave, "1");
    setOculto(true);
  }

  return (
    <Card>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-ink">Primeros pasos</h2>
          <p className="text-xs text-ink-soft">
            {hechos} de {pasos.length} listos · con esto ya puedes llevar tu primera obra en Bitácora.
          </p>
        </div>
        <button type="button" onClick={ocultar} className="-mr-2 -mt-1 shrink-0 rounded px-2 py-1.5 text-xs text-ink-soft underline hover:text-ink">
          Ocultar
        </button>
      </div>
      <ol className="space-y-3">
        {pasos.map((p, i) => (
          <li key={p.to} className="flex items-start gap-3">
            <span
              aria-hidden
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${p.hecho ? "bg-ok text-white" : "border border-line text-ink-soft"}`}
            >
              {p.hecho ? "✓" : i + 1}
            </span>
            {/* En movil el enlace va debajo del texto para no dejarlo en una columna angosta. */}
            <div className="min-w-0 flex-1 sm:flex sm:items-start sm:justify-between sm:gap-3">
              <div className="min-w-0">
                <p className={`text-sm font-medium ${p.hecho ? "text-ink-soft line-through" : "text-ink"}`}>
                  {p.titulo}
                  <span className="sr-only">{p.hecho ? " (listo)" : " (pendiente)"}</span>
                </p>
                {!p.hecho && <p className="text-xs text-ink-soft">{p.detalle}</p>}
              </div>
              {!p.hecho && (
                <Link to={p.to} className="mt-1 inline-block shrink-0 text-sm font-medium text-accent sm:mt-0">
                  {p.accion}
                </Link>
              )}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}
