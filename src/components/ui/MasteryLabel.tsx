import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  CircleDashed,
  Clock,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { MASTERY_LABELS, MasteryStatus } from '../../engine/types';

export function MasteryLabel({ status }: { status: MasteryStatus }) {
  const styles: Record<MasteryStatus, string> = {
    not_started: 'text-slate-500 dark:text-slate-400',
    learning: 'text-[#1E3A5F] dark:text-[#7BB4F8]',
    needs_revision: 'text-[#B45309] dark:text-[#FBBF24]',
    weak: 'text-[#B91C1C] dark:text-[#F87171]',
    improving: 'text-[#0E7490] dark:text-[#38BDF8]',
    strong: 'text-[#0D7A5F] dark:text-[#34D399]',
    mastered: 'text-[#065F46] dark:text-[#6EE7B7]',
  };

  const icons: Record<MasteryStatus, typeof BookOpen> = {
    not_started: CircleDashed,
    learning: BookOpen,
    needs_revision: Clock,
    weak: AlertCircle,
    improving: TrendingUp,
    strong: CheckCircle2,
    mastered: ShieldCheck,
  };

  const Icon = icons[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${styles[status]}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      {MASTERY_LABELS[status]}
    </span>
  );
}

export function formatMinutes(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}
