'use client';

import { useEffect, useMemo, useState } from 'react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { claveMarca, marcasConocidas } from '@/lib/marcas';

/**
 * Marca con buscador: sugiere las que ya están en Pasamanos y, en Perfumes y Relojes, las conocidas
 * del rubro. Se puede escribir cualquier otra. Así no quedan "PUMA", "puma" y "Puma" por separado.
 */
export function CampoMarca({ categoria, valor, cambiar, etiqueta, maximo = 60 }: { categoria: string; valor: string; cambiar: (m: string) => void; etiqueta: string; maximo?: number }) {
  const [usadas, setUsadas] = useState<string[]>([]);
  const [escribiendo, setEscribiendo] = useState(false);

  useEffect(() => {
    crearClienteNavegador()
      .from('marcas_catalogo')
      .select('marca, cantidad')
      .limit(2000)
      .then(({ data }) => {
        const total = new Map<string, { marca: string; n: number; mayor: number }>();
        for (const m of (data ?? []) as { marca: string; cantidad: number }[]) {
          const k = claveMarca(m.marca);
          const x = total.get(k);
          // Queda la forma más usada, con la suma de todas
          total.set(k, !x || m.cantidad > x.mayor ? { marca: m.marca.trim(), n: (x?.n ?? 0) + m.cantidad, mayor: m.cantidad } : { ...x, n: x.n + m.cantidad });
        }
        setUsadas([...total.values()].sort((a, b) => b.n - a.n).map((x) => x.marca));
      });
  }, []);

  const conocidas = marcasConocidas(categoria);
  const todas = useMemo(() => {
    // La forma ya publicada gana (la base guarda esa misma); las del rubro van primero
    const publicada = new Map(usadas.map((m) => [claveMarca(m), m]));
    const lista = new Map(conocidas.map((m) => [claveMarca(m), publicada.get(claveMarca(m)) ?? m]));
    for (const m of usadas) if (!lista.has(claveMarca(m))) lista.set(claveMarca(m), m);
    return lista;
  }, [conocidas, usadas]);

  const buscada = claveMarca(valor);
  const exacta = todas.get(buscada);
  const lista = [...todas.values()];
  // En Perfumes y Relojes se ofrecen las más buscadas sin tener que escribir
  const sugeridas = !buscada
    ? lista.slice(0, conocidas.length ? 10 : 0)
    : escribiendo && exacta !== valor.trim()
      ? [...lista.filter((m) => claveMarca(m).startsWith(buscada)), ...lista.filter((m) => !claveMarca(m).startsWith(buscada) && claveMarca(m).includes(buscada))].slice(0, 6)
      : [];

  return (
    <div>
      <label className="block">
        <span className="etiqueta-campo">{etiqueta}</span>
        <input
          className="campo text-[16px]"
          value={valor}
          maxLength={maximo}
          onChange={(e) => {
            setEscribiendo(true);
            cambiar(e.target.value);
          }}
          onFocus={() => setEscribiendo(true)}
          // Si coincide con una que ya existe (sin importar mayúsculas ni acentos), queda escrita igual que esa
          onBlur={() => setTimeout(() => {
            setEscribiendo(false);
            if (exacta) cambiar(exacta);
          }, 150)}
          placeholder={conocidas.length ? 'Escribí para buscar la marca' : 'Sin marca visible'}
          autoComplete="off"
        />
      </label>
      {sugeridas.length > 0 && (
        <span className="mt-1.5 flex flex-wrap gap-1.5">
          {sugeridas.map((m) => (
            <button
              key={m}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                cambiar(m);
                setEscribiendo(false);
              }}
              className="chip bg-lavanda text-[12px] font-bold text-violeta"
            >
              {m}
            </button>
          ))}
        </span>
      )}
      {conocidas.length > 0 && <span className="mt-1 block text-[12px] text-carbon-500">¿No aparece? Escribila completa y queda guardada.</span>}
    </div>
  );
}
