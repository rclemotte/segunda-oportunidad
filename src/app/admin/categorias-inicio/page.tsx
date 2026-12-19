import { requerirAdmin } from '@/lib/sesion';
import { Aviso } from '@/components/ui/Aviso';
import { PRINCIPALES, ilustracionCategoria } from '@/components/inicio/CategoriasVisuales';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Categorías del inicio' };

/** Admin → Marketing → Categorías del inicio: muestra las fotos fijas de las categorías y de los banners */
export default async function CategoriasInicioAdmin() {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.from('categorias_inicio').select('slug').limit(1);

  return (
    <div className="space-y-4">
      <p className="text-sm text-carbon-500">
        Las cinco categorías de la portada (Mujer, Hombre, Niños, Calzados, Accesorios) muestran siempre sus fotos fijas sobre fondo lila.
      </p>
      <div className="flex flex-wrap gap-3">
        {PRINCIPALES.map((c) => (
          <div key={c.slug} className="flex w-20 flex-col items-center gap-1">
            <img src={ilustracionCategoria(c.slug)} alt="" className="aspect-square w-full rounded-2xl object-cover" />
            <span className="text-[12px] font-bold text-tinta">{c.nombre}</span>
          </div>
        ))}
      </div>
      {error && <Aviso tipo="error">Falta correr la migración 0076_fotos_categorias_inicio.sql en Supabase.</Aviso>}

      <div className="pt-4">
        <h2 className="text-lg font-extrabold text-tinta">Banners de la portada</h2>
        <p className="text-sm text-carbon-500">
          Los cinco banners del carrusel (Qué es Pasamanos, Ofertas, Vender, Combo y Club) usan fotos fijas con su botón y sus sellos.
          Para cambiarlos, pedilo en el proyecto.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {['inicio', 'ofertas', 'vender', 'club', 'combo-bolso'].map((f) => (
          <img key={f} src={`/portadas/${f}.jpg`} alt="" className="aspect-square w-full rounded-2xl object-cover" />
        ))}
      </div>
    </div>
  );
}
