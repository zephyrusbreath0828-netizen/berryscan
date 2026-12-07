import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowDownToLine, CheckSquare, Filter, Images, Search, Square, Table2, Trash2, X } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { Badge, Button, Card, EmptyState, ScorePill, Select, Spinner, TextInput } from '../components/ui';
import { PageHeading } from '../components/Layout';
import { repository } from '../lib/repository';
import { downloadCsv, downloadExcel, exportFilename } from '../lib/export';
import { filterRecords, formatDate, sortRecords, uniqueValues } from '../lib/stats';
import { ANALYSIS_MODE_MAP, ANALYSIS_MODES, type AnalysisRecord, type RecordFilters, type SortOrder } from '../types';

const EMPTY: RecordFilters = { variety: '', plantId: '', measurementDate: '', query: '', mode: '' };

export default function RecordsPage() {
  const { records, loading, hasMore, loadMore, sort, refresh, deleteRecord, deleteRecords, notify, totalCount } = useApp();
  const [filters, setFilters] = useState<RecordFilters>(EMPTY);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [working, setWorking] = useState(false);
  const [exporting, setExporting] = useState(false);

  const varieties = useMemo(() => uniqueValues(records, 'varietyName'), [records]);
  const filtered = useMemo(() => sortRecords(filterRecords(records, filters), sort), [records, filters, sort]);
  const activeFilters = Object.values(filters).filter(Boolean).length;
  const allSelected = filtered.length > 0 && filtered.every((r) => selected.has(r.id));

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const removeOne = async (record: AnalysisRecord) => {
    if (!window.confirm(`「${record.varietyName}／${formatDate(record.measurementDate)}」の解析記録を削除します。\n端末内の画像も削除され、元に戻せません。`)) return;
    setWorking(true);
    try {
      await deleteRecord(record.id);
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(record.id);
        return next;
      });
    } finally {
      setWorking(false);
    }
  };

  const removeSelected = async () => {
    if (!selected.size) return;
    if (!window.confirm(`選択した ${selected.size} 件の解析記録を削除します。\nFirestore のデータと端末内の画像が削除され、元に戻せません。`)) return;
    setWorking(true);
    try {
      await deleteRecords([...selected]);
      setSelected(new Set());
    } finally {
      setWorking(false);
    }
  };

  const handleExcel = async () => {
    if (!filtered.length) return;
    setExporting(true);
    try {
      await downloadExcel(filtered, exportFilename('BerryScan_解析記録', 'xlsx'));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Excel 出力に失敗しました', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <PageHeading
        eyebrow="History"
        title="解析履歴"
        description={`登録解析数 ${totalCount} 件。品種名・個体ID・測定日で検索し、並び替え・削除・出力ができます。`}
        actions={
          <>
            <Button variant="secondary" size="sm" icon={ArrowDownToLine} disabled={!filtered.length} onClick={() => downloadCsv(filtered, exportFilename('BerryScan_解析記録', 'csv'))}>
              CSV
            </Button>
            <Button variant="secondary" size="sm" icon={Table2} loading={exporting} disabled={!filtered.length} onClick={() => void handleExcel()}>
              Excel
            </Button>
            <Link to="/new" className="btn-primary btn-sm">新規解析</Link>
          </>
        }
      />

      <Card className="p-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="relative min-w-[170px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300" />
            <TextInput className="pl-9" placeholder="品種・個体ID・コメントで検索" value={filters.query} onChange={(e) => setFilters({ ...filters, query: e.target.value })} />
          </div>
          <Select className="w-auto min-w-[130px]" value={filters.variety} onChange={(e) => setFilters({ ...filters, variety: e.target.value })} aria-label="品種名">
            <option value="">すべての品種</option>
            {varieties.map((v) => <option key={v} value={v}>{v}</option>)}
          </Select>
          <TextInput className="w-[120px]" placeholder="個体ID" value={filters.plantId} onChange={(e) => setFilters({ ...filters, plantId: e.target.value })} aria-label="個体ID" />
          <TextInput className="w-[145px]" type="date" value={filters.measurementDate} onChange={(e) => setFilters({ ...filters, measurementDate: e.target.value })} aria-label="測定日" />
          <Select className="w-auto min-w-[120px]" value={filters.mode} onChange={(e) => setFilters({ ...filters, mode: e.target.value })} aria-label="解析対象">
            <option value="">すべての解析対象</option>
            {ANALYSIS_MODES.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </Select>
          <Select className="w-auto min-w-[120px]" value={sort} onChange={(e) => void refresh(e.target.value as SortOrder)} aria-label="並び順">
            <option value="newest">新しい順</option>
            <option value="oldest">古い順</option>
            <option value="score">スコア順</option>
          </Select>
          {activeFilters > 0 && <Button variant="ghost" size="sm" icon={X} onClick={() => setFilters(EMPTY)}>クリア</Button>}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-500">
          <span className="flex items-center gap-1.5"><Filter className="h-3 w-3" /> {filtered.length} 件表示 / 読込済み {records.length} 件</span>
          <span className="flex flex-wrap items-center gap-2">
            <button type="button" className="flex items-center gap-1 hover:text-berry-600" onClick={() => setSelected(allSelected ? new Set() : new Set(filtered.map((r) => r.id)))}>
              {allSelected ? <CheckSquare className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />} 全選択
            </button>
            {selected.size > 0 && (
              <>
                <Badge tone="red">{selected.size} 件選択</Badge>
                <Button variant="ghost" size="sm" icon={Trash2} loading={working} onClick={() => void removeSelected()}>一括削除</Button>
              </>
            )}
          </span>
        </div>
      </Card>

      <Card className="mt-3 overflow-hidden">
        {loading ? (
          <Spinner label="解析履歴を読み込んでいます" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Images}
            title="該当する記録がありません"
            description={records.length ? '検索条件を変更してください。' : 'まだ解析記録がありません。最初の解析をはじめましょう。'}
            action={<Link to="/new" className="btn-primary btn-sm">新規解析</Link>}
          />
        ) : (
          <>
            <div className="hidden grid-cols-[28px_1.5fr_0.9fr_0.8fr_0.9fr_28px] items-center gap-2 border-b border-ink-200 bg-ink-50/60 px-3 py-2 text-[10px] font-medium uppercase tracking-wide text-ink-400 sm:grid">
              <span /><span>品種 / 個体</span><span>測定日</span><span>撮影条件</span><span className="text-right">スコア</span><span />
            </div>
            <ul className="divide-y divide-ink-100">
              {filtered.map((r) => (
                <li key={r.id} className={clsx('flex items-center gap-2 px-2.5 py-2.5 sm:grid sm:grid-cols-[28px_1.5fr_0.9fr_0.8fr_0.9fr_28px] sm:gap-2 sm:px-3', selected.has(r.id) && 'bg-berry-50/40')}>
                  <button type="button" onClick={() => toggle(r.id)} className="text-ink-300 hover:text-berry-600" aria-label="選択">
                    {selected.has(r.id) ? <CheckSquare className="h-4 w-4 text-berry-600" /> : <Square className="h-4 w-4" />}
                  </button>
                  <Link to={`/records/${r.id}`} className="flex min-w-0 flex-1 items-center gap-2.5">
                    <Thumb id={r.id} />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium text-ink-900">{r.varietyName}</span>
                      <span className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-ink-400">
                        <span className="rounded px-1 py-0.5 text-[9.5px] font-medium" style={{ backgroundColor: `${ANALYSIS_MODE_MAP[r.analysisMode]?.color ?? '#e11d48'}14`, color: ANALYSIS_MODE_MAP[r.analysisMode]?.color ?? '#be123c' }}>
                          {ANALYSIS_MODE_MAP[r.analysisMode]?.label ?? r.analysisMode}
                        </span>
                        <span className="truncate">{[r.plantId && `個体 ${r.plantId}`, r.fruitNo && `No.${r.fruitNo}`, r.cultivationGroup].filter(Boolean).join(' ・ ') || '—'}</span>
                      </span>
                    </span>
                  </Link>
                  <span className="hidden text-[11.5px] text-ink-600 sm:block">{formatDate(r.measurementDate)}</span>
                  <span className="hidden text-[11px] text-ink-500 sm:block">{r.lightingCondition}</span>
                  <span className="ml-auto sm:ml-0 sm:text-right"><ScorePill score={r.colorScore} size="sm" /></span>
                  <button type="button" onClick={() => void removeOne(r)} className="hidden rounded p-1 text-ink-300 hover:bg-berry-50 hover:text-berry-600 sm:block" aria-label="削除">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
            {hasMore && (
              <div className="border-t border-ink-100 p-3 text-center">
                <Button variant="secondary" size="sm" onClick={() => void loadMore()}>さらに読み込む</Button>
              </div>
            )}
          </>
        )}
      </Card>

      <p className="mt-3 text-[10.5px] leading-relaxed text-ink-400">
        削除は確認ダイアログのあと実行されます。解析結果は Firestore、画像は端末内 IndexedDB から削除されます。読み込みは 24 件ずつのページングです。
      </p>
    </div>
  );
}

function Thumb({ id }: { id: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void repository.imageUrl(id).then((urls) => {
      if (alive) setSrc(urls.thumbnail);
    });
    return () => {
      alive = false;
    };
  }, [id]);
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-ink-100">
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <Images className="h-4 w-4 text-ink-300" />}
    </span>
  );
}
