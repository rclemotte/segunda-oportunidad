import { requerirAdmin } from "@/lib/sesion";
import { Aviso } from "@/components/ui/Aviso";
import {
  consultarCategoriasInicio,
  consultarFotosCategorias,
} from "@/lib/consultas";
import { PRINCIPALES } from "@/components/inicio/CategoriasVisuales";
import { EditarCategoria } from "./EditarCategoria";

export const dynamic = "force-dynamic";
export const metadata = { title: "Categorías del inicio" };

/** Admin → Marketing → Categorías del inicio (0076): elegir la foto de cada categoría de la portada */
export default async function CategoriasInicioAdmin() {
  const { user, supabase } = await requerirAdmin();
  const { error } = await supabase
    .from("categorias_inicio")
    .select("slug")
    .limit(1);
  const [actuales, elegidas] = await Promise.all([
    consultarFotosCategorias(),
    consultarCategoriasInicio(),
  ]);

  return (
    <div className="space-y-4">
      <p className="text-sm text-carbon-500">
        Elegí la foto de cada categoría de la portada. Si no elegís ninguna, se
        usa sola la de la prenda más nueva (o destacada) de esa categoría. Podés
        poner una foto, o dos que se ven lado a lado. Conviene una foto
        cuadrada, sin texto encima.
      </p>
      {error && (
        <Aviso tipo="error">
          Falta correr la migración 0076_fotos_categorias_inicio.sql en
          Supabase.
        </Aviso>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {PRINCIPALES.map((c) => (
          <EditarCategoria
            key={c.slug}
            slug={c.slug}
            nombre={c.nombre}
            usuarioId={user.id}
            fotos={actuales[c.slug] ?? []}
            elegida={!!elegidas[c.slug]}
          />
        ))}
      </div>
    </div>
  );
}
