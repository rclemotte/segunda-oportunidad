import { Pestanas as Base } from '@/components/ui/Pestanas';

/** Inventario, compras y movimientos son una misma sección */
export function Pestanas({ activa, compras }: { activa: 'productos' | 'compras' | 'movimientos'; compras: boolean }) {
  return (
    <Base
      etiqueta="Secciones del inventario"
      activa={activa}
      pestanas={[
        { v: 'productos', label: 'Productos', href: '/vender/inventario' },
        ...(compras ? [{ v: 'compras', label: 'Compras', href: '/vender/compras' }] : []),
        { v: 'movimientos', label: 'Movimientos', href: '/vender/inventario?ver=movimientos' },
      ]}
    />
  );
}
