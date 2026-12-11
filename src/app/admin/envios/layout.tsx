import { SubNavEnvios } from './SubNav';

export default function LayoutEnvios({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <SubNavEnvios />
      {children}
    </div>
  );
}
