import Link from 'next/link';
import { Aviso } from '@/components/ui/Aviso';
import { Pagina } from '@/components/multiplica/Piezas';
import { diaPy } from '@/lib/multiplica';
import { prendasActivas, vendedorMultiplica } from '@/lib/multiplicaDatos';
import { FormMultiplica } from './FormMultiplica';
import { Participantes } from './Participantes';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Comprá más, ahorrá más' };

export default async function PorCantidad() {
  const ctx = await vendedorMultiplica('/vender/multiplica/cantidad');
  const { v, plan, comision } = ctx;
  const prendas = plan.descuento_cantidad ? await prendasActivas(ctx) : [];
  return (
    <Pagina titulo="Comprá más, ahorrá más" texto="Descuentos por cantidad de prendas en la misma compra." volver="/vender/multiplica">
      {plan.descuento_cantidad ? (
        <div className="space-y-5">
          <FormMultiplica
            comision={comision}
            inicial={{
              activo: v.multiplica_activo !== false,
              pct2: Number(v.descuento_2_pct ?? 0),
              pct3: Number(v.descuento_3_pct ?? 0),
              pct4: Number(v.descuento_4_pct ?? 0),
              minimoGs: Number(v.multiplica_minimo_gs ?? 0),
              desde: diaPy(v.multiplica_desde),
              hasta: diaPy(v.multiplica_hasta),
              acumula: v.multiplica_acumula !== false,
            }}
          />
          <Participantes
            prendas={prendas.map((p) => ({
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
    </Pagina>
  );
}
