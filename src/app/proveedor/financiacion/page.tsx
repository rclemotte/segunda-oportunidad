import Link from 'next/link';
import { requerirSesion } from '@/lib/sesion';
import type { ProductoFinanciero } from '@/lib/financieras';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { ProductosFinancieros } from '@/components/emprende/ProductosFinancieros';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Financiación para proveedores' };

/** Proveedor → Financiación (spec §14): reposición, capital operativo, importaciones… ofrecidos por las entidades */
export default async function FinanciacionProveedor() {
  const { supabase } = await requerirSesion('/proveedor/financiacion');
  const { data, error } = await supabase.rpc('productos_financieros_para', { p_publico: 'proveedores' });
  const lista = (data ?? []) as ProductoFinanciero[];
  return (
    <div className="space-y-5">
      <Titulo titulo="Financiación para tu empresa" subtitulo="Créditos y productos de los bancos y cooperativas que trabajan con Pasamanos" volver="/proveedor" />
      <Aviso tipo="info">
        Reposición de mercadería, capital operativo, importaciones o herramientas: cada entidad ofrece sus productos con sus propias condiciones.
        Pasamanos no presta dinero ni adelanta pagos; tus cobros siguen llegando por la liquidación de cada pedido.
      </Aviso>
      {error ? (
        <Aviso tipo="alerta">Esta sección todavía no está disponible.</Aviso>
      ) : (
        <ProductosFinancieros
          productos={lista}
          origen="proveedor"
          vacio="Todavía no hay productos para proveedores. Cuando una entidad sume uno, lo vas a ver acá."
        />
      )}
      <p className="text-sm text-carbon-500">
        Si también comprás mercadería en Pasamanos para revender, mirá la <Link href="/mayoristas/calculadora" className="font-bold text-violeta underline">calculadora de margen</Link>.
      </p>
    </div>
  );
}
