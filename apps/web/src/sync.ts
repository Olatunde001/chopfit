import { sortEntries, validateEntry, type WeightEntry } from '@mealprep/core';
import { cloudConfigured } from './config.ts';
import { CloudError, getSession, rest, SYNC_USER_KEY } from './cloud.ts';
import { LocalWeightRepository, type WeightRepository } from './repository.ts';

// ---- Weight log: stored on the device, mirrored to the cloud when signed in ------------------

interface WeightRow {
  id: string;
  date: string;
  weight_kg: number | string;
}

const fromRow = (r: WeightRow): WeightEntry => ({ id: r.id, date: r.date, weightKg: Number(r.weight_kg) });

let activeLocal: LocalWeightRepository | null = null;

export class SyncedWeightRepository implements WeightRepository {
  constructor(private readonly local: LocalWeightRepository) {
    activeLocal = local;
  }

  private get online(): boolean {
    return cloudConfigured() && getSession() !== null;
  }

  private async cloudList(): Promise<WeightEntry[]> {
    const rows = (await rest('weights?select=id,date,weight_kg&order=date.asc')) as WeightRow[] | null;
    return (rows ?? []).map(fromRow);
  }

  /** Cloud entries win for a shared date; dates only on this device are uploaded. */
  async list(): Promise<WeightEntry[]> {
    const local = await this.local.list();
    if (!this.online) return local;
    try {
      const cloud = await this.cloudList();
      const known = new Set(cloud.map((e) => e.date));
      const onlyHere = local.filter((e) => !known.has(e.date));
      if (onlyHere.length > 0) {
        await rest('weights?on_conflict=user_id,date', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(onlyHere.map((e) => ({ date: e.date, weight_kg: e.weightKg }))),
        });
      }
      const merged = onlyHere.length > 0 ? await this.cloudList() : cloud;
      this.local.replaceAll(merged);
      return sortEntries(merged);
    } catch {
      return local;
    }
  }

  async upsert(input: { date: string; weightKg: number }): Promise<WeightEntry> {
    validateEntry(input);
    const saved = await this.local.upsert(input);
    if (!this.online) return saved;
    try {
      await rest('weights?on_conflict=user_id,date', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ date: input.date, weight_kg: input.weightKg }),
      });
      const merged = await this.list();
      return merged.find((e) => e.date === input.date) ?? saved;
    } catch {
      return saved; // kept on this device; uploaded on the next successful sync
    }
  }

  async remove(id: string): Promise<void> {
    await this.local.remove(id);
    if (!this.online) return;
    try {
      await rest(`weights?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch {
      /* it may reappear after the next sync if the server could not be reached */
    }
  }
}

// ---- Settings: profile, workout options, ticks, oil level ------------------------------------

const PREF_KEYS = [
  'fitplan.profile.v1',
  'fitplan.workout.settings.v1',
  'fitplan.workout.done.v1',
  'fitplan.oil.v1',
  'fitplan.shopping.ticked.v1',
] as const;

function snapshot(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of PREF_KEYS) {
    try {
      const v = localStorage.getItem(k);
      if (v !== null) out[k] = v;
    } catch {
      /* skip */
    }
  }
  return out;
}

function apply(data: Record<string, string>): void {
  for (const k of PREF_KEYS) {
    try {
      if (typeof data[k] === 'string') localStorage.setItem(k, data[k]);
      else localStorage.removeItem(k);
    } catch {
      /* skip */
    }
  }
}

export function clearDeviceData(): void {
  activeLocal?.reset();
  for (const k of [...PREF_KEYS, 'fitplan.weights.v1']) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* skip */
    }
  }
}

let lastPushed = '';

async function pushPrefs(): Promise<void> {
  const body = JSON.stringify(snapshot());
  if (body === lastPushed) return;
  await rest('user_data?on_conflict=user_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ data: JSON.parse(body), updated_at: new Date().toISOString() }),
  });
  lastPushed = body;
}

export type SyncOutcome = 'ok' | 'loaded_from_cloud' | 'offline';

/**
 * Run after sign-in and on startup. Weights merge by date (see SyncedWeightRepository).
 * Settings: if this device last synced a different account, its data is cleared first; the first
 * time an account is used on a device, saved cloud settings win over what is on the device.
 */
export async function syncOnStart(): Promise<SyncOutcome> {
  const s = getSession();
  if (!cloudConfigured() || !s) return 'ok';
  try {
    let previous: string | null = null;
    try {
      previous = localStorage.getItem(SYNC_USER_KEY);
    } catch {
      /* treat as first sync */
    }
    const switched = Boolean(previous && previous !== s.userId);
    if (switched) clearDeviceData();

    const rows = (await rest('user_data?select=data')) as { data: Record<string, string> }[] | null;
    const cloud = rows?.[0]?.data;
    let loaded = false;
    if (cloud && Object.keys(cloud).length > 0 && previous !== s.userId) {
      apply(cloud);
      loaded = true;
    }
    try {
      localStorage.setItem(SYNC_USER_KEY, s.userId);
    } catch {
      /* skip */
    }
    lastPushed = loaded ? JSON.stringify(snapshot()) : '';
    await pushPrefs();
    return loaded || switched ? 'loaded_from_cloud' : 'ok';
  } catch (err) {
    if (err instanceof CloudError) return 'offline';
    return 'offline';
  }
}

export { pushPrefs };
