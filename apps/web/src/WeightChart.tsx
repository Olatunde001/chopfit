import { dayNumber, type WeightEntry } from '@mealprep/core';

interface Props {
  entries: WeightEntry[]; // sorted ascending by date
  targetKg: number;
  healthyMinKg: number;
  healthyMaxKg: number;
}

const W = 400;
const H = 240;
const M = { top: 14, right: 12, bottom: 28, left: 40 };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDate(date: string): string {
  const [, m, d] = date.split('-');
  return `${Number(d)} ${MONTHS[Number(m) - 1] ?? ''}`;
}

export function WeightChart({ entries, targetKg, healthyMinKg, healthyMaxKg }: Props) {
  if (entries.length === 0) return null;

  const days = entries.map((e) => dayNumber(e.date));
  const minDay = Math.min(...days);
  const maxDay = Math.max(...days);
  const daySpan = Math.max(1, maxDay - minDay);

  const weights = entries.map((e) => e.weightKg);
  const dataLo = Math.min(...weights);
  const dataHi = Math.max(...weights);
  // Only stretch the axis to the target when it is reasonably close; otherwise the trend gets flattened.
  const reach = Math.max(5, (dataHi - dataLo) * 2);
  const targetNearData = targetKg >= dataLo - reach && targetKg <= dataHi + reach;
  const lo = targetNearData ? Math.min(dataLo, targetKg) : dataLo;
  const hi = targetNearData ? Math.max(dataHi, targetKg) : dataHi;
  const pad = Math.max(0.5, (hi - lo) * 0.1);
  const yMin = lo - pad;
  const yMax = hi + pad;

  const plotW = W - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const x = (day: number) =>
    entries.length === 1 ? M.left + plotW / 2 : M.left + ((day - minDay) / daySpan) * plotW;
  const y = (kg: number) => M.top + (1 - (kg - yMin) / (yMax - yMin)) * plotH;

  // Healthy band clipped to the visible domain.
  const bandTop = y(Math.min(healthyMaxKg, yMax));
  const bandBottom = y(Math.max(healthyMinKg, yMin));
  const showBand = healthyMaxKg > yMin && healthyMinKg < yMax;

  const yTicks = Array.from({ length: 5 }, (_, i) => yMin + ((yMax - yMin) * i) / 4);
  const first = entries[0]!;
  const last = entries[entries.length - 1]!;

  const path = entries.map((e, i) => `${i === 0 ? 'M' : 'L'}${x(dayNumber(e.date)).toFixed(1)},${y(e.weightKg).toFixed(1)}`).join(' ');
  const targetInView = targetNearData;

  const caption = [
    targetInView ? 'Dashed line: your target.' : `Your target (${targetKg} kg) is outside this chart's range.`,
    showBand ? 'Shaded band: healthy weight range.' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <figure className="chart-figure">
    <svg
      className="chart"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Weight over time from ${first.weightKg} kg on ${formatDate(first.date)} to ${last.weightKg} kg on ${formatDate(last.date)}. Target ${targetKg} kg.`}
    >
      {showBand && (
        <rect className="chart-band" x={M.left} y={bandTop} width={plotW} height={Math.max(0, bandBottom - bandTop)} />
      )}
      {yTicks.map((t) => (
        <g key={t}>
          <line className="chart-grid" x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} />
          <text className="chart-text" x={M.left - 6} y={y(t) + 4} textAnchor="end">
            {t.toFixed(1)}
          </text>
        </g>
      ))}
      {targetInView && (
        <g>
          <line className="chart-target" x1={M.left} x2={W - M.right} y1={y(targetKg)} y2={y(targetKg)} />
          <text className="chart-text" x={W - M.right} y={y(targetKg) - 4} textAnchor="end">
            Target {targetKg} kg
          </text>
        </g>
      )}
      <path className="chart-line" d={path} fill="none" pathLength={1} />
      {entries.map((e) => (
        <circle key={e.id} className="chart-point" cx={x(dayNumber(e.date))} cy={y(e.weightKg)} r={3.5} />
      ))}
      <text className="chart-text" x={x(minDay)} y={H - 8} textAnchor={entries.length === 1 ? 'middle' : 'start'}>
        {formatDate(first.date)}
      </text>
      {entries.length > 1 && (
        <text className="chart-text" x={x(maxDay)} y={H - 8} textAnchor="end">
          {formatDate(last.date)}
        </text>
      )}
    </svg>
    <figcaption className="hint">{caption}</figcaption>
    </figure>
  );
}
