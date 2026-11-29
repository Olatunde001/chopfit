import { appStorage } from './deviceData.ts';
import { sortEntries, validateEntry, type WeightEntry } from '@mealprep/core';

/**
 * Storage contract for weight entries. The UI depends only on this interface, so the
 * on-device implementation below can later be replaced by an API-backed one.
 */
export interface WeightRepository {
  list(): Promise<WeightEntry[]>;
  /** Adds an entry; an existing entry for the same date is replaced. */
  upsert(input: { date: string; weightKg: number }): Promise<WeightEntry>;
  remove(id: string): Promise<void>;
}

const STORAGE_KEY = 'fitplan.weights.v1';

function newId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function isEntry(value: unknown): value is WeightEntry {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.id === 'string' && typeof v.date === 'string' && typeof v.weightKg === 'number';
}

export class LocalWeightRepository implements WeightRepository {
  /** Fallback used when browser storage is unavailable (e.g. private mode). */
  private memory: WeightEntry[] = [];
  /** True only after a failed save, when the in-memory copy is newer than what is stored. */
  private memoryAhead = false;

  private read(): WeightEntry[] {
    try {
      const raw = appStorage.getItem(STORAGE_KEY);
      if (raw === null) return this.memoryAhead ? this.memory : [];
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(isEntry) : [];
    } catch {
      return this.memory;
    }
  }

  /** Forget everything held in memory (used when another account takes over this device). */
  reset(): void {
    this.memory = [];
    this.memoryAhead = false;
  }

  private write(entries: WeightEntry[]): void {
    this.memory = entries;
    try {
      appStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
      this.memoryAhead = false;
    } catch {
      this.memoryAhead = true;
      /* keep the in-memory copy so the session still works */
    }
  }

  async list(): Promise<WeightEntry[]> {
    return sortEntries(this.read());
  }

  async upsert(input: { date: string; weightKg: number }): Promise<WeightEntry> {
    validateEntry(input);
    const entries = this.read();
    const existing = entries.find((e) => e.date === input.date);
    const saved: WeightEntry = { id: existing?.id ?? newId(), date: input.date, weightKg: input.weightKg };
    this.write([...entries.filter((e) => e.date !== input.date), saved]);
    return saved;
  }

  async remove(id: string): Promise<void> {
    this.write(this.read().filter((e) => e.id !== id));
  }

  /** Replaces everything stored on this device (used when syncing from the cloud). */
  replaceAll(entries: WeightEntry[]): void {
    this.write(entries);
  }
}
