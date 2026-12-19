import { requerirAdmin } from '@/lib/sesion';
import { Aviso } from '@/components/ui/Aviso';
import { consultarCategoriasInicio } from '@/lib/consultas';
import { PRINCIPALES, ilustracionCategoria } from '@/components/inicio/CategoriasVisuales';
import { BANNERS_PORTADA } from '@/lib/portada';
import { EditarCategoria } from './EditarCategoria';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Categorías del inicio' };

/** Admin → Marketing → Categorías del inicio: muestra las fotos fijas de las categorías y deja elegir las fotos de los banners (0076/0077) */
export default async function CategoriasInicioAdmin() {
  const { user, supabase } = await requerirAdmin();
  const { error } = await supabase.from('categorias_inicio').select('slug').limit(1);
  const elegidas = await consultarCategoriasInicio();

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
        <h2 className="text-lg font-extrabold text-tinta">Fotos de los banners de la portada</h2>
        <p className="text-sm text-carbon-500">
          La foto va a la derecha del banner, con el degradado púrpura encima del lado del texto. Conviene una foto vertical o cuadrada de
          personas o productos, con fondo limpio. Sin foto, el banner muestra un ícono.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {BANNERS_PORTADA.map((b) => (
          <EditarCategoria
            key={b.slug}
            slug={b.slug}
            nombre={b.nombre}
            usuarioId={user.id}
            fotos={elegidas[b.slug] ?? []}
            elegida={!!elegidas[b.slug]}
            sinAutomatica
          />
        ))}
      </div>
    </div>
  );
}
