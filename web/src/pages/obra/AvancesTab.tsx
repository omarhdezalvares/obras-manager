import { FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiErrorMessage } from "../../lib/api";
import { Avance } from "../../lib/types";
import { Button, Card, EmptyState, Input, Label, Pill, Textarea, filaLista, lista } from "../../components/ui";
import { EvidenceUploader } from "../../components/EvidenceUploader";
import { fechaCorta, hoyLocal } from "../../lib/fechas";

function descargarBlob(data: BlobPart, tipo: string, nombreArchivo: string): void {
  const url = URL.createObjectURL(new Blob([data], { type: tipo }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// La lista crece con los meses: se muestran las mas recientes y el resto a peticion.
const POR_PAGINA = 5;

export function AvancesTab({
  obraId,
  obraNombre,
  puedeOperar,
  esAdmin,
  registrarAlAbrir,
}: {
  obraId: string;
  obraNombre: string;
  puedeOperar: boolean;
  esAdmin: boolean;
  registrarAlAbrir?: boolean;
}) {
  const qc = useQueryClient();
  const [fecha, setFecha] = useState(hoyLocal());
  const [visibles, setVisibles] = useState(POR_PAGINA);
  const [descripcion, setDescripcion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ultimoId, setUltimoId] = useState<string | null>(null);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [mostrarForm, setMostrarForm] = useState(!!registrarAlAbrir);
  const [descarga, setDescarga] = useState<keyof typeof DESCARGAS | null>(null);
  const alternar = (tipo: keyof typeof DESCARGAS) => setDescarga((d) => (d === tipo ? null : tipo));

  const query = useQuery({
    queryKey: ["avances", obraId],
    queryFn: () => api.get<Avance[]>(`/obras/${obraId}/avances`).then((r) => r.data),
  });

  const mutation = useMutation({
    mutationFn: () => api.post(`/obras/${obraId}/avances`, { fecha, descripcion }),
    onSuccess: (res) => {
      setDescripcion("");
      setFecha(hoyLocal());
      setUltimoId(res.data.id);
      qc.invalidateQueries({ queryKey: ["avances", obraId] });
    },
    onError: (err) => setError(apiErrorMessage(err)),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    mutation.mutate();
  }


  // Historial primero; capturar y el PDF se abren desde el encabezado.
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-ink">Evidencias</h2>
        <div className="flex flex-wrap gap-2">
          {puedeOperar && (
            <Button onClick={() => setMostrarForm((v) => !v)}>{mostrarForm ? "Cancelar" : "+ Registrar evidencia"}</Button>
          )}
          {esAdmin && (
            <Button variant="secondary" onClick={() => alternar("pdf")}>
              {descarga === "pdf" ? "Cerrar reporte" : "Descargar reporte PDF"}
            </Button>
          )}
          <Button variant="secondary" onClick={() => alternar("zip")}>
            {descarga === "zip" ? "Cerrar descarga" : "Descargar fotos"}
          </Button>
        </div>
      </div>

      {puedeOperar && (mostrarForm || ultimoId) && (
        <Card>
          <h2 className="mb-1 font-semibold text-ink">Registrar evidencia</h2>
          <p className="mb-3 text-xs text-ink-soft">
            Selecciona la fecha y describe lo realizado. Se vincula automaticamente con las personas que registraron
            asistencia ese dia en esta obra.
          </p>
          <form onSubmit={onSubmit} className="space-y-3">
            <div className="max-w-[200px]">
              <Label>Fecha</Label>
              <Input type="date" max={hoyLocal()} value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </div>
            <Textarea
              required
              rows={3}
              placeholder="Que se hizo ese dia..."
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
            />
            {error && <p className="text-sm text-crit">{error}</p>}
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? "Guardando…" : "Guardar evidencia"}
            </Button>
          </form>
          {ultimoId && (
            <div className="mt-3 border-t border-black/10 pt-3">
              <p className="mb-2 text-xs text-ink-soft">Adjunta fotos de la evidencia recien guardada:</p>
              <EvidenceUploader entidadTipo="avance" entidadId={ultimoId} />
            </div>
          )}
        </Card>
      )}

      {descarga && (descarga === "zip" || esAdmin) && <DescargaCard key={descarga} obraId={obraId} obraNombre={obraNombre} tipo={descarga} />}

      <div>
        {query.data?.length === 0 && <EmptyState>Aun no hay evidencias registradas en esta obra.</EmptyState>}
        <div className={lista} data-evidencias>
          {query.data?.slice(0, visibles).map((a) =>
            editandoId === a.id ? (
              <EditarEvidenciaCard
                key={a.id}
                obraId={obraId}
                avance={a}
                onDone={() => setEditandoId(null)}
              />
            ) : (
              <div key={a.id} className={filaLista}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-ink-soft">{fechaCorta(a.fecha)}</p>
                    <p className="text-sm text-ink">{a.descripcion}</p>
                    {a.avancePersonas.length > 0 && (
                      <p className="mt-1 text-xs text-ink-soft">
                        Presentes: {a.avancePersonas.map((ap) => ap.persona.nombreCompleto).join(", ")}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {a.incompleto && <Pill tone="warn">Sin fotos</Pill>}
                    {puedeOperar && (
                      <button
                        type="button"
                        onClick={() => setEditandoId(a.id)}
                        className="min-h-[44px] rounded-md px-3 text-sm text-accent hover:bg-accent-soft"
                      >
                        Editar
                      </button>
                    )}
                  </div>
                </div>
                <div className="mt-2">
                  <EvidenceUploader entidadTipo="avance" entidadId={a.id} compact />
                </div>
              </div>
            )
          )}
        </div>
        {(query.data?.length ?? 0) > visibles && (
          <div className="mt-3 flex justify-center">
            <Button variant="secondary" onClick={() => setVisibles((v) => v + POR_PAGINA)}>
              Ver {Math.min(POR_PAGINA, query.data!.length - visibles)} {query.data!.length - visibles === 1 ? "evidencia" : "evidencias"} más (quedan {query.data!.length - visibles})
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function EditarEvidenciaCard({ obraId, avance, onDone }: { obraId: string; avance: Avance; onDone: () => void }) {
  const qc = useQueryClient();
  const [fecha, setFecha] = useState(avance.fecha.slice(0, 10));
  const [descripcion, setDescripcion] = useState(avance.descripcion);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => api.patch(`/obras/${obraId}/avances/${avance.id}`, { fecha, descripcion }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["avances", obraId] });
      onDone();
    },
    onError: (err) => setError(apiErrorMessage(err)),
  });

  return (
    <Card className="border-accent/40">
      <div className="max-w-[200px]">
        <Label>Fecha</Label>
        <Input type="date" max={hoyLocal()} value={fecha} onChange={(e) => setFecha(e.target.value)} />
      </div>
      <div className="mt-3">
        <Label>Descripcion</Label>
        <Textarea required rows={3} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
      </div>
      {error && <p className="mt-2 text-sm text-crit">{error}</p>}
      <div className="mt-3 flex gap-2">
        <Button disabled={mutation.isPending} onClick={() => mutation.mutate()}>
          {mutation.isPending ? "Guardando…" : "Guardar cambios"}
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancelar
        </Button>
      </div>
    </Card>
  );
}

const DESCARGAS = {
  pdf: {
    ruta: "reporte-pdf",
    mime: "application/pdf",
    archivo: "evidencias",
    titulo: "Reporte de evidencias para el cliente",
    texto:
      "Genera un PDF con formato profesional: encabezado de la obra y las evidencias dia por dia con su descripcion y fotos, listo para enviarlo al cliente. Filtra por fecha o dejalo vacio para incluir todo el historial.",
    boton: "Descargar reporte PDF",
  },
  zip: {
    ruta: "fotos.zip",
    mime: "application/zip",
    archivo: "fotos",
    titulo: "Descargar fotos originales",
    texto:
      "Descarga las fotos en un .zip, en una carpeta por fecha. Si la obra tiene muchas fotos, elige un rango de fechas (por ejemplo, un mes a la vez).",
    boton: "Descargar fotos (.zip)",
  },
} as const;

function DescargaCard({ obraId, obraNombre, tipo }: { obraId: string; obraNombre: string; tipo: keyof typeof DESCARGAS }) {
  const d = DESCARGAS[tipo];
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [generando, setGenerando] = useState(false);

  async function descargar() {
    setError(null);
    setGenerando(true);
    try {
      const res = await api.get(`/obras/${obraId}/avances/${d.ruta}`, {
        params: { desde: desde || undefined, hasta: hasta || undefined },
        responseType: "blob",
      });
      const ext = tipo === "pdf" ? "pdf" : "zip";
      descargarBlob(res.data, d.mime, `${d.archivo}-${obraNombre.replace(/[^a-z0-9]+/gi, "-")}-${hoyLocal()}.${ext}`);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setGenerando(false);
    }
  }

  return (
    <Card>
      <h2 className="mb-1 font-semibold text-ink">{d.titulo}</h2>
      <p className="mb-3 text-xs text-ink-soft">{d.texto}</p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div>
          <Label>Desde</Label>
          <Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} max={hasta || undefined} />
        </div>
        <div>
          <Label>Hasta</Label>
          <Input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} min={desde || undefined} />
        </div>
      </div>
      {error && <p className="mt-2 text-sm text-crit">{error}</p>}
      <Button variant="secondary" className="mt-3" onClick={descargar} disabled={generando}>
        {generando ? "Generando…" : d.boton}
      </Button>
    </Card>
  );
}
