import {
  type IncidentDraftInput,
  saveIncidentWithPII,
  type VictimPIIDraftInput,
} from './accidentService';
import { type UserProfile } from '../types/accident';

export interface OfflineIncidentDraft {
  tempId: string;
  incidentInput: IncidentDraftInput;
  piiInput: VictimPIIDraftInput;
  createdAtIso: string;
}

const STORAGE_KEY = 'rti_offline_queue_v1';
export const OFFLINE_QUEUE_EVENT = 'rti-offline-queue-changed';

function emitQueueChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT));
  }
}

export function getOfflineQueue(): OfflineIncidentDraft[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineIncidentDraft[]) : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(items: OfflineIncidentDraft[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    emitQueueChange();
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function enqueueOfflineIncident(
  incidentInput: IncidentDraftInput,
  piiInput: VictimPIIDraftInput
): OfflineIncidentDraft {
  const item: OfflineIncidentDraft = {
    tempId: `off_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    incidentInput,
    piiInput,
    createdAtIso: new Date().toISOString(),
  };
  const current = getOfflineQueue();
  writeOfflineQueue([...current, item]);
  return item;
}

export function removeOfflineIncident(tempId: string): void {
  const next = getOfflineQueue().filter((item) => item.tempId !== tempId);
  writeOfflineQueue(next);
}

export async function flushOfflineQueue(
  actor: UserProfile
): Promise<{ syncedCount: number; remainingCount: number; lastError: string | null }> {
  const queue = getOfflineQueue();
  if (queue.length === 0) {
    return { syncedCount: 0, remainingCount: 0, lastError: null };
  }

  let syncedCount = 0;
  let lastError: string | null = null;
  const remaining: OfflineIncidentDraft[] = [];

  for (let i = 0; i < queue.length; i++) {
    const draft = queue[i];
    try {
      await saveIncidentWithPII(null, draft.incidentInput, draft.piiInput, actor);
      syncedCount += 1;
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'ไม่สามารถซิงก์ข้อมูลค้างส่งได้';
      remaining.push(...queue.slice(i));
      break;
    }
  }

  writeOfflineQueue(remaining);
  return {
    syncedCount,
    remainingCount: remaining.length,
    lastError,
  };
}
