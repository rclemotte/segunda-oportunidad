// Etiquetas tipo badge (estados, planes, origen). `oferta` y `solido` son las llenas (−35%, Oferta).
const TONOS = {
  ok: 'bg-ok-bg text-ok',
  alerta: 'bg-alerta-bg text-alerta',
  error: 'bg-error-bg text-error',
  violeta: 'bg-lila text-violeta-700',
  lima: 'bg-lila text-violeta-700',
  oferta: 'bg-violeta-500 text-white',
  solido: 'bg-violeta text-white',
  gris: 'bg-carbon/[0.06] text-carbon-500',
};

export function Etiqueta({ tono = 'gris', children }: { tono?: keyof typeof TONOS; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[12px] font-bold leading-5 ${TONOS[tono]}`}>
      {children}
    </span>
  );
}
