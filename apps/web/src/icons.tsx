import type { ReactNode } from 'react';

export type IconName =
  | 'target'
  | 'bowl'
  | 'dumbbell'
  | 'trend'
  | 'sunrise'
  | 'plate'
  | 'fruit'
  | 'moon'
  | 'pulse'
  | 'sprout'
  | 'scale'
  | 'cart'
  | 'chat'
  | 'user';

// Simple stroke icons on a 24 x 24 grid, drawn for this app.
const PATHS: Record<IconName, ReactNode> = {
  chat: (
    <>
      <path d="M4 5h16v11H9l-5 4z" />
      <path d="M8 9.5h8M8 12.5h5" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20c0-3.6 3-6 7-6s7 2.4 7 6" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
    </>
  ),
  bowl: (
    <>
      <path d="M3 12h18c0 4.5-4 8-9 8s-9-3.5-9-8z" />
      <path d="M8 8.5c0-1.6 1.6-1.6 1.6-3.2M12.5 8.5c0-1.6 1.6-1.6 1.6-3.2M17 8.5c0-1.3 1.1-1.3 1.1-2.6" />
    </>
  ),
  dumbbell: <path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />,
  trend: (
    <>
      <path d="M3 17l6-6 4 4 8-8" />
      <path d="M15 7h6v6" />
    </>
  ),
  sunrise: (
    <>
      <path d="M3 19h18" />
      <path d="M7 19a5 5 0 0 1 10 0" />
      <path d="M12 6v3M4.9 10.9l2 1.6M19.1 10.9l-2 1.6" />
    </>
  ),
  plate: (
    <>
      <ellipse cx="12" cy="15.5" rx="9" ry="4.5" />
      <ellipse cx="12" cy="15" rx="4.5" ry="2" />
      <path d="M9 10c0-1.4 1.2-1.4 1.2-2.8M14 10c0-1.4 1.2-1.4 1.2-2.8" />
    </>
  ),
  fruit: (
    <>
      <path d="M12 8.5c-3.5-2.5-8 0-7 5 .9 4.2 4 7 7 5.2 3 1.8 6.1-1 7-5.2 1-5-3.5-7.5-7-5z" />
      <path d="M12 8.5c0-2.2 1-3.6 3-4.5" />
    </>
  ),
  moon: <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" />,
  pulse: <path d="M3 12h4l2.5-6 4 12 2.5-6H21" />,
  sprout: (
    <>
      <path d="M12 21v-9" />
      <path d="M12 12c0-4 3-6.5 8-6.5 0 4.5-3 6.5-8 6.5z" />
      <path d="M12 15c0-3-2.2-5-6.5-5 0 3.5 2.4 5 6.5 5z" />
    </>
  ),
  scale: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
      <path d="M8 11a4 4 0 0 1 8 0z" />
      <path d="M12 11l1.6-2.2" />
    </>
  ),
  cart: (
    <>
      <path d="M3 4h2.2l2.3 10.5h10.2L20 7.5H6.2" />
      <circle cx="9" cy="19" r="1.4" />
      <circle cx="17" cy="19" r="1.4" />
    </>
  ),
};

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
