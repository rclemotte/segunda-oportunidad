/** Las pestañas de esta sección salen del menú general del admin (../menu.ts) */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className="space-y-5">{children}</div>;
}
