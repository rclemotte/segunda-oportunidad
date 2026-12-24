import { Lock } from 'lucide-react';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';

/** Herramienta que trae el plan Profesional, para quien todavía no lo tiene */
export function SinPlan({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="contenedor max-w-3xl pt-4 md:pt-8">
      <Titulo titulo={titulo} volver="/vender" />
      <Vacio icono={Lock} titulo={`${titulo}, en el plan Profesional`} texto={texto} accion={{ href: '/vender/suscripcion?plan=pro', label: 'Ver plan Profesional' }} />
    </div>
  );
}
