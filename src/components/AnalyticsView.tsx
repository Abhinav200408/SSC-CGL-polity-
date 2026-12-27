import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLearning } from '../context/LearningContext';
import { computeSubjectStats } from '../engine/adaptive';
import { formatMinutes } from './ui/MasteryLabel';

export function AnalyticsView() {
  const { state } = useLearning();
  const [range, setRange] = useState<'weekly' | 'monthly'>('weekly');

  const daysBack = range === 'weekly' ? 7 : 30;
  const cutoff = Date.now() - daysBack * 24 * 3600 * 1000;

  const subjectChartData = useMemo(() => {
    return computeSubjectStats(state.subjects, state.chapters, state.mastery)
      .filter((s) => s.totalAttempts > 0)
      .map((s) => ({
        name: s.name.replace('General ', '').replace('Indian ', ''),
        accuracy: s.avgAccuracy,
        attempts: s.totalAttempts,
      }));
  }, [state.subjects, state.chapters, state.mastery]);

  const timeBreakdown = useMemo(() => {
    const filtered = state.timeLogs.filter((l) => l.timestamp >= cutoff);
    const totals = { reading: 0, retrieving: 0, revising: 0, testing: 0 };
    for (const log of filtered) totals[log.category] += log.seconds;
    return [
      { name: 'Reading', value: Math.round(totals.reading / 60), seconds: totals.reading, color: '#1E3A5F' },
      { name: 'Retrieving', value: Math.round(totals.retrieving / 60), seconds: totals.retrieving, color: '#0D7A5F' },
      { name: 'Revising', value: Math.round(totals.revising / 60), seconds: totals.revising, color: '#B45309' },
      { name: 'Testing', value: Math.round(totals.testing / 60), seconds: totals.testing, color: '#0E7490' },
    ];
  }, [state.timeLogs, cutoff]);

  const retentionTrend = useMemo(() => {
    const byDate = new Map<string, { q: number; c: number }>();
    for (const l of state.timeLogs) {
      if (l.timestamp < cutoff || !l.questionsCount) continue;
      const cur = byDate.get(l.date) ?? { q: 0, c: 0 };
      cur.q += l.questionsCount;
      cur.c += l.correctCount ?? 0;
      byDate.set(l.date, cur);
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, val]) => ({
        date: date.slice(5),
        accuracy: Math.round((val.c / val.q) * 100),
      }));
  }, [state.timeLogs, cutoff]);

  const frequentlyForgotten = useMemo(() => {
    return state.chapters
      .map((ch) => ({
        id: ch.id,
        title: ch.title,
        forgotten: state.mastery[ch.id]?.forgottenCount ?? 0,
        revisions: state.mastery[ch.id]?.revisionCount ?? 0,
        accuracy: state.mastery[ch.id]?.accuracyPercent ?? 0,
      }))
      .filter((c) => c.forgotten > 0)
      .sort((a, b) => b.forgotten - a.forgotten);
  }, [state.chapters, state.mastery]);

  const totalSeconds = timeBreakdown.reduce((s, t) => s + t.seconds, 0);
  const isDark = state.theme === 'dark';
  const barColor = isDark ? '#5B9CF0' : '#1E3A5F';
  const lineColor = isDark ? '#34D399' : '#0D7A5F';
  const tickColor = isDark ? '#CBD5E1' : '#475569';
  const gridColor = isDark ? 'rgba(148,163,184,0.16)' : 'rgba(148,163,184,0.28)';
  const tooltipStyle = isDark
    ? { backgroundColor: '#0F1723', borderColor: '#334155', color: '#E2E8F0', borderRadius: 8 }
    : { backgroundColor: '#FFFFFF', borderColor: '#CBD5E1', color: '#0F172A', borderRadius: 8 };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#111827] dark:text-slate-100">
            Analytics & Retention Performance
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Track recall accuracy separately from passive reading time to optimize real examination performance.
          </p>
        </div>

        <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/70 w-fit">
          <button
            type="button"
            onClick={() => setRange('weekly')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              range === 'weekly'
                ? 'bg-white dark:bg-[#121B28] text-[#111827] dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Weekly (7d)
          </button>
          <button
            type="button"
            onClick={() => setRange('monthly')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              range === 'monthly'
                ? 'bg-white dark:bg-[#121B28] text-[#111827] dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Monthly (30d)
          </button>
        </div>
      </div>

      {/* Time Spent Breakdown Cards */}
      <section aria-label="Time spent by activity" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {timeBreakdown.map((t) => (
          <div key={t.name} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5 space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">{t.name} Time</div>
            <div className="font-mono text-2xl font-semibold tabular-nums text-[#111827] dark:text-slate-100">
              {formatMinutes(t.seconds)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {totalSeconds > 0 ? Math.round((t.seconds / totalSeconds) * 100) : 0}% of total
            </div>
          </div>
        ))}
      </section>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Subject-wise Accuracy */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#111827] dark:text-slate-100">Subject-wise Accuracy (%)</h2>
          {subjectChartData.length === 0 ? (
            <p className="text-sm text-slate-500 py-12 text-center">Attempt recall questions to plot subject accuracy.</p>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={subjectChartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: tickColor }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: tickColor }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="accuracy" fill={barColor} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Retention Trend */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#111827] dark:text-slate-100">Recall & Retention Trend (%)</h2>
          {retentionTrend.length === 0 ? (
            <p className="text-sm text-slate-500 py-12 text-center">No timed recall sessions logged in this window yet.</p>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={retentionTrend} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="date" tick={{ fontSize: 12, fill: tickColor }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: tickColor }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Line type="monotone" dataKey="accuracy" stroke={lineColor} strokeWidth={2.5} dot={{ r: 4, fill: lineColor }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Time Allocation Pie + Frequently Forgotten Table */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#111827] dark:text-slate-100">
            Learning Mode Distribution (minutes)
          </h2>
          {totalSeconds === 0 ? (
            <p className="text-sm text-slate-500 py-12 text-center">No study time recorded for this period.</p>
          ) : (
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={timeBreakdown.filter((d) => d.value > 0)}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={80}
                    innerRadius={48}
                  >
                    {timeBreakdown
                      .filter((d) => d.value > 0)
                      .map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-[#111827] dark:text-slate-100">Frequently Forgotten Topics</h2>
          </div>
          {frequentlyForgotten.length === 0 ? (
            <p className="px-6 py-10 text-sm text-slate-500 text-center">No repeated lapses recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-[#0B111A] text-xs font-medium text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-6 py-2.5">Chapter</th>
                    <th className="px-6 py-2.5 text-right">Lapses</th>
                    <th className="px-6 py-2.5 text-right">Revisions</th>
                    <th className="px-6 py-2.5 text-right">Accuracy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {frequentlyForgotten.map((row) => (
                    <tr key={row.id}>
                      <td className="px-6 py-3 font-medium text-[#111827] dark:text-slate-100">{row.title}</td>
                      <td className="px-6 py-3 text-right font-mono tabular-nums text-[#B91C1C] dark:text-[#F87171]">
                        {row.forgotten}
                      </td>
                      <td className="px-6 py-3 text-right font-mono tabular-nums">{row.revisions}</td>
                      <td className="px-6 py-3 text-right font-mono tabular-nums">{row.accuracy}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
