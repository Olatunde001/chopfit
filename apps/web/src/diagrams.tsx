import { formatCalories } from './calories.ts';
import type { CSSProperties } from 'react';
import { Icon, type IconName } from './icons.tsx';

const vars = (v: Record<string, string | number>) => v as unknown as CSSProperties;

// ---- BMI scale ---------------------------------------------------------

const BMI_MIN = 15;
const BMI_MAX = 40;
const bmiPos = (x: number) => ((Math.min(Math.max(x, BMI_MIN), BMI_MAX) - BMI_MIN) / (BMI_MAX - BMI_MIN)) * 100;

const ZONES = [
  { id: 'under', label: 'Under', from: 15, to: 18.5 },
  { id: 'healthy', label: 'Healthy', from: 18.5, to: 25 },
  { id: 'over', label: 'Over', from: 25, to: 30 },
  { id: 'obese', label: 'Obese', from: 30, to: 40 },
] as const;

export function BmiScale({ bmi, statusLabel }: { bmi: number; statusLabel: string }) {
  return (
    <figure className="diagram" role="img" aria-label={`BMI ${bmi}, ${statusLabel}. The healthy range is 18.5 to 24.9.`}>
      <div className="bmi">
        <div className="bmi-bar">
          {ZONES.map((z) => (
            <span key={z.id} className={`bmi-zone z-${z.id}`} style={{ width: `${bmiPos(z.to) - bmiPos(z.from)}%` }} />
          ))}
        </div>
        <div className="bmi-marker" style={vars({ '--pos': `${bmiPos(bmi)}%` })}>
          <span>{bmi}</span>
        </div>
      </div>
      <div className="bmi-labels" aria-hidden="true">
        {ZONES.map((z) => (
          <span key={z.id} style={{ width: `${bmiPos(z.to) - bmiPos(z.from)}%` }}>{z.label}</span>
        ))}
      </div>
    </figure>
  );
}

// ---- Current weight, target and healthy range --------------------------

interface WeightRangeProps {
  currentKg: number;
  targetKg: number;
  minKg: number;
  maxKg: number;
}

export function WeightRange({ currentKg, targetKg, minKg, maxKg }: WeightRangeProps) {
  const W = 320;
  const PAD = 18;
  const lo = Math.min(currentKg, targetKg, minKg) - 4;
  const hi = Math.max(currentKg, targetKg, maxKg) + 4;
  const x = (k: number) => PAD + ((k - lo) / (hi - lo)) * (W - PAD * 2);
  const clampX = (v: number) => Math.min(Math.max(v, 44), W - 44);

  const cx = x(currentKg);
  const tx = x(targetKg);
  const showTarget = Math.abs(targetKg - currentKg) >= 0.1;
  const moving = showTarget && Math.abs(cx - tx) > 22;
  const dir = tx > cx ? 1 : -1;
  const near = showTarget && Math.abs(cx - tx) < 64;
  const youX = near ? clampX(cx - dir * 12) : clampX(cx);
  const youAnchor = near ? (dir > 0 ? 'end' : 'start') : 'middle';
  const state = currentKg > maxKg ? 'over' : currentKg < minKg ? 'under' : 'ok';
  const bandX = x(minKg);
  const bandW = x(maxKg) - x(minKg);

  const label = showTarget
    ? `You are at ${currentKg} kg. Your plan target is ${targetKg} kg. The healthy range for your height is ${minKg} to ${maxKg} kg.`
    : `You are at ${currentKg} kg, inside the healthy range of ${minKg} to ${maxKg} kg.`;

  return (
    <figure className="diagram" role="img" aria-label={label}>
      <svg className="wr" viewBox="0 0 320 112" aria-hidden="true" focusable="false">
        <line className="wr-axis" x1={PAD} x2={W - PAD} y1="64" y2="64" />
        <rect className="wr-band" x={bandX} y="50" width={bandW} height="28" rx="14" />
        <text className="dg-text" x={bandX + bandW / 2} y="100" textAnchor="middle">
          Healthy {minKg}–{maxKg} kg
        </text>

        {moving && (
          <>
            <path className="wr-path" pathLength={1} d={`M${cx + dir * 12} 64L${tx - dir * 10} 64`} />
            <path
              className="wr-head"
              d={`M${tx - dir * 10} 64l${-dir * 7} -5v10z`}
            />
          </>
        )}

        {showTarget && (
          <g className="wr-target">
            <line x1={tx} x2={tx} y1="24" y2="88" />
            <circle cx={tx} cy="64" r="5" />
            <text className="dg-text strong" x={clampX(tx)} y="14" textAnchor="middle">
              Target {targetKg} kg
            </text>
          </g>
        )}

        <circle className={`wr-now ${state}`} cx={cx} cy="64" r="9" />
        <text className="dg-text strong" x={youX} y={near ? 38 : 40} textAnchor={youAnchor}>
          You {currentKg} kg
        </text>
      </svg>
    </figure>
  );
}

// ---- Daily energy bars -------------------------------------------------

export function EnergyBars({ bmr, maintenance, target }: { bmr: number; maintenance: number; target: number }) {
  const max = Math.max(bmr, maintenance, target);
  const rows = [
    { label: 'Resting (BMR)', note: 'burned at rest', value: bmr, tone: 'indigo' },
    { label: 'Maintenance (TDEE)', note: 'keeps your weight steady', value: maintenance, tone: 'sun' },
    { label: 'Daily calorie target', note: 'what this plan asks for', value: target, tone: 'brand' },
  ];
  return (
    <div className="ebars" role="img" aria-label={`Resting ${formatCalories(bmr)} kcal, maintenance ${formatCalories(maintenance)} kcal, your daily target ${formatCalories(target)} kcal.`}>
      {rows.map((r, i) => (
        <div className="ebar" key={r.label}>
          <div className="ebar-head">
            <span>
              {r.label} <small>{r.note}</small>
            </span>
            <strong>{formatCalories(r.value)} kcal</strong>
          </div>
          <div className="ebar-track">
            <span className={`ebar-fill t-${r.tone}`} style={vars({ width: `${(r.value / max) * 100}%`, '--i': i })} />
          </div>
        </div>
      ))}
    </div>
  );
}

// ---- Calorie ring (meal split) ----------------------------------------

export interface RingSlice {
  key: string;
  label: string;
  kcal: number;
  color: string;
  icon: IconName;
}

export function CalorieRing({ slices, total, target }: { slices: RingSlice[]; total: number; target: number }) {
  const R = 54;
  const C = 2 * Math.PI * R;
  const GAP = 3;
  let offset = 0;
  const segs = slices.map((s) => {
    const share = total > 0 ? s.kcal / total : 0;
    const len = Math.max(0, share * C - GAP);
    const seg = { ...s, len, offset };
    offset += share * C;
    return seg;
  });
  const summary = slices.map((s) => `${s.label} ${formatCalories(s.kcal)} kcal`).join(', ');

  return (
    <div className="ringrow">
      <svg className="ring" viewBox="0 0 140 140" role="img" aria-label={`${formatCalories(total)} kcal planned of ${formatCalories(target)} kcal. ${summary}.`}>
        <circle className="ring-track" cx="70" cy="70" r={R} />
        <g transform="rotate(-90 70 70)">
          {segs.map((s, i) => (
            <circle
              key={s.key}
              className="ring-seg"
              cx="70"
              cy="70"
              r={R}
              strokeDasharray={`${s.len} ${C - s.len}`}
              strokeDashoffset={-s.offset}
              style={{ stroke: s.color, ...vars({ '--c': C, animationDelay: `${i * 110}ms` }) }}
            />
          ))}
        </g>
        <text className="ring-num" x="70" y="68" textAnchor="middle">{formatCalories(total)}</text>
        <text className="ring-sub" x="70" y="85" textAnchor="middle">kcal planned</text>
      </svg>
      <ul className="legend">
        {slices.map((s) => (
          <li key={s.key}>
            <span className="swatch" style={{ background: s.color }} />
            <Icon name={s.icon} size={18} />
            <span>{s.label}</span>
            <strong>{formatCalories(s.kcal)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---- Progress ring -----------------------------------------------------

export function ProgressRing({ fraction, caption }: { fraction: number; caption: string }) {
  const R = 40;
  const C = 2 * Math.PI * R;
  const len = Math.max(0, Math.min(1, fraction)) * C;
  const pct = Math.round(fraction * 100);
  return (
    <svg className="pring" viewBox="0 0 100 100" role="img" aria-label={`${pct}% ${caption}`}>
      <circle className="ring-track" cx="50" cy="50" r={R} />
      <g transform="rotate(-90 50 50)">
        {len > 0 && (
          <circle
            className="ring-seg pr"
            cx="50"
            cy="50"
            r={R}
            strokeDasharray={`${len} ${C - len}`}
            style={vars({ '--c': C })}
          />
        )}
      </g>
      <text className="ring-num sm" x="50" y="55" textAnchor="middle">{pct}%</text>
    </svg>
  );
}

// ---- Weekly workout bars ----------------------------------------------

export type SessionKind = 'cardio' | 'strength' | 'mobility';

export interface WeekDay {
  label: string;
  minutes: number | null;
  kind: SessionKind | null;
  done: boolean;
  today: boolean;
}

export const KIND_ICON: Record<SessionKind, IconName> = { cardio: 'pulse', strength: 'dumbbell', mobility: 'sprout' };
const KIND_LABEL: Record<SessionKind, string> = { cardio: 'Cardio', strength: 'Strength', mobility: 'Mobility' };

export function WeekBars({ days }: { days: WeekDay[] }) {
  const max = Math.max(30, ...days.map((d) => d.minutes ?? 0));
  const summary = days
    .map((d) => (d.minutes ? `${d.label} ${d.minutes} minutes${d.done ? ', done' : ''}` : `${d.label} rest`))
    .join('. ');
  const kinds = (Object.keys(KIND_LABEL) as SessionKind[]).filter((k) => days.some((d) => d.kind === k));

  return (
    <figure className="diagram">
      <div className="weekbars" role="img" aria-label={summary}>
        {days.map((d, i) => (
          <div className={d.today ? 'wb today' : 'wb'} key={d.label}>
            <div className="wb-col">
              {d.minutes && d.kind ? (
                <span
                  className={`wb-bar k-${d.kind}${d.done ? ' done' : ''}`}
                  style={vars({ '--h': `${(d.minutes / max) * 100}%`, '--i': i })}
                >
                  <em>{d.minutes}</em>
                </span>
              ) : (
                <span className="wb-rest" />
              )}
            </div>
            <span className="wb-label">{d.label}</span>
          </div>
        ))}
      </div>
      <ul className="legend inline">
        {kinds.map((k) => (
          <li key={k}>
            <span className={`swatch k-${k}`} />
            <span>{KIND_LABEL[k]}</span>
          </li>
        ))}
        <li>
          <span className="swatch done" />
          <span>Done</span>
        </li>
      </ul>
    </figure>
  );
}
