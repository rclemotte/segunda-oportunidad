import { Pagina } from '@/components/multiplica/Piezas';
import { vendedorMultiplica } from '@/lib/multiplicaDatos';
import { FormMonto } from './FormMonto';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Descuento por monto de compra' };

export default async function PorMonto() {
  const { v } = await vendedorMultiplica('/vender/multiplica/monto');
  return (
    <Pagina titulo="Descuento por monto de compra" texto="Un % de descuento cuando el comprador alcanza un monto en tu tienda." volver="/vender/multiplica">
      <FormMonto
        inicial={{
          activo: v.monto_activo === true,
          acumula: v.monto_acumula === true,
          tramos: [1, 2, 3]
            .map((k) => ({ desde: Number(v[`monto_${k}_desde_gs`] ?? 0), pct: Number(v[`monto_${k}_pct`] ?? 0) }))
            .filter((t) => t.desde > 0 && t.pct > 0),
        }}
      />
    </Pagina>
  );
}
