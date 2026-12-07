/**
 * IndexedDB（berryscan_local）— 画像専用ストア
 *  local_images   : 画像・サムネイル
 *  analysis_cache : 解析結果のローカル索引（スコア等）
 * Firestore には画像を保存しない。
 */
import type { AnalysisCacheEntry, LocalImage } from '../types';

const DB_NAME = 'berryscan_local';
const DB_VERSION = 1;
const STORE_IMAGES = 'local_images';
const STORE_CACHE = 'analysis_cache';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('このブラウザでは IndexedDB を利用できません。'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_IMAGES)) {
        db.createObjectStore(STORE_IMAGES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CACHE)) {
        const store = db.createObjectStore(STORE_CACHE, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt');
        store.createIndex('linkedImageId', 'linkedImageId');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB を開けませんでした。'));
    req.onblocked = () => reject(new Error('IndexedDB が他のタブで使用中です。'));
  });
  return dbPromise;
}

function tx<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(store, mode);
        const request = run(transaction.objectStore(store));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('IndexedDB の操作に失敗しました。'));
      }),
  );
}

export const imageDb = {
  async putImage(image: LocalImage): Promise<void> {
    await tx(STORE_IMAGES, 'readwrite', (s) => s.put(image));
  },
  async getImage(id: string): Promise<LocalImage | null> {
    const row = await tx<LocalImage | undefined>(STORE_IMAGES, 'readonly', (s) => s.get(id));
    return row ?? null;
  },
  async deleteImage(id: string): Promise<void> {
    await tx(STORE_IMAGES, 'readwrite', (s) => s.delete(id));
  },
  async listImages(): Promise<LocalImage[]> {
    return tx<LocalImage[]>(STORE_IMAGES, 'readonly', (s) => s.getAll());
  },
  async putCache(entry: AnalysisCacheEntry): Promise<void> {
    await tx(STORE_CACHE, 'readwrite', (s) => s.put(entry));
  },
  async getCache(id: string): Promise<AnalysisCacheEntry | null> {
    const row = await tx<AnalysisCacheEntry | undefined>(STORE_CACHE, 'readonly', (s) => s.get(id));
    return row ?? null;
  },
  async listCache(): Promise<AnalysisCacheEntry[]> {
    const rows = await tx<AnalysisCacheEntry[]>(STORE_CACHE, 'readonly', (s) => s.getAll());
    return rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  },
  async deleteCache(id: string): Promise<void> {
    await tx(STORE_CACHE, 'readwrite', (s) => s.delete(id));
  },
  async deleteManyCache(ids: string[]): Promise<void> {
    await openDb().then(
      (db) =>
        new Promise<void>((resolve, reject) => {
          const transaction = db.transaction([STORE_IMAGES, STORE_CACHE], 'readwrite');
          const images = transaction.objectStore(STORE_IMAGES);
          const cache = transaction.objectStore(STORE_CACHE);
          ids.forEach((id) => {
            images.delete(id);
            cache.delete(id);
          });
          transaction.oncomplete = () => resolve();
          transaction.onerror = () => reject(transaction.error ?? new Error('削除に失敗しました。'));
        }),
    );
  },
  async clearImages(): Promise<void> {
    await tx(STORE_IMAGES, 'readwrite', (s) => s.clear());
    await tx(STORE_CACHE, 'readwrite', (s) => s.clear());
  },
  async estimate(): Promise<{ usage: number; quota: number } | null> {
    if (!navigator.storage?.estimate) return null;
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    return { usage, quota };
  },
};
