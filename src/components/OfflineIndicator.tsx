import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, UploadCloud, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  flushOfflineQueue,
  getOfflineQueue,
  OFFLINE_QUEUE_EVENT,
} from '../services/offlineQueue';
import { type UserProfile } from '../types/accident';

interface OfflineIndicatorProps {
  currentUser?: UserProfile | null;
  onSynced?: (message: string) => void;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  currentUser,
  onSynced,
}) => {
  const isOnline = useOnlineStatus();
  const [pendingCount, setPendingCount] = useState<number>(() => getOfflineQueue().length);
  const [syncing, setSyncing] = useState(false);

  const refreshCount = useCallback(() => {
    setPendingCount(getOfflineQueue().length);
  }, []);

  useEffect(() => {
    refreshCount();
    const handler = () => refreshCount();
    window.addEventListener(OFFLINE_QUEUE_EVENT, handler);
    window.addEventListener('storage', handler);
    return () => {
      window.removeEventListener(OFFLINE_QUEUE_EVENT, handler);
      window.removeEventListener('storage', handler);
    };
  }, [refreshCount]);

  const handleSyncNow = useCallback(async () => {
    if (!currentUser || syncing || !isOnline) return;
    if (getOfflineQueue().length === 0) return;

    setSyncing(true);
    try {
      const res = await flushOfflineQueue(currentUser);
      refreshCount();
      if (res.syncedCount > 0 && onSynced) {
        onSynced(`ซิงก์ข้อมูลค้างส่งขึ้นคลาวด์แล้ว ${res.syncedCount} รายการ`);
      } else if (res.lastError && onSynced) {
        onSynced(`ซิงก์ไม่สำเร็จบางรายการ: ${res.lastError}`);
      }
    } finally {
      setSyncing(false);
    }
  }, [currentUser, syncing, isOnline, refreshCount, onSynced]);

  // Auto-flush queue when connectivity returns for authorized user
  useEffect(() => {
    if (
      isOnline &&
      pendingCount > 0 &&
      currentUser &&
      currentUser.status === 'active' &&
      (currentUser.role === 'admin' || currentUser.role === 'officer')
    ) {
      void handleSyncNow();
    }
  }, [isOnline, pendingCount, currentUser, handleSyncNow]);

  if (isOnline && pendingCount === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`no-print fixed bottom-20 left-4 z-50 flex flex-wrap items-center gap-2.5 rounded-lg border px-3.5 py-2 text-xs font-medium text-white shadow-lg lg:bottom-4 ${
        isOnline
          ? 'border-sky-400 bg-sky-700'
          : 'border-amber-300 bg-amber-600'
      }`}
    >
      {isOnline ? (
        <UploadCloud className="h-4 w-4 shrink-0" />
      ) : (
        <WifiOff className="h-4 w-4 shrink-0" />
      )}

      <span>
        {!isOnline && pendingCount > 0
          ? `โหมดออฟไลน์ — คิวรอซิงก์ ${pendingCount} รายการในเครื่อง`
          : !isOnline
            ? 'โหมดออฟไลน์ — บันทึกลงคิวเครื่องและจะซิงก์เมื่อมีสัญญาณ'
            : `มีข้อมูลค้างซิงก์ ${pendingCount} รายการ`}
      </span>

      {isOnline && pendingCount > 0 && currentUser && (
        <button
          type="button"
          disabled={syncing}
          onClick={() => void handleSyncNow()}
          className="inline-flex min-h-[28px] items-center gap-1 rounded bg-white/20 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/30 disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'กำลังซิงก์...' : 'ซิงก์ทันที'}</span>
        </button>
      )}
    </div>
  );
};
