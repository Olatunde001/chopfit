import type { ReactNode } from 'react';

/** ChopFit site logo: enamel pot over a dumbbell, matching the startup artwork. */
export function BrandMark({ size = 40 }: { size?: number }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 64 64" focusable="false">
        <rect x="2" y="2" width="60" height="60" rx="16" fill="#351c36" />
        <g fill="none" stroke="#f9ca68" strokeWidth="3" strokeLinecap="round">
          <path d="M24 18c-3-4 3-6 0-10" />
          <path d="M32 17c-3-4 3-6 0-10" />
        </g>
        <path d="M20 24h24v14q0 7-7 7H27q-7 0-7-7z" fill="#fff1db" />
        <rect x="20" y="31" width="24" height="4" fill="#c75239" />
        <path d="M18 24a16 4 0 0 1 32 0z" fill="#f9ca68" />
        <circle cx="32" cy="21" r="2.5" fill="#ed846b" />
        <rect x="20" y="50" width="24" height="3" rx="1.5" fill="#fff1db" />
        <rect x="16" y="47.5" width="3.5" height="8" rx="1.5" fill="#e49c3f" />
        <rect x="44.5" y="47.5" width="3.5" height="8" rx="1.5" fill="#e49c3f" />
      </svg>
    </span>
  );
}
import { Icon } from './icons.tsx';

/**
 * Hero artwork: an enamel pot with steam, a plate of jollof rice and plantain, and a dumbbell.
 * It sits on a solid plum ground, so it uses fixed colours instead of theme tokens.
 */
export function HeroArt() {
  return (
    <>
      <svg className="hero-pattern" aria-hidden="true" focusable="false">
        <defs>
          <pattern id="adire" width="30" height="30" patternUnits="userSpaceOnUse">
            <path d="M15 3l10 12-10 12L5 15z" fill="none" stroke="#fff" strokeOpacity=".11" strokeWidth="1.2" />
            <circle cx="15" cy="15" r="1.8" fill="#fff" fillOpacity=".14" />
            <circle cx="0" cy="0" r="1.2" fill="#fff" fillOpacity=".1" />
            <circle cx="30" cy="0" r="1.2" fill="#fff" fillOpacity=".1" />
            <circle cx="0" cy="30" r="1.2" fill="#fff" fillOpacity=".1" />
            <circle cx="30" cy="30" r="1.2" fill="#fff" fillOpacity=".1" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#adire)" />
      </svg>

      <svg className="hero-art" viewBox="0 0 420 160" aria-hidden="true" focusable="false">
        <rect x="118" y="150" width="302" height="3" rx="1.5" fill="#fff" fillOpacity=".2" />

        {/* dumbbell */}
        <rect x="130" y="114" width="8" height="30" rx="3" fill="#e0a92f" />
        <rect x="138" y="108" width="12" height="42" rx="4" fill="#ffc857" />
        <rect x="150" y="125" width="62" height="7" rx="3.5" fill="#c9cff0" />
        <rect x="212" y="108" width="12" height="42" rx="4" fill="#ffc857" />
        <rect x="224" y="114" width="8" height="30" rx="3" fill="#e0a92f" />

        {/* steam */}
        <g className="steam" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round">
          <path className="steam-a" d="M270 56c-7-9 7-13 0-24" />
          <path className="steam-b" d="M295 50c-7-9 7-13 0-24" />
          <path className="steam-c" d="M320 56c-7-9 7-13 0-24" />
        </g>

        {/* enamel pot */}
        <path d="M252 76H338V130Q338 144 324 144H266Q252 144 252 130Z" fill="#f4ecdd" />
        <rect x="252" y="100" width="86" height="8" fill="#d4501a" />
        <rect x="260" y="84" width="6" height="44" rx="3" fill="#fff" fillOpacity=".6" />
        <path d="M252 86h-14a6 6 0 0 0 0 12h14" fill="none" stroke="#d4501a" strokeWidth="5" strokeLinecap="round" />
        <path d="M338 86h14a6 6 0 0 1 0 12h-14" fill="none" stroke="#d4501a" strokeWidth="5" strokeLinecap="round" />
        <path d="M246 76a49 11 0 0 1 98 0z" fill="#ffc857" />
        <circle cx="295" cy="62" r="6" fill="#d4501a" />

        {/* plate of jollof rice and plantain */}
        <ellipse cx="386" cy="141" rx="33" ry="9" fill="#f4ecdd" />
        <ellipse cx="386" cy="139" rx="25" ry="6" fill="#e6dac4" />
        <path d="M364 137a22 18 0 0 1 44 0z" fill="#d4501a" />
        <g fill="#ffb27a">
          <circle cx="375" cy="127" r="1.6" />
          <circle cx="385" cy="123" r="1.6" />
          <circle cx="394" cy="128" r="1.6" />
          <circle cx="380" cy="133" r="1.6" />
          <circle cx="399" cy="134" r="1.6" />
        </g>
        <ellipse cx="364" cy="139" rx="8" ry="4.5" fill="#ffc857" transform="rotate(-14 364 139)" />
        <ellipse cx="372" cy="143" rx="8" ry="4.5" fill="#f0b43a" transform="rotate(-8 372 143)" />
      </svg>
    </>
  );
}

function SceneMeals() {
  return (
    <svg viewBox="0 0 200 130" aria-hidden="true" focusable="false">
      <ellipse cx="100" cy="118" rx="72" ry="6" fill="var(--indigo-soft)" />
      <g className="scene-steam" fill="none" stroke="var(--indigo)" strokeWidth="3" strokeLinecap="round">
        <path className="steam-a" d="M84 36c-6-8 6-11 0-20" />
        <path className="steam-b" d="M102 32c-6-8 6-11 0-20" />
        <path className="steam-c" d="M120 36c-6-8 6-11 0-20" />
      </g>
      <path d="M62 56H138V104Q138 114 128 114H72Q62 114 62 104Z" fill="var(--surface)" stroke="var(--indigo)" strokeWidth="3" strokeLinejoin="round" />
      <rect x="63.5" y="76" width="73" height="8" fill="var(--jollof)" />
      <path d="M56 56a44 10 0 0 1 88 0z" fill="var(--sun)" stroke="var(--indigo)" strokeWidth="3" strokeLinejoin="round" />
      <circle cx="100" cy="44" r="5" fill="var(--jollof)" />
      <path d="M62 66h-10a5 5 0 0 0 0 10h10M138 66h10a5 5 0 0 1 0 10h-10" fill="none" stroke="var(--indigo)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function SceneWorkouts() {
  return (
    <svg viewBox="0 0 200 130" aria-hidden="true" focusable="false">
      <ellipse cx="100" cy="118" rx="76" ry="6" fill="var(--indigo-soft)" />
      <g>
        <rect x="26" y="74" width="9" height="30" rx="3" fill="var(--sun)" />
        <rect x="35" y="68" width="12" height="42" rx="4" fill="var(--jollof)" />
        <rect x="47" y="85" width="54" height="8" rx="4" fill="var(--indigo)" />
        <rect x="101" y="68" width="12" height="42" rx="4" fill="var(--jollof)" />
        <rect x="113" y="74" width="9" height="30" rx="3" fill="var(--sun)" />
      </g>
      <g>
        <path d="M144 70c0-16 28-16 28 0" fill="none" stroke="var(--indigo)" strokeWidth="6" strokeLinecap="round" />
        <circle cx="158" cy="92" r="22" fill="var(--indigo)" />
        <circle cx="158" cy="92" r="9" fill="var(--indigo-soft)" opacity=".35" />
      </g>
    </svg>
  );
}

function SceneProgress() {
  return (
    <svg viewBox="0 0 200 130" aria-hidden="true" focusable="false">
      <ellipse cx="100" cy="118" rx="62" ry="6" fill="var(--indigo-soft)" />
      <rect x="54" y="24" width="92" height="86" rx="22" fill="var(--surface)" stroke="var(--indigo)" strokeWidth="3" />
      <path d="M72 62a28 28 0 0 1 56 0z" fill="var(--indigo-soft)" stroke="var(--indigo)" strokeWidth="2.5" strokeLinejoin="round" />
      <g stroke="var(--indigo)" strokeWidth="2" strokeLinecap="round">
        <path d="M76 56l4 2M100 38v5M124 56l-4 2" />
      </g>
      <path className="needle" d="M100 62L114 44" stroke="var(--jollof)" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="100" cy="62" r="4" fill="var(--jollof)" />
      <rect x="76" y="82" width="20" height="14" rx="6" fill="var(--indigo-soft)" />
      <rect x="104" y="82" width="20" height="14" rx="6" fill="var(--indigo-soft)" />
    </svg>
  );
}

export type SceneKind = 'meals' | 'workouts' | 'progress';

const SCENES: Record<SceneKind, () => ReactNode> = {
  meals: SceneMeals,
  workouts: SceneWorkouts,
  progress: SceneProgress,
};

export function TabIllustration({ tab }: { tab: SceneKind | 'plan' | 'profile' }) {
  const Scene = tab === 'plan' || tab === 'profile' ? null : SCENES[tab];
  return (
    <span aria-hidden="true" className={`tab-illustration tab-illustration-${tab}`}>
      {Scene ? <Scene /> : <Icon name={tab === 'plan' ? 'target' : 'user'} size={24} />}
    </span>
  );
}

export function EmptyState({ kind, title, children, action }: { kind: SceneKind; title: string; children: ReactNode; action?: ReactNode }) {
  const Scene = SCENES[kind];
  return (
    <section className="card empty">
      <div className="empty-art">
        <Scene />
      </div>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </section>
  );
}
