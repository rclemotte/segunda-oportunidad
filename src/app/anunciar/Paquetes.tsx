'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Briefcase, Check, Loader2 } from 'lucide-react';
import { gs } from '@/lib/format';
import type { Paquete } from '@/lib/ads';
import { solicitarPaquete } from './actions';

const num = (v: string) => Number(v.replace(/[^\d]/g, '')) || 0;

/** Paquetes corporativos: el anunciante pide una propuesta y el equipo comercial lo contacta (0067). */
export function Paquetes({ paquetes, abiertos, hoy }: { paquetes: Paquete[]; abiertos: string[]; hoy: string }) {
  const router = useRouter();
  const [elegido, setElegido] = useState<string | null>(null);
  const [d, setD] = useState({ desde: '', presupuesto: 0, mensaje: '' });
  const [msg, setMsg] = useState('');
  const [ok, setOk] = useState<number | null>(null);
  const [pendiente, start] = useTransition();

  return (
    <div className="grid gap-3 lg:grid-cols-3">
      {paquetes.map((p) => {
        const abierto = abiertos.includes(p.id);
        return (
          <div key={p.id} className="tarjeta flex flex-col gap-2 p-4 text-sm">
            <p className="flex items-center gap-2 font-bold text-violeta"><Briefcase className="h-4 w-4" /> {p.nombre}</p>
            <p className="text-carbon-500">{p.descripcion}</p>
            <ul className="space-y-1 text-[13px]">
              {p.incluye.map((i) => <li key={i} className="flex gap-1.5"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violeta" /> {i}</li>)}
            </ul>
            <p className="mt-auto pt-1 text-base font-extrabold text-tinta">Desde {gs(p.precio_desde_gs)} <span className="text-[12px] font-semibold text-carbon-500">· {p.dias} días</span></p>
            {abierto ? (
              <p className="rounded-2xl bg-lila/50 p-2 text-[13px] font-semibold text-violeta">Ya pediste este paquete: te vamos a contactar.</p>
            ) : elegido !== p.id ? (
              <button className="btn-secundario h-10 text-sm" onClick={() => { setElegido(p.id); setMsg(''); setOk(null); }}>Pedir propuesta</button>
            ) : ok ? (
              <p className="rounded-2xl bg-lila/50 p-2 text-[13px] font-semibold text-violeta">Listo, solicitud #{ok}. Te contactamos para armar la propuesta.</p>
            ) : (
              <div className="space-y-2 rounded-2xl bg-lila/40 p-3">
                <div className="grid grid-cols-2 gap-2">
                  <label className="block"><span className="etiqueta-campo">Desde (opcional)</span><input className="campo" type="date" min={hoy} value={d.desde} onChange={(x) => setD({ ...d, desde: x.target.value })} /></label>
                  <label className="block"><span className="etiqueta-campo">Presupuesto Gs.</span><input className="campo" inputMode="numeric" placeholder="Opcional" onChange={(x) => setD({ ...d, presupuesto: num(x.target.value) })} /></label>
                </div>
                <label className="block"><span className="etiqueta-campo">¿Qué querés lograr?</span><textarea className="campo min-h-[70px]" maxLength={1000} value={d.mensaje} onChange={(x) => setD({ ...d, mensaje: x.target.value })} /></label>
                {msg && <p className="text-[12px] text-error">{msg}</p>}
                <button
                  className="btn-primario h-10 w-full text-sm"
                  disabled={pendiente}
                  onClick={() =>
                    start(async () => {
                      const r = await solicitarPaquete(p.id, d.desde, d.presupuesto, d.mensaje);
                      if (r.error) setMsg(r.error);
                      else {
                        setOk(r.numero ?? 0);
                        router.refresh();
                      }
                    })
                  }
                >
                  {pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Enviar solicitud'}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
