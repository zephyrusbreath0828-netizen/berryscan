import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Camera, Check, ImageOff, PencilLine, Save, Trash2, X } from 'lucide-react';
import { useApp, useRecordImages } from '../state/AppContext';
import { repository } from '../lib/repository';
import { Badge, Button, Card, Field, ScorePill, SectionHeader, Select, Spinner, Textarea, TextInput } from '../components/ui';
import { PageHeading } from '../components/Layout';
import { ScoreRing } from '../components/ScoreRing';
import { formatDate, formatDateTime } from '../lib/stats';
import { bandForScore, scoreComponents } from '../lib/analyze';
import { CULTIVATION_GROUPS, LIGHTING_CONDITIONS, SCORE_BANDS, type AnalysisRecord } from '../types';

export default function RecordDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { records, loading, updateRecord, deleteRecord } = useApp();
  const navigate = useNavigate();
  const [record, setRecord] = useState<AnalysisRecord | null>(null);
  const [fetching, setFetching] = useState(true);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ varietyName: '', plantId: '', fruitNo: '', measurementDate: '', cultivationGroup: '', comment: '', lightingCondition: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    const found = records.find((r) => r.id === id);
    if (found) {
      setRecord(found);
      setFetching(false);
      return;
    }
    if (loading) return;
    void repository.get(id ?? '').then((r) => {
      if (!alive) return;
      setRecord(r);
      setFetching(false);
    });
    return () => {
      alive = false;
    };
  }, [id, records, loading]);

  useEffect(() => {
    if (!record) return;
    setDraft({
      varietyName: record.varietyName,
      plantId: record.plantId ?? '',
      fruitNo: record.fruitNo ?? '',
      measurementDate: record.measurementDate,
      cultivationGroup: record.cultivationGroup ?? '',
      comment: record.comment ?? '',
      lightingCondition: record.lightingCondition,
    });
  }, [record]);

  const images = useRecordImages(record);

  if (fetching && !record) return <Spinner label="記録を読み込んでいます" />;
  if (!record) {
    return (
      <div className="py-20 text-center">
        <p className="text-[15px] font-semibold text-ink-800">記録が見つかりません</p>
        <Link to="/records" className="btn-secondary mt-4 inline-flex"><ArrowLeft className="h-4 w-4" /> 解析履歴へ</Link>
      </div>
    );
  }

  const band = SCORE_BANDS[bandForScore(record.colorScore)];
  const components = scoreComponents(record.aValue, record.redIndex, record.redRatio);

  const save = async () => {
    setSaving(true);
    try {
      await updateRecord(record.id, {
        varietyName: draft.varietyName.trim() || record.varietyName,
        plantId: draft.plantId.trim(),
        fruitNo: draft.fruitNo.trim(),
        measurementDate: draft.measurementDate || record.measurementDate,
        cultivationGroup: draft.cultivationGroup,
        comment: draft.comment,
        lightingCondition: draft.lightingCondition,
      });
      setRecord({ ...record, ...draft, plantId: draft.plantId || null, fruitNo: draft.fruitNo || null, cultivationGroup: draft.cultivationGroup || null, comment: draft.comment || null });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!window.confirm('この解析記録を削除します。\nFirestore のデータと端末内の画像が削除され、元に戻せません。')) return;
    await deleteRecord(record.id);
    navigate('/records');
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <Link to="/records" className="flex items-center gap-1.5 text-[12px] font-medium text-ink-500 hover:text-berry-600">
          <ArrowLeft className="h-3.5 w-3.5" /> 解析履歴
        </Link>
        <div className="flex gap-1.5">
          <Button variant="secondary" size="sm" icon={editing ? X : PencilLine} onClick={() => setEditing((v) => !v)}>{editing ? '閉じる' : '編集'}</Button>
          <Button variant="ghost" size="sm" icon={Trash2} onClick={() => void remove()}>削除</Button>
        </div>
      </div>

      <PageHeading
        eyebrow={`${formatDate(record.measurementDate)} の解析`}
        title={`${record.varietyName}${record.plantId ? ` / ${record.plantId}` : ''}${record.fruitNo ? ` / No.${record.fruitNo}` : ''}`}
        description={[record.cultivationGroup, record.lightingCondition, `登録 ${formatDateTime(record.createdAt)}`].filter(Boolean).join(' ・ ')}
        actions={<ScorePill score={record.colorScore} />}
      />

      <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <Card className="overflow-hidden p-3">
          <div className="mb-2 flex items-center justify-between">
            <div>
              <p className="eyebrow">Captured image</p>
              <h2 className="mt-1 text-[14px] font-semibold text-ink-900">解析画像</h2>
            </div>
            <Badge tone="neutral"><Camera className="h-3 w-3" /> {record.deviceType}</Badge>
          </div>
          <div className="relative overflow-hidden rounded-xl bg-ink-950">
            {images.image ? (
              <img src={images.image} alt="解析画像" className="max-h-[52vh] w-full object-contain" />
            ) : (
              <div className="flex h-56 flex-col items-center justify-center gap-2 text-ink-500">
                <ImageOff className="h-6 w-6" />
                <p className="text-[11.5px]">画像はこの端末に保存されていません</p>
                <p className="text-[10px] text-ink-600">解析結果の数値は Firestore から表示しています</p>
              </div>
            )}
          </div>
          <div className="mt-3 grid grid-cols-[110px_1fr] gap-3">
            <div>
              <p className="mb-1 text-[10px] uppercase tracking-wider text-ink-400">選択領域</p>
              <div className="flex h-[70px] items-center justify-center overflow-hidden rounded-lg border border-ink-200 bg-ink-50">
                {images.thumbnail ? <img src={images.thumbnail} alt="選択領域" className="h-full w-full object-cover" /> : <ImageOff className="h-4 w-4 text-ink-300" />}
              </div>
            </div>
            <div className="rounded-lg border border-ink-200 px-2.5 py-1.5 text-[10.5px] leading-relaxed text-ink-500">
              <p>撮影日時: {record.captureDateTime ? formatDateTime(record.captureDateTime) : '—'}</p>
              <p>撮影条件: {record.lightingCondition}</p>
              <p>登録日時: {formatDateTime(record.createdAt)}</p>
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <p className="eyebrow">Flesh color score</p>
          <div className="mt-2 flex flex-col items-center">
            <ScoreRing score={record.colorScore} size={168} />
            <p className="mt-1 text-[11px] text-ink-500">{band.label}（{band.min}–{band.max}）</p>
          </div>
          <div className="mt-4 space-y-2.5">
            {components.map((c) => (
              <div key={c.key}>
                <div className="flex items-baseline justify-between text-[11px]">
                  <span className="text-ink-600">{c.label} <span className="text-ink-400">× {Math.round(c.weight * 100)}%</span></span>
                  <span className="num font-semibold text-ink-800">{c.value.toFixed(0)}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-100">
                  <div className="h-full rounded-full bg-gradient-to-r from-berry-300 to-berry-600" style={{ width: `${Math.max(2, c.value)}%` }} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard title="RGB 平均" items={[['R', record.rMean], ['G', record.gMean], ['B', record.bMean]]} />
        <MetricCard title="HSV 平均" items={[['H', record.hMean], ['S', record.sMean], ['V', record.vMean]]} />
        <MetricCard title="Lab" items={[['L*', record.lValue], ['a*', record.aValue], ['b*', record.bValue]]} />
        <Card className="p-4">
          <SectionHeader eyebrow="Indices" title="指標" />
          <dl className="mt-2.5 space-y-1 text-[11.5px]">
            <div className="flex justify-between"><dt className="text-ink-500">Red Index</dt><dd className="num font-semibold text-ink-900">{record.redIndex.toFixed(3)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-500">赤色面積率</dt><dd className="num font-semibold text-ink-900">{record.redRatio.toFixed(1)} %</dd></div>
            <div className="flex justify-between"><dt className="text-ink-500">色ムラ指数</dt><dd className="num font-semibold text-ink-900">{record.colorVariance.toFixed(2)}</dd></div>
          </dl>
        </Card>
      </div>

      {editing && (
        <Card className="mt-4 p-4">
          <SectionHeader eyebrow="Edit" title="記録の編集" description="メタデータを更新します（解析値は変更されません）。" />
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="品種名"><TextInput value={draft.varietyName} onChange={(e) => setDraft({ ...draft, varietyName: e.target.value })} /></Field>
            <Field label="個体ID"><TextInput value={draft.plantId} onChange={(e) => setDraft({ ...draft, plantId: e.target.value })} /></Field>
            <Field label="果実番号"><TextInput value={draft.fruitNo} onChange={(e) => setDraft({ ...draft, fruitNo: e.target.value })} /></Field>
            <Field label="測定日"><TextInput type="date" value={draft.measurementDate} onChange={(e) => setDraft({ ...draft, measurementDate: e.target.value })} /></Field>
            <Field label="栽培区分">
              <Select value={draft.cultivationGroup} onChange={(e) => setDraft({ ...draft, cultivationGroup: e.target.value })}>
                <option value="">未設定</option>
                {CULTIVATION_GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
              </Select>
            </Field>
            <Field label="撮影条件">
              <Select value={draft.lightingCondition} onChange={(e) => setDraft({ ...draft, lightingCondition: e.target.value })}>
                {LIGHTING_CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="コメント" className="sm:col-span-2 lg:col-span-3"><Textarea rows={2} value={draft.comment} onChange={(e) => setDraft({ ...draft, comment: e.target.value })} /></Field>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>キャンセル</Button>
            <Button size="sm" icon={Save} loading={saving} onClick={() => void save()}>保存</Button>
          </div>
        </Card>
      )}

      <div className="mt-4 flex items-start gap-2 rounded-xl border border-ink-200 bg-white px-3.5 py-2.5 text-[11px] leading-relaxed text-ink-500">
        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ember-500" />
        解析結果は Firestore（analysis_records）、画像は端末内 IndexedDB に保存されています。画像はクラウドへ送信されません。
      </div>
    </div>
  );
}

function MetricCard({ title, items }: { title: string; items: [string, number][] }) {
  return (
    <Card className="p-4">
      <SectionHeader eyebrow="Color" title={title} />
      <dl className="mt-2.5 grid grid-cols-3 gap-1.5">
        {items.map(([label, value]) => (
          <div key={label} className="rounded-lg bg-ink-50 py-1.5 text-center">
            <dt className="text-[9.5px] text-ink-400">{label}</dt>
            <dd className="num text-[14px] font-semibold text-ink-900">{value.toFixed(1)}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
