import Link from 'next/link';
import { Titulo } from '@/components/ui/Titulo';
import { CalculadoraComerciante } from '@/components/emprende/CalculadoraComerciante';
import type { DatosCalculadora } from '@/lib/calculadora';

export const metadata = { title: 'Calculadora de margen' };

const CLAVES = ['cantidad', 'precio', 'transporte', 'reventa', 'cuotas', 'ventas_mes'] as const;

/** Calculadora del comerciante dentro de Mayoristas (spec §15). Se puede abrir con datos de un lote: ?cantidad=…&precio=…&transporte=… */
export default function CalculadoraMayoristas({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const inicial: Partial<DatosCalculadora> = {};
  for (const k of CLAVES) {
    const n = Number(searchParams[k]);
    if (Number.isFinite(n) && n > 0) inicial[k] = Math.round(n);
  }
  if (inicial.cantidad && !searchParams.ventas_mes) inicial.ventas_mes = Math.max(1, Math.ceil(inicial.cantidad / 6));
  if (inicial.precio && !searchParams.reventa) inicial.reventa = Math.round((inicial.precio * 1.8) / 1000) * 1000;
  return (
    <div className="contenedor max-w-3xl space-y-4 pt-4 md:pt-8">
      <Titulo titulo="Calculadora de margen" subtitulo="Antes de comprar, mirá cuánto invertís y cuánto te podría quedar" volver="/mayoristas" />
      <CalculadoraComerciante inicial={inicial} />
      <p className="text-sm text-carbon-500">
        ¿Querés financiar tu compra? Mirá <Link href="/vender/emprende" className="font-bold text-violeta underline">Pasamanos Emprende</Link>.
      </p>
    </div>
  );
}
