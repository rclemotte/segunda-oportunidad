import { NavFinancieras } from './NavFinancieras';

export default function LayoutFinancieras({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <NavFinancieras />
      {children}
    </div>
  );
}
