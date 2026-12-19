import { requerirAdmin } from '@/lib/sesion';
import { Aviso } from '@/components/ui/Aviso';
import { consultarCategoriasInicio, consultarFotosCategorias } from '@/lib/consultas';
import { PRINCIPALES, ilustracionCategoria } from '@/components/inicio/CategoriasVisuales';
import { BANNERS_PORTADA } from '@/lib/portada';
import { EditarCategoria } from './EditarCategoria';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Categorías del inicio' };

/** Admin → Marketing → Categorías del inicio (0076): elegir la foto de cada categoría de la portada */
export default async function CategoriasInicioAdmin() {
  const { user, supabase } = await requerirAdmin();
  const { error } = await supabase.from('categorias_inicio').select('slug').limit(1);
  const [actuales, elegidas] = await Promise.all([consultarFotosCategorias(), consultarCategoriasInicio()]);

  return (
    <div className="space-y-4">
      <p className="text-sm text-carbon-500">
        Cada categoría de la portada muestra una ilustración propia de Pasamanos. Si preferís una foto, elegila de las prendas ya publicadas
        o subí una nueva: reemplaza la ilustración hasta que toques &quot;Volver a la ilustración&quot;. Podés poner una foto, o dos que se ven lado
        a lado. Conviene una foto cuadrada, sin texto encima.
      </p>
      {error && <Aviso tipo="error">Falta correr la migración 0076_fotos_categorias_inicio.sql en Supabase.</Aviso>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {PRINCIPALES.map((c) => (
          <EditarCategoria
            key={c.slug}
            slug={c.slug}
            nombre={c.nombre}
            usuarioId={user.id}
            fotos={elegidas[c.slug] ?? actuales[c.slug] ?? []}
            elegida={!!elegidas[c.slug]}
            ilustracion={ilustracionCategoria(c.slug)}
          />
        ))}
      </div>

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
