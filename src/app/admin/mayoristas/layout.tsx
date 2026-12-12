import { NavMayoristas } from './NavMayoristas';

export default function LayoutMayoristas({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <NavMayoristas />
      {children}
    </div>
  );
}
