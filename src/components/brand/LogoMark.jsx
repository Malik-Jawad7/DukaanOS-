import { Store } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function LogoMark({ to = '/', light = false }) {
  return (
    <Link to={to} className="inline-flex items-center gap-2.5">
      <span className="grid h-9 w-9 place-items-center rounded-lg bg-emerald-500 text-slate-950">
        <Store className="h-5 w-5" />
      </span>
      <span className={`font-display text-base font-bold tracking-tight ${light ? 'text-white' : 'text-slate-950'}`}>
        DukaanOS
      </span>
    </Link>
  );
}
