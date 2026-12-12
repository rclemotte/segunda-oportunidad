'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Copy, Gift, Loader2, Share2, UserPlus } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { gs } from '@/lib/format';
import { pts } from '@/lib/club';
import { cargarReferido } from './actions';

/** public.mi_referido() (0047) */
export type MiReferido = {
  codigo: string;
  invitadas: number;
  premiadas: number;
  puntos: number;
  me_invito: { estado: string; motivo: string } | null;
  puedo_cargar: boolean;
  campanas: { id: string; nombre: string; tienda: string | null; slug: string | null; compra_min_gs: number; premio_nuevo_pts: number; premio_invita_pts: number; hasta: string | null }[];
};

export function Invitar({ r, sitio, codigoGuardado }: { r: MiReferido; sitio: string; codigoGuardado: string }) {
  const link = `${sitio}/r/${r.codigo}`;
  const [copiado, setCopiado] = useState(false);
  const [codigo, setCodigo] = useState(codigoGuardado && codigoGuardado !== r.codigo ? codigoGuardado : '');
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error' | 'alerta'; t: string } | null>(null);
  const [pendiente, start] = useTransition();
  const router = useRouter();

  const compartir = async () => {
    const texto = `Te invito a Pasamanos: ropa, calzados y accesorios. Registrate con mi código ${r.codigo} y ganá puntos en tu primera compra.`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Pasamanos', text: texto, url: link });
        return;
      } catch {}
    }
    await navigator.clipboard?.writeText(`${texto} ${link}`);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1500);
  };

  return (
    <section className="tarjeta space-y-4 p-5">
      <h2 className="flex items-center gap-2 font-extrabold text-violeta">
        <UserPlus className="h-4 w-4" /> Invitá a tus amigas
      </h2>
      {r.campanas.length > 0 ? (
        <ul className="space-y-2">
          {r.campanas.map((c) => (
            <li key={c.id} className="flex items-start gap-2 rounded-2xl bg-lavanda/60 px-3 py-2 text-[13px] text-violeta">
              <Gift className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <b>
                  Vos {pts(c.premio_invita_pts)} · tu amiga {pts(c.premio_nuevo_pts)}
                </b>{' '}
                cuando hace su primera compra{c.tienda ? ` en ${c.tienda}` : ''}
                {c.compra_min_gs ? ` desde ${gs(c.compra_min_gs)}` : ''}. {c.tienda ? `Los puntos son para usar en ${c.tienda}.` : 'Valen en cualquier tienda.'}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-carbon-500">Ahora no hay campañas con premio, pero tu código queda guardado para las próximas.</p>
      )}
      <div className="flex items-center gap-2 rounded-2xl border-2 border-dashed border-violeta/30 px-4 py-3">
        <span className="flex-1">
          <span className="block text-[11px] font-semibold uppercase text-carbon-500">Tu código</span>
          <span className="block text-xl font-extrabold tracking-wider text-violeta">{r.codigo}</span>
        </span>
        <button className="btn-primario h-10 px-4 text-sm" onClick={compartir}>
          {copiado ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />} {copiado ? 'Copiado' : 'Compartir'}
        </button>
        <button
          className="grid h-10 w-10 place-items-center rounded-full text-violeta hover:bg-lavanda"
          aria-label="Copiar link"
          onClick={() => {
            navigator.clipboard?.writeText(link);
            setCopiado(true);
            setTimeout(() => setCopiado(false), 1500);
          }}
        >
          <Copy className="h-4 w-4" />
        </button>
      </div>
      <p className="text-[12px] text-carbon-500">
        {r.invitadas} {r.invitadas === 1 ? 'amiga usó' : 'amigas usaron'} tu código · {r.premiadas} ya compraron · ganaste {pts(r.puntos)}. Los premios llegan cuando tu
        amiga recibe su primera compra, nunca solo por registrarse.
      </p>

      {r.me_invito && (
        <p className="text-[13px] text-carbon-500">
          {r.me_invito.estado === 'premiado'
            ? 'Entraste con un código de invitación: ya tenés tu premio.'
            : r.me_invito.estado === 'rechazado'
              ? `Tu código de invitación no dio premio${r.me_invito.motivo ? `: ${r.me_invito.motivo}` : ''}.`
              : 'Entraste con un código de invitación: tu premio llega con tu primera compra.'}
        </p>
      )}
      {r.puedo_cargar && (
        <div className="space-y-2 border-t border-carbon/5 pt-3">
          <p className="text-sm font-bold text-carbon">¿Te invitó alguien?</p>
          <div className="flex gap-2">
            <input className="campo flex-1 uppercase" value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20))} placeholder="Código de tu amiga" />
            <button
              className="btn-secundario px-5"
              disabled={pendiente || codigo.length < 4}
              onClick={() =>
                start(async () => {
                  const x = await cargarReferido(codigo);
                  if (x.error) return setMsg({ tipo: 'error', t: x.error });
                  setMsg(x.estado === 'ok' ? { tipo: 'ok', t: 'Listo: tu premio llega con tu primera compra.' } : { tipo: 'alerta', t: 'Ese código no da premio en tu cuenta.' });
                  router.refresh();
                })
              }
            >
              {pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Cargar'}
            </button>
          </div>
        </div>
      )}
      {msg && <Aviso tipo={msg.tipo}>{msg.t}</Aviso>}
    </section>
  );
}
