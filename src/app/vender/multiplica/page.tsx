import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requerirSesion } from '@/lib/sesion';
import { planDelVendedor } from '@/lib/planes';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { FormMultiplica } from './FormMultiplica';
import { Participantes } from './Participantes';
import { FormMonto } from './FormMonto';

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

  return (
    <div className="contenedor max-w-2xl pt-4 md:pt-8">
      <Titulo titulo="Pasamanos Multiplica" subtitulo="Descuentos por llevar varias prendas y por monto" volver="/vender" />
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
    </div>
  );
}
