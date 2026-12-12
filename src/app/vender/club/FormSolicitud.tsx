'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Circle, Loader2, Send } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { solicitarClub } from './actions';

export type Requisitos = {
  plan_profesional?: boolean;
  fundadora?: boolean;
  identidad?: boolean;
  prendas_activas?: number;
  ventas_entregadas?: number;
  reclamos_abiertos?: number;
  suspendida?: boolean;
};

/** Pedido de entrada al Club: requisitos que se miden solos + datos comerciales + aceptación de condiciones */
export function FormSolicitud({ requisitos: r, inicial }: { requisitos: Requisitos; inicial: { ruc: string; razonSocial: string } }) {
  const [ruc, setRuc] = useState(inicial.ruc);
  const [razon, setRazon] = useState(inicial.razonSocial);
  const [mensaje, setMensaje] = useState('');
  const [acepta, setAcepta] = useState(false);
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const router = useRouter();

  const items: { ok: boolean; texto: string; obligatorio: boolean }[] = [
    { ok: !!r.plan_profesional, texto: r.fundadora ? 'Plan Profesional activo (Tienda Fundadora)' : 'Plan Profesional activo', obligatorio: true },
    { ok: !!r.identidad, texto: 'Identidad verificada (cédula y cuenta aprobadas)', obligatorio: true },
    { ok: (r.prendas_activas ?? 0) > 0, texto: `Inventario publicado (${r.prendas_activas ?? 0} productos)`, obligatorio: true },
    { ok: !r.suspendida, texto: 'Sin suspensiones', obligatorio: true },
    { ok: (r.ventas_entregadas ?? 0) > 0, texto: `Historial de entregas (${r.ventas_entregadas ?? 0} ventas entregadas)`, obligatorio: false },
    { ok: (r.reclamos_abiertos ?? 0) === 0, texto: (r.reclamos_abiertos ?? 0) === 0 ? 'Sin reclamos abiertos' : `${r.reclamos_abiertos} reclamos abiertos`, obligatorio: false },
  ];
  const listo = items.filter((i) => i.obligatorio).every((i) => i.ok);

  return (
    <section className="tarjeta space-y-4 p-5">
      <div>
        <h2 className="font-extrabold text-violeta">Pedir la entrada al Club</h2>
        <p className="text-[13px] text-carbon-500">El equipo de Pasamanos revisa cada tienda: precios competitivos, buena atención y entregas al día.</p>
      </div>
      <ul className="space-y-1.5 text-sm">
        {items.map((i) => (
          <li key={i.texto} className={`flex items-center gap-2 ${i.ok ? 'text-carbon' : i.obligatorio ? 'text-error' : 'text-carbon-500'}`}>
            {i.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-ok" /> : <Circle className="h-4 w-4 shrink-0" />}
            {i.texto}
            {!i.obligatorio && <span className="text-[11px] text-carbon-300">(lo mira el admin)</span>}
          </li>
        ))}
      </ul>
      <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
        <label>
          <span className="etiqueta-campo">RUC</span>
          <input className="campo" value={ruc} onChange={(e) => setRuc(e.target.value.replace(/[^\d-]/g, '').slice(0, 11))} placeholder="1234567-8" inputMode="numeric" />
        </label>
        <label>
          <span className="etiqueta-campo">Razón social o nombre comercial</span>
          <input className="campo" value={razon} onChange={(e) => setRazon(e.target.value.slice(0, 100))} placeholder="Mi Tienda S.A." />
        </label>
      </div>
      <label className="block">
        <span className="etiqueta-campo">¿Qué beneficio pensás ofrecer? (opcional)</span>
        <textarea className="campo min-h-[80px] py-3" value={mensaje} onChange={(e) => setMensaje(e.target.value.slice(0, 600))} placeholder="Por ejemplo: 10% para socios desde Gs. 200.000 y envío gratis en Asunción." />
      </label>
      <label className="flex items-start gap-3 text-[13px]">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-violeta" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} />
        <span>
          Acepto las{' '}
          <Link href="/club/condiciones" target="_blank" className="font-bold text-violeta underline">
            condiciones de Pasamanos Club para tiendas
          </Link>
          : los beneficios los pago yo, se descuentan de mis liquidaciones y respeto los que ya usaron mis compradores.
        </span>
      </label>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <button
        className="btn-primario w-full"
        disabled={pendiente || !listo || !acepta}
        onClick={() =>
          start(async () => {
            setError('');
            const res = await solicitarClub({ ruc, razonSocial: razon, mensaje, acepta });
            if (res.error) return setError(res.error);
            router.refresh();
          })
        }
      >
        {pendiente ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />} Enviar solicitud
      </button>
    </section>
  );
}
