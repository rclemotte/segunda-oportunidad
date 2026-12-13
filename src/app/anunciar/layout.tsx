export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pasamanos Ads' };

export default function LayoutAnunciar({ children }: { children: React.ReactNode }) {
  return <div className="contenedor max-w-5xl pt-4 md:pt-8">{children}</div>;
}
