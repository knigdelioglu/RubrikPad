import type { EntityStoreName } from './rubrikDb.ts';

export const SYNC_CHANNEL_NAME = 'rubrikpad_db_sync_v4';
export const SYNC_PING_STORAGE_KEY = 'rubrikpad_db_ping_v4';

export interface CrossTabCommitEvent {
  type: 'committed';
  revision: number;
  tabId: string;
  changedStores: EntityStoreName[];
  timestamp: number;
}

const currentTabId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

let sharedChannel: BroadcastChannel | null = null;

function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!sharedChannel) {
    try {
      sharedChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      (sharedChannel as unknown as { unref?: () => void }).unref?.();
    } catch {
      return null;
    }
  }
  return sharedChannel;
}

export function closeSyncChannel(): void {
  if (sharedChannel) {
    try {
      sharedChannel.close();
    } catch {
      // ignore
    }
    sharedChannel = null;
  }
}

/**
 * Broadcasts a tiny (< 120 bytes) commit notification to sibling tabs so they can
 * reload directly from IndexedDB without ever copying app data into localStorage.
 */
export function notifySiblingTabsOfCommit(
  revision: number,
  changedStores: EntityStoreName[]
): void {
  const payload: CrossTabCommitEvent = {
    type: 'committed',
    revision,
    tabId: currentTabId,
    changedStores,
    timestamp: Date.now(),
  };

  const channel = getBroadcastChannel();
  if (channel) {
    try {
      channel.postMessage(payload);
      return;
    } catch {
      // Fall through to lightweight localStorage ping
    }
  }

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(SYNC_PING_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Best-effort notification only
    }
  }
}

/**
 * Subscribes to lightweight commit notifications from other browser tabs.
 */
export function subscribeToSiblingTabCommits(
  onRemoteCommit: (event: CrossTabCommitEvent) => void
): () => void {
  const cleanups: Array<() => void> = [];
  const channel = getBroadcastChannel();

  if (channel) {
    const handleMessage = (ev: MessageEvent<unknown>) => {
      const data = ev.data as Partial<CrossTabCommitEvent> | null;
      if (
        !data ||
        data.type !== 'committed' ||
        typeof data.revision !== 'number' ||
        data.tabId === currentTabId
      ) {
        return;
      }
      onRemoteCommit({
        type: 'committed',
        revision: data.revision,
        tabId: String(data.tabId || ''),
        changedStores: Array.isArray(data.changedStores)
          ? (data.changedStores as EntityStoreName[])
          : [],
        timestamp: typeof data.timestamp === 'number' ? data.timestamp : Date.now(),
      });
    };
    channel.addEventListener('message', handleMessage);
    cleanups.push(() => channel.removeEventListener('message', handleMessage));
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    const handleStoragePing = (e: StorageEvent) => {
      if (e.key !== SYNC_PING_STORAGE_KEY || !e.newValue) return;
      try {
        const data = JSON.parse(e.newValue) as Partial<CrossTabCommitEvent>;
        if (
          data.type !== 'committed' ||
          typeof data.revision !== 'number' ||
          data.tabId === currentTabId
        ) {
          return;
        }
        onRemoteCommit({
          type: 'committed',
          revision: data.revision,
          tabId: String(data.tabId || ''),
          changedStores: Array.isArray(data.changedStores)
            ? (data.changedStores as EntityStoreName[])
            : [],
          timestamp: typeof data.timestamp === 'number' ? data.timestamp : Date.now(),
        });
      } catch {
        // Ignore malformed ping
      }
    };
    window.addEventListener('storage', handleStoragePing);
    cleanups.push(() => window.removeEventListener('storage', handleStoragePing));
  }

  return () => {
    for (const cleanup of cleanups) {
      cleanup();
    }
  };
}
