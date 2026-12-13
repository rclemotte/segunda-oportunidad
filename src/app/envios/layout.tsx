export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pasamanos Envíos' };

export default function LayoutEnvios({ children }: { children: React.ReactNode }) {
  return <div className="contenedor max-w-5xl pt-4 md:pt-8">{children}</div>;
}
