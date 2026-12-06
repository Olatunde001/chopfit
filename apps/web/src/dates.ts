import { useEffect, useState } from 'react';
import { dayNumber } from '@mealprep/core';

const DAY_MS = 86_400_000;

export function localDate(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function dateAt(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export function currentWeek(today: string) {
  const day = dayNumber(today);
  const todayIndex = ((day + 3) % 7 + 7) % 7;
  const monday = day - todayIndex;
  return { monday, weekStart: dateAt(monday), todayIndex };
}

export function formatDate(date: string, options: Intl.DateTimeFormatOptions = {}) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short', day: 'numeric', ...options, timeZone: 'UTC',
  }).format(dayNumber(date) * DAY_MS);
}

export function useLocalToday() {
  const [today, setToday] = useState(() => localDate());
  useEffect(() => {
    let timer: number;
    const refresh = () => {
      window.clearTimeout(timer);
      const now = new Date();
      setToday(localDate(now));
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = window.setTimeout(refresh, midnight.getTime() - now.getTime());
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return today;
}
