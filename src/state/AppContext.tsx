import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import type { AnalysisRecord, NewAnalysisInput, RepositoryMode, SortOrder, StoredSettings } from '../types';
import { repository } from '../lib/repository';
import { bumpAnalysisCount, loadSettings, saveSettings } from '../lib/settings';

type ToastTone = 'success' | 'error' | 'info';
type Toast = { id: number; message: string; tone: ToastTone };

type AppContextValue = {
  records: AnalysisRecord[];
  loading: boolean;
  error: string | null;
  mode: RepositoryMode;
  settings: StoredSettings;
  pending: number;
  hasMore: boolean;
  totalCount: number;
  sort: SortOrder;
  refresh: (sort?: SortOrder) => Promise<void>;
  loadMore: () => Promise<void>;
  addRecord: (input: NewAnalysisInput) => Promise<{ record: AnalysisRecord; warning?: string }>;
  updateRecord: (id: string, patch: Partial<AnalysisRecord>) => Promise<void>;
  deleteRecord: (id: string) => Promise<void>;
  deleteRecords: (ids: string[]) => Promise<void>;
  syncPending: () => Promise<void>;
  updateSettings: (patch: Partial<StoredSettings>) => void;
  notify: (message: string, tone?: ToastTone) => void;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [records, setRecords] = useState<AnalysisRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<StoredSettings>(() => loadSettings());
  const [pending, setPending] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [sort, setSort] = useState<SortOrder>('newest');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const after = useRef<string | null>(null);
  const toastId = useRef(0);
  const timers = useRef<number[]>([]);

  const notify = useCallback((message: string, tone: ToastTone = 'info') => {
    toastId.current += 1;
    const id = toastId.current;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    timers.current.push(window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5600));
  }, []);

  const refresh = useCallback(async (nextSort: SortOrder = 'newest') => {
    setLoading(true);
    setSort(nextSort);
    try {
      const page = await repository.page({ sort: nextSort });
      setRecords(page.records);
      after.current = page.nextAfter;
      setHasMore(page.hasMore);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'データの取得に失敗しました。');
    } finally {
      setLoading(false);
    }
    void repository.count().then(setTotalCount).catch(() => undefined);
    void repository.pendingCount().then(setPending);
  }, []);

  const loadMore = useCallback(async () => {
    if (!hasMore) return;
    const page = await repository.page({ after: after.current, sort });
    after.current = page.nextAfter;
    setHasMore(page.hasMore);
    setRecords((prev) => {
      const map = new Map(prev.map((r) => [r.id, r]));
      page.records.forEach((r) => map.set(r.id, r));
      return [...map.values()];
    });
  }, [hasMore, sort]);

  useEffect(() => {
    void repository.ensureCollection();
    void refresh('newest');
    return () => timers.current.forEach((t) => window.clearTimeout(t));
  }, [refresh]);

  const addRecord = useCallback(
    async (input: NewAnalysisInput) => {
      const result = await repository.create(input);
      setRecords((prev) => [result.record, ...prev.filter((r) => r.id !== result.record.id)]);
      setTotalCount((c) => c + 1);
      const count = bumpAnalysisCount();
      const next = { ...loadSettings(), analysisCount: count };
      saveSettings(next);
      setSettings(next);
      setPending(await repository.pendingCount());
      if (result.warning) notify(result.warning, 'error');
      return result;
    },
    [notify],
  );

  const updateRecord = useCallback(
    async (id: string, patch: Partial<AnalysisRecord>) => {
      try {
        const updated = await repository.update(id, patch);
        setRecords((prev) => prev.map((r) => (r.id === id ? updated : r)));
        notify('記録を更新しました', 'success');
      } catch (err) {
        notify(err instanceof Error ? err.message : '更新に失敗しました', 'error');
        throw err;
      }
    },
    [notify],
  );

  const deleteRecord = useCallback(
    async (id: string) => {
      try {
        await repository.remove(id);
        setRecords((prev) => prev.filter((r) => r.id !== id));
        setTotalCount((c) => Math.max(0, c - 1));
        notify('解析記録を削除しました', 'success');
      } catch (err) {
        notify(err instanceof Error ? err.message : '削除に失敗しました', 'error');
        throw err;
      }
    },
    [notify],
  );

  const deleteRecords = useCallback(
    async (ids: string[]) => {
      try {
        const n = await repository.removeMany(ids);
        setRecords((prev) => prev.filter((r) => !ids.includes(r.id)));
        setTotalCount((c) => Math.max(0, c - n));
        notify(`${n}件の記録を削除しました`, 'success');
      } catch (err) {
        notify(err instanceof Error ? err.message : '一括削除に失敗しました', 'error');
        throw err;
      }
    },
    [notify],
  );

  const syncPending = useCallback(async () => {
    const result = await repository.retryPending();
    setPending(await repository.pendingCount());
    if (result.failed) notify(`${result.failed}件を送信できませんでした。時間をおいて再試行してください。`, 'error');
    else if (result.synced) {
      notify(`${result.synced}件を Firestore へ送信しました`, 'success');
      await refresh(sort);
    } else notify('未同期のデータはありません', 'info');
  }, [notify, refresh, sort]);

  const updateSettings = useCallback((patch: Partial<StoredSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      records,
      loading,
      error,
      mode: repository.mode,
      settings,
      pending,
      hasMore,
      totalCount,
      sort,
      refresh,
      loadMore,
      addRecord,
      updateRecord,
      deleteRecord,
      deleteRecords,
      syncPending,
      updateSettings,
      notify,
    }),
    [records, loading, error, settings, pending, hasMore, totalCount, sort, refresh, loadMore, addRecord, updateRecord, deleteRecord, deleteRecords, syncPending, updateSettings, notify],
  );

  return (
    <AppContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--safe-bottom)+4.5rem)] z-[80] flex flex-col items-center gap-2 px-3 md:bottom-6">
        {toasts.map((toast) => (
          <div key={toast.id} role="status" className="pointer-events-auto flex w-full max-w-md items-start gap-2.5 rounded-xl border border-ink-200 bg-white px-3.5 py-3 text-[13px] leading-relaxed text-ink-800 shadow-lg">
            {toast.tone === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : toast.tone === 'error' ? (
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-berry-600" />
            ) : (
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" />
            )}
            <p className="flex-1">{toast.message}</p>
            <button type="button" aria-label="通知を閉じる" className="rounded p-0.5 text-ink-400 hover:bg-ink-100" onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

/** 記録の画像 URL（IndexedDB の Blob → ObjectURL） */
export function useRecordImages(record: AnalysisRecord | null) {
  const [src, setSrc] = useState<{ image: string | null; thumbnail: string | null }>({ image: null, thumbnail: null });
  useEffect(() => {
    let alive = true;
    if (!record) return;
    void repository.imageUrl(record.id).then((urls) => {
      if (alive) setSrc(urls);
    });
    return () => {
      alive = false;
    };
  }, [record]);
  return src;
}
