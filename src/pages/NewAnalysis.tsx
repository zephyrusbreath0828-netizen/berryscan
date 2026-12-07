import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowLeft, ArrowRight, Camera, Check, ImagePlus, Loader2, RotateCcw, RotateCw, ScanLine, Sparkles, Sun, Upload, Wand2 } from 'lucide-react';
import { PageHeading } from '../components/Layout';
import { Badge, Button, Card, Field, SectionHeader, Select, Textarea, TextInput } from '../components/ui';
import { RegionEditor } from '../components/RegionEditor';
import { useApp } from '../state/AppContext';
import { AnalysisError, analyzeRegion, compareWhiteBalance, detectRegion } from '../lib/analyze';
import { cropRegionThumbnail, isSupportedImage, loadImageFile, readCaptureDateTime, rotateCanvas, type LoadedImage } from '../lib/image';
import { detectDeviceType, formatDate } from '../lib/stats';
import { CULTIVATION_GROUPS, LIGHTING_CONDITIONS, type AnalysisOptions, type LightingCondition, type Metrics, type Region, type RegionShape } from '../types';

type Step = 1 | 2 | 3 | 4;

const today = () => new Date().toISOString().slice(0, 10);

export default function NewAnalysisPage() {
  const { settings, addRecord, notify } = useApp();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    varietyName: '',
    plantId: '',
    fruitNo: '',
    measurementDate: today(),
    cultivationGroup: '',
    comment: '',
    lightingCondition: '自然光' as LightingCondition,
  });

  const [loaded, setLoaded] = useState<LoadedImage | null>(null);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [imageSrc, setImageSrc] = useState('');
  const [imageName, setImageName] = useState('');
  const [captureDateTime, setCaptureDateTime] = useState('');
  const [deviceType] = useState(() => detectDeviceType());

  const [shape, setShape] = useState<RegionShape>('rect');
  const [region, setRegion] = useState<Region | null>(null);
  const [detection, setDetection] = useState<{ confidence: number } | null>(null);
  const [wb, setWb] = useState(settings.whiteBalance);
  const [compare, setCompare] = useState<{ raw: Metrics; corrected: Metrics } | null>(null);
  const [metrics, setMetrics] = useState<Metrics | null>(null);

  const options: AnalysisOptions = useMemo(
    () => ({
      redThreshold: settings.redThreshold,
      excludeDark: settings.excludeDark,
      excludeBackground: settings.excludeBackground,
      whiteBalance: wb,
    }),
    [settings.redThreshold, settings.excludeDark, settings.excludeBackground, wb],
  );

  const imageData = useMemo(() => {
    if (!canvas) return null;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    return ctx ? ctx.getImageData(0, 0, canvas.width, canvas.height) : null;
  }, [canvas]);

  // 領域が変わったら WB 比較を更新（間引き）
  useEffect(() => {
    if (step !== 3 || !imageData || !region) return;
    let alive = true;
    const t = window.setTimeout(() => {
      try {
        const result = compareWhiteBalance(imageData, region, { ...options, whiteBalance: true }, 3);
        if (alive) setCompare(result);
      } catch {
        if (alive) setCompare(null);
      }
    }, 320);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [step, imageData, region, options]);

  const handleFile = async (file: File) => {
    setError(null);
    if (!isSupportedImage(file)) {
      setError('対応形式は jpg / jpeg / png / heic です。別の画像を選択してください。');
      return;
    }
    setBusy(true);
    try {
      const result = await loadImageFile(file);
      setLoaded(result);
      setCanvas(result.canvas);
      setImageSrc(result.canvas.toDataURL('image/jpeg', 0.92));
      setImageName(file.name);
      setCaptureDateTime(await readCaptureDateTime(file));
      setRegion(null);
      setDetection(null);
      setMetrics(null);
      setCompare(null);
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : '画像を読み込めませんでした。');
    } finally {
      setBusy(false);
    }
  };

  const rotate = (dir: 'cw' | 'ccw') => {
    if (!canvas) return;
    const next = rotateCanvas(canvas, dir);
    setCanvas(next);
    setImageSrc(next.toDataURL('image/jpeg', 0.92));
    setRegion(null);
    setCompare(null);
    setMetrics(null);
  };

  const autoDetect = () => {
    if (!imageData) return;
    try {
      const result = detectRegion(imageData);
      const next = shape === 'rect' ? result.rect : result.circle;
      setRegion(next);
      setDetection({ confidence: result.confidence });
      notify(result.method === 'red-mask' ? '果肉領域を検出しました' : '自動検出できなかったため中央に領域を設定しました', result.method === 'red-mask' ? 'success' : 'info');
    } catch {
      setError('自動検出に失敗しました。手動で領域を選択してください。');
    }
  };

  const changeShape = (next: RegionShape) => {
    setShape(next);
    if (!region || !canvas) return;
    if (next === 'circle' && region.shape === 'rect') {
      setRegion({ shape: 'circle', cx: region.x + region.w / 2, cy: region.y + region.h / 2, r: Math.min(region.w, region.h) / 2 });
    } else if (next === 'rect' && region.shape === 'circle') {
      setRegion({ shape: 'rect', x: region.cx - region.r, y: region.cy - region.r, w: region.r * 2, h: region.r * 2 });
    }
  };

  const runAnalysis = () => {
    if (!imageData || !region) {
      setError('解析領域を設定してください。');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = analyzeRegion(imageData, region, options, 1);
      setMetrics(result);
      setStep(4);
    } catch (err) {
      setError(err instanceof AnalysisError ? err.message : '画像の解析に失敗しました。領域を確認してください。');
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!canvas || !region || !metrics) return;
    setBusy(true);
    setError(null);
    try {
      const thumbnailBlob = await cropRegionThumbnail(canvas, region);
      const imageBlob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('画像の生成に失敗しました。'))), 'image/jpeg', 0.9),
      );
      const { record } = await addRecord({
        ...form,
        varietyName: form.varietyName.trim(),
        deviceType,
        captureDateTime,
        imageBlob,
        imageName: imageName || 'berry.jpg',
        thumbnailBlob,
        region,
        metrics,
        redThreshold: settings.redThreshold,
      });
      notify('解析結果を保存しました', 'success');
      navigate(`/records/${record.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  const canNext1 = form.varietyName.trim().length > 0 && form.measurementDate.length > 0;

  return (
    <div>
      <PageHeading
        eyebrow="New analysis"
        title="新規解析"
        description="断面画像を読み込み、解析領域を選んで果肉色を定量評価します。"
        actions={<Badge tone="neutral">Step {step} / 4</Badge>}
      />

      <div className="mb-4 flex items-center gap-1.5">
        {(['撮影情報', '画像表示', '領域選択', '解析結果'] as const).map((label, i) => {
          const n = (i + 1) as Step;
          return (
            <div key={label} className="flex flex-1 items-center gap-1.5">
              <div className={clsx('flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold', step >= n ? 'bg-berry-600 text-white' : 'bg-ink-100 text-ink-400')}>
                {step > n ? <Check className="h-3.5 w-3.5" /> : n}
              </div>
              <span className={clsx('hidden text-[11px] sm:block', step >= n ? 'font-medium text-ink-800' : 'text-ink-400')}>{label}</span>
              {i < 3 && <div className={clsx('ml-auto h-px flex-1', step > n ? 'bg-berry-300' : 'bg-ink-200')} />}
            </div>
          );
        })}
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-berry-200 bg-berry-50 px-3.5 py-2.5 text-[12px] leading-relaxed text-berry-800">{error}</div>
      )}

      {step === 1 && (
        <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
          <Card className="p-5">
            <SectionHeader eyebrow="Sample" title="試料情報" description="必須は品種名と測定日です。" />
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Field label="品種名" required htmlFor="varietyName">
                <TextInput id="varietyName" value={form.varietyName} onChange={(e) => setForm({ ...form, varietyName: e.target.value })} placeholder="とちおとめ" />
              </Field>
              <Field label="個体ID" htmlFor="plantId">
                <TextInput id="plantId" value={form.plantId} onChange={(e) => setForm({ ...form, plantId: e.target.value })} placeholder="P-014" />
              </Field>
              <Field label="果実番号" htmlFor="fruitNo">
                <TextInput id="fruitNo" value={form.fruitNo} onChange={(e) => setForm({ ...form, fruitNo: e.target.value })} placeholder="2" />
              </Field>
              <Field label="測定日" required htmlFor="measurementDate">
                <TextInput id="measurementDate" type="date" value={form.measurementDate} onChange={(e) => setForm({ ...form, measurementDate: e.target.value })} />
              </Field>
              <Field label="栽培区分" htmlFor="cultivationGroup">
                <Select id="cultivationGroup" value={form.cultivationGroup} onChange={(e) => setForm({ ...form, cultivationGroup: e.target.value })}>
                  <option value="">未設定</option>
                  {CULTIVATION_GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
                </Select>
              </Field>
              <Field label="撮影条件" required>
                <div className="grid grid-cols-2 gap-1.5">
                  {LIGHTING_CONDITIONS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setForm({ ...form, lightingCondition: c })}
                      className={clsx('flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11.5px] transition', form.lightingCondition === c ? 'border-berry-300 bg-berry-50 font-medium text-berry-700' : 'border-ink-200 text-ink-600 hover:bg-ink-50')}
                    >
                      <Sun className="h-3 w-3" /> {c}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="コメント" className="sm:col-span-2" htmlFor="comment">
                <Textarea id="comment" rows={2} value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} placeholder="収穫後2日、4℃冷蔵。色上がり良好。" />
              </Field>
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-[10.5px] text-ink-400">
              <span className="chip border border-ink-200 bg-ink-50">端末: {deviceType}</span>
              {captureDateTime && <span className="chip border border-ink-200 bg-ink-50">撮影日時: {formatDate(captureDateTime)}</span>}
            </div>
          </Card>

          <Card className="flex flex-col p-5">
            <SectionHeader eyebrow="Image" title="画像の選択" description="jpg / jpeg / png / heic に対応。カメラ撮影も可能です。" />
            <div
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) void handleFile(f);
              }}
              className="mt-4 flex flex-1 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-ink-200 px-4 py-10 text-center transition hover:border-berry-300 hover:bg-berry-50/30"
            >
              {busy ? <Loader2 className="h-7 w-7 animate-spin text-berry-500" /> : <ImagePlus className="h-7 w-7 text-ink-300" />}
              <p className="mt-2 text-[12.5px] font-medium text-ink-700">タップして画像を選択</p>
              <p className="mt-1 text-[10.5px] text-ink-400">またはファイルをドラッグ＆ドロップ</p>
              <div className="mt-3 flex gap-2">
                <span className="btn-secondary btn-sm pointer-events-none"><Upload className="h-3.5 w-3.5" /> ファイル</span>
                <span className="btn-secondary btn-sm pointer-events-none"><Camera className="h-3.5 w-3.5" /> カメラ</span>
              </div>
            </div>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/heic,image/heif,.heic,.heif" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); }} />
            <Button className="mt-4" icon={ArrowRight} disabled={!canNext1} onClick={() => setStep(2)}>
              画像を選んで次へ
            </Button>
            {!canNext1 && <p className="mt-2 text-center text-[10.5px] text-ink-400">品種名と測定日を入力してください</p>}
          </Card>
        </div>
      )}

      {step === 2 && loaded && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <SectionHeader eyebrow="Preview" title="画像表示" description={`${loaded.width} × ${loaded.height} px${loaded.convertedFromHeic ? '（HEIC から変換）' : ''}`} />
            </div>
            <div className="flex gap-1.5">
              <Button variant="secondary" size="sm" icon={RotateCcw} onClick={() => rotate('ccw')}>左回転</Button>
              <Button variant="secondary" size="sm" icon={RotateCw} onClick={() => rotate('cw')}>右回転</Button>
            </div>
          </div>
          <div className="mt-3 overflow-hidden rounded-xl bg-ink-950">
            <img src={imageSrc} alt="解析対象" className="mx-auto max-h-[58vh] w-auto object-contain" />
          </div>
          <div className="mt-4 flex items-center justify-between">
            <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => setStep(1)}>戻る</Button>
            <Button icon={ArrowRight} onClick={() => setStep(3)}>領域を選択する</Button>
          </div>
        </Card>
      )}

      {step === 3 && canvas && (
        <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionHeader eyebrow="Region" title="解析領域の選択" />
              <div className="flex gap-1.5">
                <Button variant={shape === 'rect' ? 'primary' : 'secondary'} size="sm" onClick={() => changeShape('rect')}>矩形</Button>
                <Button variant={shape === 'circle' ? 'primary' : 'secondary'} size="sm" onClick={() => changeShape('circle')}>円形</Button>
                <Button variant="secondary" size="sm" icon={Wand2} onClick={autoDetect}>自動検出</Button>
              </div>
            </div>
            <div className="mt-3">
              <RegionEditor imageSrc={imageSrc} width={canvas.width} height={canvas.height} region={region} shape={shape} onChange={setRegion} />
            </div>
            {detection && <p className="mt-1 text-[10.5px] text-ink-400">自動検出の信頼度: {Math.round(detection.confidence * 100)}%</p>}
            <div className="mt-3 flex items-center justify-between">
              <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => setStep(2)}>戻る</Button>
              <Button icon={ScanLine} loading={busy} disabled={!region} onClick={runAnalysis}>この領域で解析する</Button>
            </div>
          </Card>

          <Card className="p-4">
            <SectionHeader eyebrow="White balance" title="カラー補正" description="グレーワールド法によるホワイトバランス補正。補正前後を比較できます。" />
            <label className="mt-3 flex items-center justify-between rounded-xl border border-ink-200 px-3 py-2.5">
              <span className="text-[12.5px] font-medium text-ink-800">補正を有効にする</span>
              <input type="checkbox" className="h-4 w-4 accent-berry-600" checked={wb} onChange={(e) => setWb(e.target.checked)} />
            </label>

            {compare ? (
              <div className="mt-3 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { label: '補正なし', m: compare.raw, on: false },
                    { label: '補正あり', m: compare.corrected, on: true },
                  ] as const).map((item) => (
                    <div key={item.label} className={clsx('rounded-xl border p-3', item.on && wb ? 'border-berry-300 bg-berry-50/50' : 'border-ink-200')}>
                      <p className="text-[10.5px] font-medium text-ink-500">{item.label}</p>
                      <div className="mt-2 h-9 rounded-lg border border-white/40" style={{ backgroundColor: `rgb(${Math.round(item.m.rMean)} ${Math.round(item.m.gMean)} ${Math.round(item.m.bMean)})` }} />
                      <dl className="mt-2 space-y-0.5 text-[10.5px]">
                        <div className="flex justify-between"><dt className="text-ink-400">スコア</dt><dd className="num font-semibold text-ink-800">{item.m.colorScore.toFixed(1)}</dd></div>
                        <div className="flex justify-between"><dt className="text-ink-400">a*</dt><dd className="num text-ink-700">{item.m.aValue.toFixed(1)}</dd></div>
                        <div className="flex justify-between"><dt className="text-ink-400">Red Index</dt><dd className="num text-ink-700">{item.m.redIndex.toFixed(3)}</dd></div>
                      </dl>
                    </div>
                  ))}
                </div>
                <p className="text-[10.5px] leading-relaxed text-ink-400">
                  {compare.corrected.gains
                    ? `ゲイン R${compare.corrected.gains.r.toFixed(2)} / G${compare.corrected.gains.g.toFixed(2)} / B${compare.corrected.gains.b.toFixed(2)}`
                    : '—'}
                  　補正により色かぶりを抑え、撮影条件の違いを緩和します。
                </p>
              </div>
            ) : (
              <p className="mt-3 rounded-lg bg-ink-50 px-3 py-2 text-[10.5px] text-ink-400">領域を選択すると補正前後の比較が表示されます。</p>
            )}

            <div className="mt-3 rounded-lg bg-ink-50 px-3 py-2 text-[10.5px] leading-relaxed text-ink-500">
              赤色しきい値 a* ≥ {settings.redThreshold}／暗部除外 {settings.excludeDark ? 'ON' : 'OFF'}／背景除外 {settings.excludeBackground ? 'ON' : 'OFF'}
            </div>
          </Card>
        </div>
      )}

      {step === 4 && metrics && canvas && region && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr]">
          <Card className="p-4">
            <SectionHeader eyebrow="Result" title="解析結果" description="内容を確認して保存してください。" />
            <div className="mt-3 overflow-hidden rounded-xl bg-ink-950">
              <img src={imageSrc} alt="解析画像" className="mx-auto max-h-[40vh] w-auto object-contain" />
            </div>
            <div className="mt-2 flex items-center justify-between text-[10.5px] text-ink-400">
              <span>{region.shape === 'rect' ? `矩形 ${Math.round(region.w)}×${Math.round(region.h)}px` : `円形 r=${Math.round(region.r)}px`}</span>
              <span>{metrics.sampledPixels.toLocaleString('ja-JP')} 画素 / WB {metrics.gains ? 'ON' : 'OFF'}</span>
            </div>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="eyebrow">Flesh color score</p>
                <p className="num mt-1 text-[34px] font-semibold leading-none text-ink-900">{metrics.colorScore.toFixed(1)}</p>
              </div>
              <span className="chip border border-berry-100 bg-berry-50 text-berry-700">
                {metrics.colorScore >= 80 ? '濃赤' : metrics.colorScore >= 60 ? '赤' : metrics.colorScore >= 40 ? '中間' : metrics.colorScore >= 20 ? '淡赤' : '白色傾向'}
              </span>
            </div>
            <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[
                ['R', metrics.rMean], ['G', metrics.gMean], ['B', metrics.bMean],
                ['H', metrics.hMean], ['S', metrics.sMean], ['V', metrics.vMean],
                ['L*', metrics.lValue], ['a*', metrics.aValue], ['b*', metrics.bValue],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-lg bg-ink-50 py-1.5">
                  <dt className="text-[9.5px] text-ink-400">{label}</dt>
                  <dd className="num text-[13px] font-semibold text-ink-900">{Number(value).toFixed(1)}</dd>
                </div>
              ))}
            </dl>
            <dl className="mt-3 space-y-1.5 text-[11.5px]">
              <Row label="Red Index" value={metrics.redIndex.toFixed(3)} />
              <Row label="赤色面積率" value={`${metrics.redRatio.toFixed(1)} %`} />
              <Row label="色ムラ指数" value={metrics.colorVariance.toFixed(2)} />
              <Row label="ホワイトバランス" value={metrics.gains ? '補正あり' : '補正なし'} />
            </dl>
            <div className="mt-4 flex items-center justify-between">
              <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => setStep(3)}>領域を調整</Button>
              <Button icon={Sparkles} loading={busy} onClick={() => void save()}>解析して保存</Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between border-b border-ink-100 pb-1">
      <dt className="text-ink-500">{label}</dt>
      <dd className="num font-semibold text-ink-900">{value}</dd>
    </div>
  );
}
