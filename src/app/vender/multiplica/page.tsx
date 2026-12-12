import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requerirSesion } from '@/lib/sesion';
import { planDelVendedor } from '@/lib/planes';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { FormMultiplica } from './FormMultiplica';
import { Participantes } from './Participantes';
import { FormMonto } from './FormMonto';
import { Campanas, CuponesTienda, type CampanaFila, type CuponFila } from './PromosTienda';
import { gs } from '@/lib/format';
import { ChevronRight, ShoppingCart, Sparkles } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pasamanos Multiplica' };

/** yyyy-mm-dd en hora de Paraguay, para el campo de fecha */
const dia = (x: string | null) => (x ? new Date(new Date(x).getTime() - 3 * 3600_000).toISOString().slice(0, 10) : '');

export default async function Multiplica() {
  const { supabase, user } = await requerirSesion('/vender/multiplica');
  const { data: v } = await supabase.from('vendedores').select('*').eq('perfil_id', user.id).maybeSingle();
  if (!v) redirect('/vender');
  const { plan, comision } = await planDelVendedor(supabase, v);
  const { data: prendas } = await supabase
    .from('catalogo')
    .select('id, titulo, talle, precio_gs, fotos, multiplica, descuento_pct')
    .eq('vendedor_id', user.id)
    .eq('estado', 'activa')
    .order('precio_gs', { ascending: false })
    .limit(500);
  // Segunda etapa (0036): campañas, cupones de la tienda y carritos abandonados con sus prendas
  const [{ data: campanas }, { data: cupones }, { data: abandonados }, { count: emitidos }] = await Promise.all([
    supabase.from('campanas').select('id, tipo, nombre, pct, desde, hasta, dias_min, prendas, activo').eq('vendedor_id', user.id).order('creado_en', { ascending: false }),
    // select('*'): con la 0047 trae también para, plantilla y días; los cupones personales regalados no se listan
    supabase.from('cupones').select('*, cupon_usos(estado)').eq('vendedor_id', user.id).is('comprador_id', null).order('creado_en', { ascending: false }),
    supabase.rpc('carritos_con_mis_prendas'),
    supabase.from('cupones').select('id', { count: 'exact', head: true }).eq('vendedor_id', user.id).eq('origen', 'proxima'),
  ]);
  const ab = ((abandonados ?? []) as { carritos: number; prendas: number; valor_gs: number }[])[0];

  return (
    <div className="contenedor max-w-2xl pt-4 md:pt-8">
      <Titulo titulo="Pasamanos Multiplica" subtitulo="Tus promociones: varias prendas, monto, flash y cupones" volver="/vender" />
      {plan.descuento_cantidad ? (
        <div className="space-y-6">
          <FormMultiplica
            comision={comision}
            inicial={{
              activo: v.multiplica_activo !== false,
              pct2: Number(v.descuento_2_pct ?? 0),
              pct3: Number(v.descuento_3_pct ?? 0),
              pct4: Number(v.descuento_4_pct ?? 0),
              minimoGs: Number(v.multiplica_minimo_gs ?? 0),
              desde: dia(v.multiplica_desde ?? null),
              hasta: dia(v.multiplica_hasta ?? null),
              acumula: v.multiplica_acumula !== false,
            }}
          />
          <Participantes
            prendas={((prendas ?? []) as { id: string; titulo: string; talle: string; precio_gs: number; fotos: string[]; multiplica?: boolean; descuento_pct?: number }[]).map((p) => ({
              id: p.id,
              titulo: p.titulo,
              talle: p.talle,
              precio: p.precio_gs,
              foto: p.fotos?.[0] ?? '',
              participa: p.multiplica !== false,
              conDescuento: (p.descuento_pct ?? 0) > 0,
            }))}
            acumula={v.multiplica_acumula !== false}
          />
        </div>
      ) : (
        <Aviso tipo="info">
          Con tu plan no podés ofrecer descuento por llevar varias prendas. <Link href="/vender/suscripcion" className="font-bold underline">Ver planes</Link>
        </Aviso>
      )}
      {ab && ab.carritos > 0 && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl bg-lima px-4 py-3 text-violeta">
          <ShoppingCart className="mt-0.5 h-5 w-5 shrink-0" />
          <p className="text-sm">
            <b>
              {ab.carritos === 1 ? '1 comprador dejó' : `${ab.carritos} compradores dejaron`} {ab.prendas === 1 ? '1 prenda tuya' : `${ab.prendas} prendas tuyas`} en el carrito
            </b>{' '}
            ({gs(Number(ab.valor_gs))}). Una oferta flash o un cupón puede ayudarlos a decidirse.
          </p>
        </div>
      )}
      <div className="mt-6">
        <FormMonto
          inicial={{
            activo: v.monto_activo === true,
            acumula: v.monto_acumula === true,
            tramos: [1, 2, 3]
              .map((k) => ({ desde: Number(v[`monto_${k}_desde_gs`] ?? 0), pct: Number(v[`monto_${k}_pct`] ?? 0) }))
              .filter((t) => t.desde > 0 && t.pct > 0),
          }}
        />
      </div>
      {campanas && (
        <div className="mt-6 space-y-6">
          <Campanas
            campanas={(campanas ?? []) as CampanaFila[]}
            prendas={((prendas ?? []) as { id: string; titulo: string; precio_gs: number }[]).map((p) => ({ id: p.id, titulo: p.titulo, precio: p.precio_gs }))}
          />
          <CuponesTienda
            cupones={((cupones ?? []) as (Omit<CuponFila, 'usos'> & { cupon_usos?: { estado: string }[] })[]).map((c) => ({
              ...c,
              usos: (c.cupon_usos ?? []).filter((u) => u.estado === 'usado').length,
              emitidos: c.plantilla ? emitidos ?? 0 : undefined,
            }))}
          />
          <Link href="/vender/club" className="tarjeta flex items-center gap-3 p-5">
            <Sparkles className="h-6 w-6 shrink-0 text-violeta" />
            <span className="flex-1">
              <span className="block font-extrabold text-violeta">Beneficios para socios de Pasamanos Club</span>
              <span className="block text-[13px] text-carbon-500">Las tiendas con Plan Profesional piden la entrada al Club y arman sus descuentos exclusivos en “Mis beneficios Club”.</span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-violeta" />
          </Link>
        </div>
      )}
    </div>
  );
}
