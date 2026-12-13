import { BookOpen, Camera, ChevronDown, ClipboardCheck, PenLine, Ruler, Sparkles, Tag, Truck } from 'lucide-react';

const PASOS = [
  {
    icono: Camera,
    titulo: 'Fotos que venden',
    puntos: [
      'Con luz natural (cerca de una ventana), sin flash, y sobre un fondo liso: una pared, una sábana o el piso.',
      'La primera foto es la portada: la prenda entera, de frente, estirada o puesta.',
      'Sumá la espalda, la etiqueta de marca y talle, la tela de cerca y cualquier detalle. Hasta 6 fotos.',
      'Sin textos ni números de teléfono encima, y solo del producto: las fotos se revisan automáticamente.',
    ],
  },
  {
    icono: PenLine,
    titulo: 'Un título claro',
    puntos: [
      'Qué es + marca + color + algo que la distinga. Ej.: “Campera de jean Levi’s celeste” o “Championes Nike Air blancos”.',
      'Evitá “LINDO!!!” o “oferta”: la gente busca por lo que es y por la marca.',
    ],
  },
  {
    icono: Ruler,
    titulo: 'Categoría, tipo y talle',
    puntos: [
      'Elegí la categoría y el tipo exacto (remera, jean, cartera, perfume…): así aparece en los filtros de Explorar.',
      'Copiá el talle de la etiqueta. En calzados elegí el sistema (US, EUR, BR o cm) que dice la caja o la plantilla.',
      'Accesorios y perfumes van con talle único. En un perfume, poné en la descripción los ml y, si está abierto, cuánto queda.',
    ],
  },
  {
    icono: ClipboardCheck,
    titulo: 'Estado y detalles, con honestidad',
    puntos: [
      'Contá si es nuevo, outlet, liquidación o de segunda mano, y elegí el estado que mejor la describe.',
      'Si tiene una mancha, un hilo salido o falta un botón, marcalo y sacale una foto. Lo que se avisa no se reclama.',
      'Si no tiene nada, marcá “Sin detalles”: es un filtro que muchos compradores usan.',
    ],
  },
  {
    icono: Tag,
    titulo: 'Un precio que se mueva',
    puntos: [
      'Buscá en Explorar prendas parecidas para ver a cuánto salen.',
      'Abajo te mostramos cuánto recibís después de la comisión de tu plan.',
      'Si tenés el precio de lista, cargalo como “precio original”: se muestra el descuento.',
      'Los compradores te pueden ofertar; vos aceptás o rechazás.',
    ],
  },
  {
    icono: Sparkles,
    titulo: 'Una descripción que responda dudas',
    puntos: [
      'Medidas (largo, ancho de pecho o cintura), la tela, cómo calza (chico, normal, grande) y cuántas veces se usó.',
      'Cuanto menos tenga que preguntar el comprador, más rápido se vende.',
    ],
  },
];

/** Manual corto de cómo publicar, arriba del formulario. Abierto en la primera publicación. */
export function GuiaPublicar({ abierta, diasPublicacion, venceDias }: { abierta: boolean; diasPublicacion: number; venceDias: boolean }) {
  return (
    <details open={abierta} className="group tarjeta mb-4 overflow-hidden">
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lila text-violeta">
          <BookOpen className="h-5 w-5" />
        </span>
        <span className="flex-1">
          <span className="block font-extrabold text-violeta">Cómo publicar para vender rápido</span>
          <span className="block text-[12px] text-carbon-500">Guía de 1 minuto: fotos, título, talle, estado y precio</span>
        </span>
        <ChevronDown className="h-5 w-5 text-carbon-300 transition group-open:rotate-180" />
      </summary>
      <div className="space-y-4 border-t border-carbon-300/30 p-4">
        <ol className="grid gap-3 md:grid-cols-2">
          {PASOS.map((p, i) => (
            <li key={p.titulo} className="rounded-2xl bg-lavanda/50 p-3.5">
              <p className="mb-1.5 flex items-center gap-2 font-extrabold text-violeta">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-violeta text-[12px] text-white">{i + 1}</span>
                <p.icono className="h-4 w-4 shrink-0" />
                {p.titulo}
              </p>
              <ul className="space-y-1 text-[13px] leading-snug text-carbon">
                {p.puntos.map((t) => (
                  <li key={t} className="flex gap-1.5">
                    <span className="text-violeta">•</span>
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
        <div className="flex items-start gap-2.5 rounded-2xl bg-degrade-violeta p-3.5 text-[13px] leading-snug text-white">
          <Truck className="mt-0.5 h-4 w-4 shrink-0 text-lila" />
          <p>
            <b>Después de publicar:</b> sale en el catálogo al instante (si alguna foto necesita revisión, la vemos en el día).{' '}
            {venceDias ? `Cada publicación dura ${diasPublicacion} días y la renovás con un toque desde Mis prendas. ` : ''}
            Cuando alguien compra te avisamos, coordinamos el retiro y la entrega, y cobrás en tu cuenta.
          </p>
        </div>
      </div>
    </details>
  );
}
