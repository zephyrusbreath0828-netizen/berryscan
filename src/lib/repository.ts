/**
 * データリポジトリ
 * - 解析結果 → Firestore（analysis_records）
 * - 画像・サムネイル → IndexedDB（berryscan_local/local_images）
 * - マスク・輪郭・編集履歴 → IndexedDB（berryscan_local/analysis_masks）
 * - 保存失敗時は端末の未同期キュー（localStorage）へ退避
 * - v1.0.0 のレコードは読み込み時に v1.1.0 形式へ非破壊マイグレーション
 */
import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit as fsLimit,
  orderBy,
  query,
  setDoc,
  startAfter,
  updateDoc,
  writeBatch,
  type QueryConstraint,
} from 'firebase/firestore';
import {
  ANALYSIS_MODES,
  isAnalysisMode,
  type AnalysisMode,
  type AnalysisRecord,
  type NewAnalysisInput,
  type RepositoryMode,
  type SortOrder,
} from '../types';
import { COLLECTION, db, isFirebaseConfigured } from './firebase';
import { imageDb } from './db';
import { withV110Defaults } from './migrate';

const LOCAL_RECORDS_KEY = 'berryscan:local_records';
const PENDING_KEY = 'berryscan:pending_records';
const MIGRATION_KEY = 'berryscan:migration:v110';
const PAGE_SIZE = 24;

export const repositoryMode: RepositoryMode = isFirebaseConfigured && db ? 'firebase' : 'local';

const objectUrls = new Map<string, string>();

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 容量超過などは無視（Firestore 側にデータがある） */
  }
}

const num = (v: unknown, fallback = 0): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);

function localRecords(): AnalysisRecord[] {
  return readJson<AnalysisRecord[]>(LOCAL_RECORDS_KEY, []).map((r) => withV110Defaults(r));
}

function pendingRecords(): AnalysisRecord[] {
  return readJson<AnalysisRecord[]>(PENDING_KEY, []).map((r) => withV110Defaults(r));
}

/** 端末内の旧形式レコードを一度だけ書き戻す（値は変えない） */
export function migrateLocalRecords(): number {
  try {
    if (localStorage.getItem(MIGRATION_KEY)) return 0;
    const rows = readJson<AnalysisRecord[]>(LOCAL_RECORDS_KEY, []);
    const pending = readJson<AnalysisRecord[]>(PENDING_KEY, []);
    let updated = 0;
    const nextRows = rows.map((r) => {
      if (isAnalysisMode((r as Partial<AnalysisRecord>).analysisMode)) return r;
      updated += 1;
      return withV110Defaults(r);
    });
    const nextPending = pending.map((r) => {
      if (isAnalysisMode((r as Partial<AnalysisRecord>).analysisMode)) return r;
      updated += 1;
      return withV110Defaults(r);
    });
    if (updated) {
      writeJson(LOCAL_RECORDS_KEY, nextRows);
      writeJson(PENDING_KEY, nextPending);
    }
    // Firestore 側は読み取り時に補完するため、ここではローカル分のみ対象
    localStorage.setItem(MIGRATION_KEY, new Date().toISOString());
    return updated;
  } catch {
    return 0;
  }
}

function saveLocalRecord(record: AnalysisRecord): void {
  const rows = localRecords().filter((r) => r.id !== record.id);
  rows.unshift(record);
  writeJson(LOCAL_RECORDS_KEY, rows);
}

function enqueuePending(record: AnalysisRecord): void {
  const rows = pendingRecords().filter((r) => r.id !== record.id);
  rows.unshift(record);
  writeJson(PENDING_KEY, rows);
}

function removePending(id: string): void {
  writeJson(PENDING_KEY, pendingRecords().filter((r) => r.id !== id));
}

function uuid(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `bs-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Firestore ドキュメント → アプリのレコード（v1.0.0 データも補完して返す） */
function toRecord(id: string, raw: Record<string, unknown>): AnalysisRecord {
  return withV110Defaults({ ...(raw as Partial<AnalysisRecord>), id: str(raw.id, id) || id, createdAt: str(raw.createdAt) });
}

/** レコード → Firestore ドキュメント（保存項目のみ） */
function toData(record: AnalysisRecord): Record<string, unknown> {
  const { id, ...rest } = record;
  return { id, ...rest };
}

function sortRecords(rows: AnalysisRecord[], sort: SortOrder): AnalysisRecord[] {
  const copy = [...rows];
  if (sort === 'score') return copy.sort((a, b) => b.colorScore - a.colorScore);
  if (sort === 'oldest') return copy.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  return copy.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export type PageResult = {
  records: AnalysisRecord[];
  hasMore: boolean;
  nextAfter: string | null;
};

export type CreateResult = { record: AnalysisRecord; warning?: string };

export const repository = {
  mode: repositoryMode,
  pageSize: PAGE_SIZE,

  /** 初回起動時に analysis_records コレクションを自動生成（空のときのみマーカーを作成） */
  async ensureCollection(): Promise<boolean> {
    migrateLocalRecords();
    if (!db) return false;
    try {
      const ref = doc(db, COLLECTION, '_bootstrap');
      const snap = await getDoc(ref);
      if (snap.exists()) return false;
      await setDoc(ref, {
        id: '_bootstrap',
        createdAt: new Date().toISOString(),
        varietyName: '_bootstrap',
        colorScore: 0,
        aValue: 0,
        redIndex: 0,
        analysisMode: 'fruit',
        bootstrap: true,
      });
      return true;
    } catch (err) {
      console.warn('コレクションの自動生成に失敗しました（初回保存時に作成されます）。', err);
      return false;
    }
  },

  /** ページング取得（1 ページ = 24 件） */
  async page(opts: { after?: string | null; sort?: SortOrder; limit?: number } = {}): Promise<PageResult> {
    const size = opts.limit ?? PAGE_SIZE;
    const sort = opts.sort ?? 'newest';
    const after = opts.after ?? null;

    if (!db) {
      const all = sortRecords([...pendingRecords(), ...localRecords()], sort);
      return { records: all.slice(0, size), hasMore: all.length > size, nextAfter: null };
    }

    try {
      const field = sort === 'score' ? 'colorScore' : 'createdAt';
      const direction = sort === 'oldest' ? 'asc' : 'desc';
      const constraints: QueryConstraint[] = [orderBy(field, direction)];
      if (after) constraints.push(startAfter(sort === 'score' ? Number(after) : after));
      constraints.push(fsLimit(size + 1));
      const snap = await getDocs(query(collection(db, COLLECTION), ...constraints));
      const docs = snap.docs.filter((d) => d.id !== '_bootstrap');
      const hasMore = docs.length > size;
      const pageDocs = hasMore ? docs.slice(0, size) : docs;
      const records = pageDocs.map((d) => toRecord(d.id, d.data() as Record<string, unknown>));
      const last = pageDocs[pageDocs.length - 1];
      const nextAfter = last
        ? String(sort === 'score' ? num((last.data() as Record<string, unknown>).colorScore) : str((last.data() as Record<string, unknown>).createdAt))
        : null;

      if (!after) {
        const queued = pendingRecords();
        const merged = [...queued.filter((p) => !records.some((r) => r.id === p.id)), ...records];
        return { records: sortRecords(merged, sort), hasMore, nextAfter };
      }
      return { records, hasMore, nextAfter: hasMore ? nextAfter : null };
    } catch (err) {
      console.warn('Firestore からの取得に失敗しました。端末内データを表示します。', err);
      const all = sortRecords([...pendingRecords(), ...localRecords()], sort);
      return { records: all.slice(0, size), hasMore: false, nextAfter: null };
    }
  },

  async get(id: string): Promise<AnalysisRecord | null> {
    const queued = pendingRecords().find((r) => r.id === id);
    if (queued) return queued;
    if (db) {
      try {
        const snap = await getDoc(doc(db, COLLECTION, id));
        if (snap.exists()) return toRecord(snap.id, snap.data() as Record<string, unknown>);
      } catch (err) {
        console.warn('記録の取得に失敗しました。', err);
      }
    }
    return localRecords().find((r) => r.id === id) ?? null;
  },

  /** 追加: 画像・マスクは IndexedDB、解析結果は Firestore */
  async create(input: NewAnalysisInput): Promise<CreateResult> {
    const id = input.recordId ?? uuid();
    const createdAt = new Date().toISOString();

    try {
      await imageDb.putImage({
        id,
        createdAt,
        imageBlob: input.imageBlob,
        imageName: input.imageName,
        thumbnailBlob: input.thumbnailBlob,
      });
      await imageDb.putMask({
        id,
        createdAt,
        width: input.maskWidth,
        height: input.maskHeight,
        maskBlob: input.maskBlob,
        contour: input.contour,
        editHistory: input.editHistory,
        segmentScores: {},
      });
      await imageDb.putCache({
        id,
        linkedImageId: id,
        colorScore: input.metrics.colorScore,
        redIndex: input.metrics.redIndex,
        aValue: input.metrics.aValue,
        createdAt,
        analysisMode: input.analysisMode,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : '端末内への画像保存に失敗しました。';
      throw new Error(`${message} 空き容量を確認して、もう一度お試しください。`);
    }

    const record: AnalysisRecord = {
      id,
      createdAt,
      varietyName: input.varietyName,
      plantId: input.plantId || null,
      fruitNo: input.fruitNo || null,
      measurementDate: input.measurementDate,
      cultivationGroup: input.cultivationGroup || null,
      comment: input.comment || null,
      rMean: input.metrics.rMean,
      gMean: input.metrics.gMean,
      bMean: input.metrics.bMean,
      hMean: input.metrics.hMean,
      sMean: input.metrics.sMean,
      vMean: input.metrics.vMean,
      lValue: input.metrics.lValue,
      aValue: input.metrics.aValue,
      bValue: input.metrics.bValue,
      redIndex: input.metrics.redIndex,
      redRatio: input.metrics.redRatio,
      colorVariance: input.metrics.colorVariance,
      colorScore: input.metrics.colorScore,
      deviceType: input.deviceType,
      captureDateTime: input.captureDateTime,
      lightingCondition: input.lightingCondition,
      analysisMode: input.analysisMode,
      confidenceScore: input.confidenceScore,
      maskArea: input.maskArea,
      manualCorrection: input.manualCorrection,
      peelRatio: input.peelRatio,
      coreRatio: input.coreRatio,
    };

    if (!db) {
      saveLocalRecord(record);
      return { record };
    }

    try {
      await setDoc(doc(db, COLLECTION, id), toData(record));
      return { record };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Firestore への保存に失敗しました。';
      enqueuePending(record);
      return {
        record,
        warning: `${message} — 解析結果は端末内に保存しました。通信が回復したら「未同期を再送」で送信できます。`,
      };
    }
  },

  /** 更新（メタデータのみ） */
  async update(
    id: string,
    patch: Partial<Pick<AnalysisRecord, 'varietyName' | 'plantId' | 'fruitNo' | 'measurementDate' | 'cultivationGroup' | 'comment' | 'lightingCondition'>>,
  ): Promise<AnalysisRecord> {
    const current = await repository.get(id);
    if (!current) throw new Error('更新対象の記録が見つかりませんでした。');
    const next: AnalysisRecord = { ...current, ...patch };
    if (db) {
      try {
        await updateDoc(doc(db, COLLECTION, id), { ...patch });
      } catch (err) {
        const message = err instanceof Error ? err.message : '更新に失敗しました。';
        throw new Error(`${message} 通信状況を確認してください。`);
      }
    }
    if (localRecords().some((r) => r.id === id)) saveLocalRecord(next);
    if (pendingRecords().some((r) => r.id === id)) {
      const rows = pendingRecords().map((r) => (r.id === id ? next : r));
      writeJson(PENDING_KEY, rows);
    }
    return next;
  },

  /** 個別削除（Firestore + 端末内画像/マスク + 索引） */
  async remove(id: string): Promise<void> {
    if (db) {
      try {
        await deleteDoc(doc(db, COLLECTION, id));
      } catch (err) {
        const message = err instanceof Error ? err.message : '削除に失敗しました。';
        throw new Error(`${message} 通信状況を確認してください。`);
      }
    }
    writeJson(LOCAL_RECORDS_KEY, localRecords().filter((r) => r.id !== id));
    removePending(id);
    await imageDb.deleteManyCache([id]);
    revokeUrls(id);
  },

  /** 一括削除（400 件ずつバッチ） */
  async removeMany(ids: string[]): Promise<number> {
    if (!ids.length) return 0;
    let deleted = 0;
    const firestore = db;
    if (firestore) {
      for (let i = 0; i < ids.length; i += 400) {
        const chunk = ids.slice(i, i + 400);
        const batch = writeBatch(firestore);
        chunk.forEach((id) => batch.delete(doc(firestore, COLLECTION, id)));
        await batch.commit();
        deleted += chunk.length;
      }
    } else {
      deleted = ids.length;
    }
    writeJson(LOCAL_RECORDS_KEY, localRecords().filter((r) => !ids.includes(r.id)));
    writeJson(PENDING_KEY, pendingRecords().filter((r) => !ids.includes(r.id)));
    await imageDb.deleteManyCache(ids);
    ids.forEach((id) => revokeUrls(id));
    return deleted;
  },

  /** 解析数の集計（集計クエリ 1 回 = 1000 ドキュメントあたり 1 読み取り） */
  async count(): Promise<number> {
    if (!db) return localRecords().length + pendingRecords().length;
    try {
      const snap = await getCountFromServer(collection(db, COLLECTION));
      return Math.max(0, snap.data().count - 1);
    } catch {
      return localRecords().length;
    }
  },

  /** 端末内の画像 URL（ObjectURL をキャッシュ） */
  async imageUrl(id: string): Promise<{ image: string | null; thumbnail: string | null }> {
    const cached = objectUrls.get(id);
    const local = await imageDb.getImage(id);
    if (!local) return { image: cached ?? null, thumbnail: null };
    let image = cached ?? null;
    if (!image) {
      image = URL.createObjectURL(local.imageBlob);
      objectUrls.set(id, image);
    }
    const thumbKey = `${id}:thumb`;
    let thumbnail = objectUrls.get(thumbKey) ?? null;
    if (!thumbnail) {
      thumbnail = URL.createObjectURL(local.thumbnailBlob);
      objectUrls.set(thumbKey, thumbnail);
    }
    return { image, thumbnail };
  },

  /** 端末内の解析対象マスク URL（v1.0.0 の記録は null） */
  async maskUrl(id: string): Promise<{ maskUrl: string | null; width: number; height: number }> {
    const key = `${id}:mask`;
    const cached = objectUrls.get(key);
    try {
      const local = await imageDb.getMask(id);
      if (!local) return { maskUrl: cached ?? null, width: 0, height: 0 };
      let url = cached ?? null;
      if (!url) {
        url = URL.createObjectURL(local.maskBlob);
        objectUrls.set(key, url);
      }
      return { maskUrl: url, width: local.width, height: local.height };
    } catch {
      return { maskUrl: cached ?? null, width: 0, height: 0 };
    }
  },

  async pendingCount(): Promise<number> {
    return pendingRecords().length;
  },

  /** 未同期キューを再送 */
  async retryPending(): Promise<{ synced: number; failed: number }> {
    if (!db) return { synced: 0, failed: 0 };
    const rows = pendingRecords();
    let synced = 0;
    let failed = 0;
    for (const record of rows) {
      try {
        await setDoc(doc(db, COLLECTION, record.id), toData(record));
        removePending(record.id);
        synced += 1;
      } catch {
        failed += 1;
      }
    }
    return { synced, failed };
  },

  async storageEstimate(): Promise<{ usage: number; quota: number } | null> {
    return imageDb.estimate();
  },

  async localImageCount(): Promise<number> {
    try {
      return (await imageDb.listImages()).length;
    } catch {
      return 0;
    }
  },
};

function revokeUrls(id: string): void {
  [id, `${id}:thumb`, `${id}:mask`].forEach((key) => {
    const url = objectUrls.get(key);
    if (url) URL.revokeObjectURL(url);
    objectUrls.delete(key);
  });
}

/** 比較グラフ用の区分ラベル */
export const COMPARABLE_MODES = ANALYSIS_MODES.filter((m) => m.comparable).map((m) => m.key);
