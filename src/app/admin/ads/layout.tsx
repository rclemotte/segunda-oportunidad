import { NavAds } from './NavAds';

export default function LayoutAds({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <NavAds />
      {children}
    </div>
  );
}
