import { AlertCircle, AlertTriangle, CheckCircle2, Info, ShieldCheck } from 'lucide-react';

// Alertas: fondo suave del tono, borde fino y el ícono en un círculo blanco.
const ESTILOS = {
  info: { c: 'border-violeta-200 bg-violeta-50 text-violeta-700', i: Info },
  ok: { c: 'border-ok/20 bg-ok-bg text-ok', i: CheckCircle2 },
  alerta: { c: 'border-alerta/20 bg-alerta-bg text-alerta', i: AlertTriangle },
  error: { c: 'border-error/20 bg-error-bg text-error', i: AlertCircle },
  protegido: { c: 'border-violeta-200 bg-degrade-lila text-violeta-700', i: ShieldCheck },
};

export function Aviso({ tipo = 'info', titulo, children }: { tipo?: keyof typeof ESTILOS; titulo?: string; children: React.ReactNode }) {
  const { c, i: Icono } = ESTILOS[tipo];
  return (
    <div className={`flex items-start gap-3 rounded-2xl border px-3.5 py-3 text-[13px] font-medium leading-snug ${c}`}>
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white shadow-sm">
        <Icono className="h-4 w-4" />
      </span>
      <div className="min-w-0 pt-1">
        {titulo && <p className="mb-0.5 text-[14px] font-extrabold">{titulo}</p>}
        {children}
      </div>
    </div>
  );
}
