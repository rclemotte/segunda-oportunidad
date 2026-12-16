"use server";

import { revalidatePath } from "next/cache";
import { requerirAdmin } from "@/lib/sesion";
import { PRINCIPALES } from "@/components/inicio/CategoriasVisuales";

const SLUGS = PRINCIPALES.map((c) => c.slug);

/** Admin → Marketing → Categorías del inicio (0076): guardar la foto elegida o volver a la automática */
export async function guardarFotosCategoria(
  slug: string,
  fotos: string[] | null,
): Promise<{ error?: string }> {
  if (!SLUGS.includes(slug)) return { error: "Categoría no válida." };
  const { supabase, user } = await requerirAdmin();
  const { data: anterior } = await supabase
    .from("categorias_inicio")
    .select("fotos")
    .eq("slug", slug)
    .maybeSingle();

  if (fotos === null) {
    const { error } = await supabase
      .from("categorias_inicio")
      .delete()
      .eq("slug", slug);
    if (error) return { error: error.message };
  } else {
    if (fotos.length < 1 || fotos.length > 2)
      return { error: "Elegí una o dos fotos." };
    if (fotos.some((f) => !f.startsWith(`${user.id}/portada/`)))
      return { error: "Foto no válida." };
    const { error } = await supabase
      .from("categorias_inicio")
      .upsert({
        slug,
        fotos,
        actualizado_por: user.id,
        actualizado_en: new Date().toISOString(),
      });
    if (error)
      return {
        error: error.message.includes("categorias_inicio")
          ? "Falta correr la migración 0076 en Supabase."
          : error.message,
      };
  }

  // Borra del bucket las fotos viejas que ya no se usan (solo las que subió este admin: Storage no deja borrar las de otro)
  const viejas = ((anterior?.fotos as string[] | undefined) ?? []).filter(
    (f) => !(fotos ?? []).includes(f) && f.startsWith(`${user.id}/`),
  );
  if (viejas.length) await supabase.storage.from("prendas").remove(viejas);

  revalidatePath("/admin/categorias-inicio");
  revalidatePath("/");
  return {};
}
