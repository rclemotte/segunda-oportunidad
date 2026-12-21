'use client';

import { useMemo, useState, useTransition } from 'react';
import { Mail, Send } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { htmlRecordatorio, type Destinatario, type Segmento } from '@/lib/recordatorio';
import { enviarPrueba, enviarRecordatorio } from './actions';

export function FormRecordatorio({
  segmento,
  cantidad,
  asuntoInicial,
  mensajeInicial,
  vistaPrevia,
  ejemplo,
}: {
  segmento: Segmento;
  cantidad: number;
  asuntoInicial: string;
  mensajeInicial: string;
  vistaPrevia: string;
  ejemplo: Destinatario;
}) {
  const [asunto, setAsunto] = useState(asuntoInicial);
  const [mensaje, setMensaje] = useState(mensajeInicial);
  const [resultado, setResultado] = useState<{ ok?: string; error?: string } | null>(null);
  const [pendiente, start] = useTransition();
  const html = useMemo(() => (mensaje === mensajeInicial ? vistaPrevia : htmlRecordatorio(ejemplo, mensaje, segmento)), [mensaje, mensajeInicial, vistaPrevia, ejemplo, segmento]);

  function prueba() {
    setResultado(null);
    start(async () => setResultado(await enviarPrueba(segmento, asunto, mensaje)));
  }
  function enviar() {
    if (!confirm(`¿Mandar el recordatorio a ${cantidad} ${cantidad === 1 ? 'vendedor' : 'vendedores'}? Les llega por email y a la campanita.`)) return;
    setResultado(null);
    start(async () => setResultado(await enviarRecordatorio(segmento, asunto, mensaje)));
  }

  return (
    <section className="grid gap-5 lg:grid-cols-2">
      <div className="tarjeta space-y-4 p-5">
        <h2 className="text-lg font-extrabold text-tinta">Mensaje</h2>
        <label className="block">
          <span className="etiqueta-campo">Asunto del email</span>
          <input className="campo" value={asunto} maxLength={120} onChange={(e) => setAsunto(e.target.value)} />
        </label>
        <label className="block">
          <span className="etiqueta-campo">Texto (el saludo con su nombre y el párrafo de su tienda se agregan solos)</span>
          <textarea className="campo h-48 py-3 leading-relaxed" value={mensaje} maxLength={2000} onChange={(e) => setMensaje(e.target.value)} />
        </label>
        {resultado?.ok && <Aviso tipo="ok">{resultado.ok}</Aviso>}
        {resultado?.error && <Aviso tipo="error">{resultado.error}</Aviso>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secundario" disabled={pendiente} onClick={prueba}>
            <Mail className="h-4 w-4" /> Enviarme una prueba
          </button>
          <button type="button" className="btn-primario" disabled={pendiente || cantidad === 0} onClick={enviar}>
            <Send className="h-4 w-4" /> {pendiente ? 'Enviando…' : `Enviar a ${cantidad} ${cantidad === 1 ? 'vendedor' : 'vendedores'}`}
          </button>
        </div>
      </div>
      <div className="tarjeta space-y-2 p-5">
        <h2 className="text-lg font-extrabold text-tinta">Así le llega a {ejemplo.alias}</h2>
        <iframe title="Vista previa del email" srcDoc={html} className="h-[640px] w-full rounded-2xl border border-violeta-100 bg-white" />
      </div>
    </section>
  );
}
