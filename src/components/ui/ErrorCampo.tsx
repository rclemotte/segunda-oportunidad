/** Aviso en rojo debajo de un campo. No muestra nada si no hay error. */
export function ErrorCampo({ texto }: { texto?: string }) {
  if (!texto) return null;
  return (
    <span role="alert" className="mt-1 block text-[13px] font-semibold text-error">
      {texto}
    </span>
  );
}
