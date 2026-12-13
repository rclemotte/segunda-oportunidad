import Link from 'next/link';
import { Landmark } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { nombreCategoria } from '@/lib/catalogo';
import { condicionesCortas, titularBeneficio } from '@/lib/financieras';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { BotonAdherir } from './BotonAdherir';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Campañas bancarias' };

type Campana = {
  id: string; nombre: string; tipo: string; entidad: string; logo_path: string | null; descuento_pct: number; reintegro_pct: number; monto_fijo_gs: number;
  cuotas: number[]; compra_minima_gs: number; tope_operacion_gs: number | null; dias: number[]; segmento: string; categorias: string[];
  desde: string; hasta: string | null; estado: string; condiciones: string; costos_adicionales: string;
  financia_entidad_pct: number; financia_tienda_pct: number; financia_pasamanos_pct: number; financia_otro_pct: number; financia_otro_nombre: string;
  comision_pct: number; ejemplo: { venta_gs: number; aporte_tienda_gs: number; comision_gs: number }; adhesion: string | null; puede: boolean;
};

/** Panel del vendedor → Campañas bancarias (0055): la tienda Profesional ve las condiciones y se suma si quiere */
export default async function CampanasBancarias() {
  const { supabase } = await requerirSesion('/vender/campanas-bancarias');
  const { data, error } = await supabase.rpc('campanas_bancarias_tienda', { p_ejemplo_gs: 100000 });
  const lista = (data ?? []) as Campana[];
  const puede = lista[0]?.puede ?? true;

  return (
    <div className="contenedor max-w-3xl space-y-5 pt-4 md:pt-8">
      <Titulo titulo="Campañas bancarias" subtitulo="Promociones de bancos y cooperativas a las que tu tienda se puede sumar" volver="/vender" />
      {error && <Aviso tipo="alerta">Esta sección todavía no está disponible.</Aviso>}
      <Aviso tipo="info">
        Sumarte es voluntario y te podés retirar cuando quieras. Antes de aceptar ves cuánto pone tu tienda, quién paga el resto y cuánto te queda. Los reintegros los
        paga el banco después, no tu tienda.
      </Aviso>
      {!puede && (
        <Aviso tipo="alerta">
          Las campañas bancarias son para tiendas con plan Profesional. <Link href="/vender/suscripcion" className="font-bold underline">Ver planes</Link>
        </Aviso>
      )}
      {!lista.length && !error && <p className="text-sm text-carbon-500">Por ahora no hay campañas abiertas a tiendas. Te avisamos cuando haya.</p>}
      {lista.map((c) => {
        const adherida = c.adhesion === 'adherida';
        const neto = c.ejemplo.venta_gs - c.ejemplo.aporte_tienda_gs - c.ejemplo.comision_gs;
        const paga = [
          c.financia_entidad_pct > 0 ? `${c.entidad} ${c.financia_entidad_pct}%` : '',
          c.financia_tienda_pct > 0 ? `Tu tienda ${c.financia_tienda_pct}%` : '',
          c.financia_pasamanos_pct > 0 ? `Pasamanos ${c.financia_pasamanos_pct}%` : '',
          c.financia_otro_pct > 0 ? `${c.financia_otro_nombre} ${c.financia_otro_pct}%` : '',
        ].filter(Boolean);
        return (
          <article key={c.id} className="tarjeta space-y-4 p-5">
            <div className="flex items-center gap-3">
              {c.logo_path ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={urlFoto(c.logo_path)} alt="" className="h-11 w-11 rounded-xl object-contain" />
              ) : (
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-lavanda text-violeta"><Landmark className="h-5 w-5" /></span>
              )}
              <div className="flex-1">
                <p className="text-[12px] font-bold text-carbon-500">{c.entidad}</p>
                <h2 className="text-lg font-extrabold leading-tight text-violeta">{titularBeneficio(c)}</h2>
                <p className="text-sm">{c.nombre}</p>
              </div>
              {adherida ? <Etiqueta tono="ok">Sumada</Etiqueta> : c.adhesion === 'excluida' ? <Etiqueta tono="error">Excluida</Etiqueta> : null}
            </div>
            <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              <Fila k="Vigencia" v={`${fecha(c.desde)} → ${c.hasta ? fecha(c.hasta) : 'sin fecha de fin'}`} />
              <Fila k="Quién paga el beneficio" v={paga.join(' · ')} />
              <Fila k="Productos" v={c.categorias.length ? c.categorias.map(nombreCategoria).join(', ') : 'Todos los de tu tienda'} />
              <Fila k="Condiciones" v={condicionesCortas(c).join(' · ') || 'Sin mínimo'} />
              <Fila k="Comisión de Pasamanos" v={`${c.comision_pct}% (la de tu plan, no cambia)`} />
              <Fila k="Envío" v="Lo sigue pagando el comprador" />
              {c.costos_adicionales && <Fila k="Costos adicionales" v={c.costos_adicionales} />}
            </dl>
            <div className="rounded-2xl bg-lavanda/50 p-4 text-sm">
              <p className="font-bold text-violeta">Ejemplo con una venta de {gs(c.ejemplo.venta_gs)}</p>
              <p className="mt-1">
                {c.ejemplo.aporte_tienda_gs > 0 ? <>Tu tienda pone {gs(c.ejemplo.aporte_tienda_gs)} del descuento · </> : <>Tu tienda no pone nada del beneficio · </>}
                comisión {gs(c.ejemplo.comision_gs)} · <b>te queda {gs(neto)}</b>
              </p>
            </div>
            {c.condiciones && <p className="whitespace-pre-line text-[12px] text-carbon-500">{c.condiciones}</p>}
            {c.adhesion !== 'excluida' && <BotonAdherir promo={c.id} adherida={adherida} puede={c.puede} />}
          </article>
        );
      })}
    </div>
  );
}

function Fila({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-carbon/5 py-1">
      <dt className="text-carbon-500">{k}</dt>
      <dd className="text-right font-semibold">{v}</dd>
    </div>
  );
}
