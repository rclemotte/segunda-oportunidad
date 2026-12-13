import { NavEnvios } from './NavEnvios';

export default function LayoutPasamanosEnvios({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <NavEnvios />
      {children}
    </div>
  );
}
