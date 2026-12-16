"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Loader2, RotateCcw } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/client";
import { comprimirImagen, idAleatorio } from "@/lib/imagen";
import { urlFoto } from "@/lib/storage";
import { guardarFotosCategoria } from "./actions";

/**
 * Una categoría del inicio: muestra la foto que se ve hoy y deja subir una o dos nuevas.
 * Las fotos van a <user_id>/portada/ del bucket `prendas`.
 */
export function EditarCategoria({
  slug,
  nombre,
  usuarioId,
  fotos,
  elegida,
}: {
  slug: string;
  nombre: string;
  usuarioId: string;
  fotos: string[];
  elegida: boolean;
}) {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const entrada = useRef<HTMLInputElement>(null);
  const router = useRouter();

  async function subir(archivos: File[]) {
    setError("");
    const imagenes = archivos
      .filter((f) => f.type.startsWith("image/"))
      .slice(0, 2);
    if (!imagenes.length) return setError("Elegí una foto (JPG, PNG o WEBP).");
    setEnviando(true);
    const supabase = crearClienteNavegador();
    const subidas: string[] = [];
    for (const f of imagenes) {
      const destino = `${usuarioId}/portada/${slug}-${idAleatorio()}.jpg`;
      const blob = await comprimirImagen(f, 1000, 0.85);
      const { error: e } = await supabase.storage
        .from("prendas")
        .upload(destino, blob, {
          contentType: "image/jpeg",
          cacheControl: "31536000",
        });
      if (e) {
        if (subidas.length)
          await supabase.storage.from("prendas").remove(subidas);
        setEnviando(false);
        return setError("No pudimos subir la foto: " + e.message);
      }
      subidas.push(destino);
    }
    const r = await guardarFotosCategoria(slug, subidas);
    setEnviando(false);
    if (r.error) {
      await supabase.storage.from("prendas").remove(subidas);
      return setError(r.error);
    }
    router.refresh();
  }

  async function automatica() {
    setError("");
    setEnviando(true);
    const r = await guardarFotosCategoria(slug, null);
    setEnviando(false);
    if (r.error) return setError(r.error);
    router.refresh();
  }

  return (
    <div className="tarjeta flex flex-col gap-2 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="font-extrabold text-tinta">{nombre}</p>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${elegida ? "bg-violeta-100 text-violeta-700" : "bg-lavanda text-carbon-500"}`}
        >
          {elegida ? "Elegida" : "Automática"}
        </span>
      </div>
      <div className="relative flex aspect-square w-full overflow-hidden rounded-2xl bg-violeta-100">
        {fotos.map((x) => (
          <img
            key={x}
            src={urlFoto(x)}
            alt=""
            className="h-full min-w-0 flex-1 object-cover"
          />
        ))}
        {enviando && (
          <span className="absolute inset-0 grid place-items-center bg-white/60 text-violeta">
            <Loader2 className="h-6 w-6 animate-spin" />
          </span>
        )}
      </div>
      <input
        ref={entrada}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          subir(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <button
        type="button"
        disabled={enviando}
        onClick={() => entrada.current?.click()}
        className="btn-primario h-9 text-[13px]"
      >
        <ImagePlus className="h-4 w-4" /> Cambiar foto
      </button>
      {elegida && (
        <button
          type="button"
          disabled={enviando}
          onClick={automatica}
          className="btn-secundario h-9 text-[13px]"
        >
          <RotateCcw className="h-4 w-4" /> Usar la automática
        </button>
      )}
      <p className="text-[11px] text-carbon-500">
        Podés elegir 1 o 2 fotos a la vez.
      </p>
      {error && <p className="text-[12px] font-semibold text-error">{error}</p>}
    </div>
  );
}
