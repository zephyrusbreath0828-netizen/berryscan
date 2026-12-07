import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ImagePlus,
  Loader2,
  RotateCcw,
  RotateCw,
  ScanLine,
  Sparkles,
  Sun,
  TriangleAlert,
  Upload,
  Wand2,
} from 'lucide-react';
import { PageHeading } from '../components/Layout';
import { Badge, Button, Card, Field, SectionHeader, Select, Textarea, TextInput } from '../components/ui';
import { MaskEditor, SegmentPreview } from '../components/MaskEditor';
import { BarsChart, Heatmap, MultiLineChart } from '../components/charts';
import { useApp } from '../state/AppContext';
import { AnalysisError, analyzeMask, analyzeSegments, bandForScore } from '../lib/analyze';
import { canvasToBlob, createWorkingImage, cropMaskThumbnail, isSupportedImage, loadImageFile, readCaptureDateTime, rotateCanvas, type LoadedImage } from '../lib/image';
import { buildSegments, cloneMask, detectFruit, maskBBox, maskForMode, maskToBlob, type SegmentationBase, type SegmentMasks } from '../lib/segment';
import { detectDeviceType, formatDate } from '../lib/stats';
import {
  ANALYSIS_MODE_MAP,
  ANALYSIS_MODES,
  CULTIVATION_GROUPS,
  LIGHTING_CONDITIONS,
  RATIO_OPTIONS,
  SCORE_BANDS,
  type AnalysisMode,
  type AnalysisOptions,
  type EditOperation,
  type LightingCondition,
  type Metrics,
} from '../types';

type Step = 1 | 2 | 3 | 4;
const today = () => new Date().toISOString().slice(0, 10);
const COMPARE_KEYS: AnalysisMode[] = ['whole', 'fruit', 'peel', 'flesh', 'core'];
const PIPELINE = ['ノイズ除去（Gaussian Blur）', '背景除去（Otsu 二値化）', '輪郭抽出（findContours）', '最大輪郭・Convex Hull', 'マスク生成'];

export default function NewAnalysisPage() {
  const { settings, addRecord, notify } = useApp();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>(1);
  const [busy, setBusy] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [pipelineStep, setPipelineStep] = useState(0);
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

  const [work, setWork] = useState<{ imageData: ImageData; width: number; height: number; scale: number } | null>(null);
  const [base, setBase] = useState<SegmentationBase | null>(null);
  const [peelRatio, setPeelRatio] = useState(settings.peelRatio);
  const [coreRatio, setCoreRatio] = useState(settings.coreRatio);
  const [mode, setMode] = useState<AnalysisMode>('flesh');
  const [manual, setManual] = useState(false);
  const [edited, setEdited] = useState<Uint8Array | null>(null);
  const [history, setHistory] = useState<EditOperation[]>([]);
  const [wb, setWb] = useState(settings.whiteBalance);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [comparison, setComparison] = useState<Partial<Record<AnalysisMode, Metrics>> | null>(null);
  const [saveAll, setSaveAll] = useState(false);
  const [saving, setSaving] = useState(false);

  const options: AnalysisOptions = useMemo(
    () => ({ redThreshold: settings.redThreshold, excludeDark: settings.excludeDark, whiteBalance: wb }),
    [settings.redThreshold, settings.excludeDark, wb],
  );

  const masks: SegmentMasks | null = useMemo(() => (base ? buildSegments(base, peelRatio, coreRatio) : null), [base, peelRatio, coreRatio]);
  const usedMask = useMemo(() => (masks ? edited ?? maskForMode(masks, mode) : null), [masks, edited, mode]);
  const areaPct = useMemo(() => (usedMask && work ? (maskBBox(usedMask, work.width, work.height).ratio * 100) : 0), [usedMask, work]);
  const modeMeta = ANALYSIS_MODE_MAP[mode];
  const band = metrics ? SCORE_BANDS[bandForScore(metrics.colorScore)] : null;

  /* -------------------------------- 検出 -------------------------------- */

  const runDetection = useCallback(
    async (imageData: ImageData) => {
      setDetecting(true);
      setPipelineStep(0);
      setError(null);
      setBase(null);
      setEdited(null);
      setHistory([]);
      const timer = window.setInterval(() => setPipelineStep((s) => Math.min(PIPELINE.length - 1, s + 1)), 320);
      try {
        const result = await detectFruit(imageData);
        setBase(result);
        if (result.confidence < 45) {
          notify('認識精度が低めです。必要に応じて手動修正してください。', 'error');
        } else {
          notify(`果実を認識しました（認識精度 ${result.confidence}%）`, 'success');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : '自動認識に失敗しました。');
      } finally {
        window.clearInterval(timer);
        setPipelineStep(PIPELINE.length);
        setDetecting(false);
      }
    },
    [notify],
  );

  const handleFile = async (file: File) => {
    setError(null);
    if (!isSupportedImage(file)) {
      setError('対応形式は jpg / jpeg / png / heic です。別の画像を選択してください。');
      return;
    }
    setBusy(true);
    try {
      const result = await loadImageFile(file);
      const working = createWorkingImage(result.canvas);
      setLoaded(result);
      setCanvas(result.canvas);
      setWork(working);
      setImageSrc(result.canvas.toDataURL('image/jpeg', 0.92));
      setImageName(file.name);
      setCaptureDateTime(await readCaptureDateTime(file));
      setMetrics(null);
      setComparison(null);
      setMode('flesh');
      setManual(false);
      setSaveAll(false);
      setStep(2);
      void runDetection(working.imageData);
    } catch (err) {
      setError(err instanceof Error ? err.message : '画像を読み込めませんでした。');
    } finally {
      setBusy(false);
    }
  };

  const rotate = (dir: 'cw' | 'ccw') => {
    if (!canvas) return;
    const next = rotateCanvas(canvas, dir);
    const working = createWorkingImage(next);
    setCanvas(next);
    setWork(working);
    setImageSrc(next.toDataURL('image/jpeg', 0.92));
    setBase(null);
    setEdited(null);
    setHistory([]);
    setMetrics(null);
    setComparison(null);
    void runDetection(working.imageData);
  };

  /* ------------------------------- 解析対象 ------------------------------- */

  const changeMode = (next: AnalysisMode) => {
    setMode(next);
    setEdited(null);
    setHistory([]);
    setManual(false);
  };

  const changeRatio = (kind: 'peel' | 'core', value: number) => {
    if (kind === 'peel') setPeelRatio(value);
    else setCoreRatio(value);
    setEdited(null);
    setHistory([]);
  };

  // 選択区分のプレビュー解析（間引き）
  useEffect(() => {
    if (!work || !usedMask || step < 3) return;
    let alive = true;
    const t = window.setTimeout(() => {
      try {
        const result = analyzeMask(work.imageData, usedMask, options, 2);
        if (alive) {
          setMetrics(result);
          setError(null);
        }
      } catch (err) {
        if (alive) {
          setMetrics(null);
          setError(err instanceof AnalysisError ? err.message : '解析に失敗しました。');
        }
      }
    }, 180);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [work, usedMask, options, step]);

  const goResult = () => {
    if (!work || !masks) return;
    try {
      const result = analyzeMask(work.imageData, usedMask as Uint8Array, options, 1);
      setMetrics(result);
      const segmentMasks: Partial<Record<AnalysisMode, Uint8Array>> = {};
      COMPARE_KEYS.forEach((key) => {
        segmentMasks[key] = maskForMode(masks, key);
      });
      setComparison(analyzeSegments(work.imageData, segmentMasks, options, 2));
      setStep(4);
      setError(null);
    } catch (err) {
      setError(err instanceof AnalysisError ? err.message : '解析に失敗しました。');
    }
  };

  /* -------------------------------- 保存 -------------------------------- */

  const buildInput = async (targetMode: AnalysisMode, targetMask: Uint8Array) => {
    if (!canvas || !work || !base) throw new Error('画像が読み込まれていません。');
    const [imageBlob, thumbnailBlob, maskBlob] = await Promise.all([
      canvasToBlob(canvas, 0.9),
      cropMaskThumbnail(canvas, targetMask, work.width, work.height),
      maskToBlob(targetMask, work.width, work.height),
    ]);
    const result = analyzeMask(work.imageData, targetMask, options, 1);
    const pct = maskBBox(targetMask, work.width, work.height).ratio * 100;
    if (pct < 5) throw new Error(`解析対象面積が画像全体の5%未満です（${pct.toFixed(1)}%）。手動修正で領域を広げてください。`);
    return {
      ...form,
      varietyName: form.varietyName.trim(),
      deviceType,
      captureDateTime,
      imageBlob,
      imageName: imageName || 'berry.jpg',
      thumbnailBlob,
      analysisMode: targetMode,
      confidenceScore: base.confidence,
      maskArea: Math.round(pct * 100) / 100,
      manualCorrection: history.length > 0 || targetMode === 'custom',
      peelRatio,
      coreRatio,
      metrics: result,
      maskBlob,
      maskWidth: work.width,
      maskHeight: work.height,
      contour: base.contour,
      editHistory: history,
    };
  };

  const save = async () => {
    if (!canvas || !masks || !metrics) return;
    setSaving(true);
    setError(null);
    try {
      const targets: { mode: AnalysisMode; mask: Uint8Array }[] = saveAll
        ? COMPARE_KEYS.map((key) => ({ mode: key, mask: maskForMode(masks, key) }))
        : [{ mode, mask: usedMask as Uint8Array }];
      let firstId = '';
      for (const target of targets) {
        const input = await buildInput(target.mode, target.mask);
        const { record, warning } = await addRecord(input);
        if (!firstId) firstId = record.id;
        if (warning) notify(warning, 'error');
      }
      notify(saveAll ? `${targets.length}件の解析結果を保存しました` : '解析結果を保存しました', 'success');
      navigate(`/records/${firstId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存に失敗しました。');
    } finally {
      setSaving(false);
    }
  };

  const canNext1 = form.varietyName.trim().length > 0 && form.measurementDate.length > 0;
  const areaWarning = areaPct > 0 && areaPct < 5 ? '解析対象面積が画像全体の5%未満です。領域を確認してください。' : areaPct > 95 ? '解析対象面積が95%以上です。背景を含んでいる可能性があります。' : null;

  return (
    <div>
      <PageHeading
        eyebrow="New analysis"
        title="新規解析"
        description="断面画像から果実・果皮・果肉・中心部を自動抽出し、選択した領域の果肉色を定量評価します。"
        actions={<Badge tone="neutral">Step {step} / 4</Badge>}
      />

      <div className="mb-4 flex items-center gap-1.5">
        {(['撮影情報', '自動認識', '解析対象', '解析結果'] as const).map((label, i) => {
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
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-berry-200 bg-berry-50 px-3.5 py-2.5 text-[12px] leading-relaxed text-berry-800">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error}
        </div>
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

      {step === 2 && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SectionHeader
              eyebrow="Segmentation"
              title="自動認識"
              description={loaded ? `${loaded.width} × ${loaded.height} px${loaded.convertedFromHeic ? '（HEIC から変換）' : ''}` : undefined}
            />
            <div className="flex gap-1.5">
              <Button variant="secondary" size="sm" icon={RotateCcw} onClick={() => rotate('ccw')}>左回転</Button>
              <Button variant="secondary" size="sm" icon={RotateCw} onClick={() => rotate('cw')}>右回転</Button>
            </div>
          </div>

          {detecting ? (
            <div className="mt-4 grid gap-4 lg:grid-cols-[1.1fr_1fr]">
              <div className="overflow-hidden rounded-xl bg-ink-950"><img src={imageSrc} alt="解析対象" className="mx-auto max-h-[52vh] w-auto object-contain opacity-70" /></div>
              <div className="rounded-xl border border-ink-200 p-4">
                <p className="flex items-center gap-2 text-[13px] font-medium text-ink-800"><Loader2 className="h-4 w-4 animate-spin text-berry-500" /> 果実領域を解析中…</p>
                <ol className="mt-3 space-y-2">
                  {PIPELINE.map((label, i) => (
                    <li key={label} className={clsx('flex items-center gap-2 text-[11.5px]', i <= pipelineStep ? 'text-ink-800' : 'text-ink-300')}>
                      {i < pipelineStep ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : i === pipelineStep ? <Loader2 className="h-3.5 w-3.5 animate-spin text-berry-500" /> : <span className="h-3.5 w-3.5 rounded-full border border-ink-200" />}
                      {label}
                    </li>
                  ))}
                </ol>
                <p className="mt-3 text-[10.5px] leading-relaxed text-ink-400">OpenCV.js による輪郭抽出を使用します。初回はライブラリ読込のため数秒かかる場合があります。</p>
              </div>
            </div>
          ) : (
            <>
              <div className="mt-3 grid gap-4 lg:grid-cols-[1.25fr_1fr]">
                <div>
                  {masks && work ? (
                    <SegmentPreview imageSrc={imageSrc} width={work.width} height={work.height} mask={masks.fruit} color={ANALYSIS_MODE_MAP.fruit.color} badge="ヘタ除外果実" />
                  ) : (
                    <div className="overflow-hidden rounded-xl bg-ink-950"><img src={imageSrc} alt="解析対象" className="mx-auto max-h-[52vh] w-auto object-contain" /></div>
                  )}
                </div>
                <div className="space-y-3">
                  <div className="rounded-xl border border-ink-200 p-4">
                    <p className="eyebrow">Recognition</p>
                    <div className="mt-2 flex items-end justify-between">
                      <div>
                        <p className="text-[11px] text-ink-400">認識精度</p>
                        <p className="num text-[34px] font-semibold leading-none text-ink-900">{base?.confidence ?? '—'}<span className="ml-1 text-[14px] font-normal text-ink-400">%</span></p>
                      </div>
                      <Badge tone={(base?.confidence ?? 0) >= 70 ? 'green' : (base?.confidence ?? 0) >= 45 ? 'amber' : 'red'}>
                        {(base?.confidence ?? 0) >= 70 ? '良好' : (base?.confidence ?? 0) >= 45 ? '要確認' : '低精度'}
                      </Badge>
                    </div>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink-100">
                      <div className={clsx('h-full rounded-full', (base?.confidence ?? 0) >= 70 ? 'bg-emerald-500' : (base?.confidence ?? 0) >= 45 ? 'bg-amber-400' : 'bg-berry-500')} style={{ width: `${Math.max(2, base?.confidence ?? 0)}%` }} />
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                      <div className="rounded-lg bg-ink-50 px-2 py-1.5"><dt className="text-[9.5px] text-ink-400">果実面積</dt><dd className="num font-semibold">{(base ? base.areaRatio * 100 : 0).toFixed(1)} %</dd></div>
                      <div className="rounded-lg bg-ink-50 px-2 py-1.5"><dt className="text-[9.5px] text-ink-400">処理方式</dt><dd className="font-semibold">{base?.method === 'opencv' ? 'OpenCV.js' : 'Canvas'}</dd></div>
                      <div className="rounded-lg bg-ink-50 px-2 py-1.5"><dt className="text-[9.5px] text-ink-400">充実度</dt><dd className="num font-semibold">{((base?.solidity ?? 0) * 100).toFixed(0)} %</dd></div>
                      <div className="rounded-lg bg-ink-50 px-2 py-1.5"><dt className="text-[9.5px] text-ink-400">ヘタ面積</dt><dd className="num font-semibold">{base?.calyxArea ?? 0} px</dd></div>
                    </dl>
                  </div>

                  {base?.warnings.length ? (
                    <ul className="space-y-1.5">
                      {base.warnings.map((w) => (
                        <li key={w} className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-800">
                          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {w}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => setStep(1)}>戻る</Button>
                <div className="flex flex-wrap gap-1.5">
                  <Button variant="secondary" size="sm" icon={Wand2} loading={detecting} disabled={!work} onClick={() => work && void runDetection(work.imageData)}>再認識</Button>
                  <Button variant="secondary" size="sm" icon={ScanLine} disabled={!masks} onClick={() => { setManual(true); setStep(3); }}>手動修正へ</Button>
                  <Button icon={ArrowRight} disabled={!masks} onClick={() => setStep(3)}>解析対象を選ぶ</Button>
                </div>
              </div>
            </>
          )}
        </Card>
      )}

      {step === 3 && masks && work && (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionHeader eyebrow="Target" title="解析対象" description="領域は自動生成されます。必要に応じて手動修正してください。" />
              <Badge tone={manual ? 'amber' : 'neutral'}>{manual ? '手動修正モード' : '自動認識'}</Badge>
            </div>

            <div className="mt-3">
              {manual ? (
                <MaskEditor
                  imageSrc={imageSrc}
                  width={work.width}
                  height={work.height}
                  mask={usedMask as Uint8Array}
                  color={modeMeta.color}
                  onChange={(next, op) => {
                    setEdited(cloneMask(next));
                    if (op) setHistory((prev) => [...prev, { ...op, mode }]);
                  }}
                />
              ) : (
                <SegmentPreview imageSrc={imageSrc} width={work.width} height={work.height} mask={usedMask as Uint8Array} color={modeMeta.color} badge={modeMeta.label} />
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-ink-400">
              <span>解析対象: {modeMeta.label} / 面積 {areaPct.toFixed(1)}%</span>
              <span>{metrics ? `${metrics.sampledPixels.toLocaleString('ja-JP')} 画素` : '—'}</span>
            </div>
            {areaWarning && <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">{areaWarning}</p>}
            {history.length > 0 && <p className="mt-1 text-[10.5px] text-ink-400">手動修正 {history.length} 操作（Undo 可）</p>}

            <div className="mt-3 flex items-center justify-between">
              <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => setStep(2)}>戻る</Button>
              <div className="flex gap-1.5">
                <Button variant="secondary" size="sm" onClick={() => { setManual((v) => !v); if (manual) { setEdited(null); setHistory([]); } }}>
                  {manual ? '自動認識に戻す' : '手動修正'}
                </Button>
                <Button icon={ScanLine} disabled={!metrics} onClick={goResult}>この領域で解析する</Button>
              </div>
            </div>
          </Card>

          <div className="space-y-3">
            <Card className="p-4">
              <SectionHeader eyebrow="Select" title="解析対象を選ぶ" description="選択した領域だけが色解析に使われます。" />
              <div className="mt-3 space-y-1.5">
                {ANALYSIS_MODES.map((m) => (
                  <label
                    key={m.key}
                    className={clsx('flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2 transition', mode === m.key ? 'border-ink-800 bg-ink-50/60' : 'border-ink-200 hover:bg-ink-50/50')}
                  >
                    <input type="radio" name="analysisMode" className="mt-0.5 h-3.5 w-3.5 accent-berry-600" checked={mode === m.key} onChange={() => changeMode(m.key)} />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink-900">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: m.color }} /> {m.label}
                      </span>
                      <span className="mt-0.5 block text-[10.5px] leading-relaxed text-ink-400">{m.description}</span>
                    </span>
                  </label>
                ))}
              </div>
            </Card>

            <Card className="p-4">
              <SectionHeader eyebrow="Ratio" title="抽出比率" description="果皮リングの厚みと中心部の径を変更できます。" />
              <div className="mt-3 space-y-2.5">
                <div>
                  <p className="text-[11px] font-medium text-ink-600">果皮の厚み（初期値 15%）</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {RATIO_OPTIONS.map((r) => (
                      <button key={r} type="button" onClick={() => changeRatio('peel', r)} className={clsx('rounded-md border px-2 py-1 text-[10.5px]', peelRatio === r ? 'border-amber-400 bg-amber-50 text-amber-800' : 'border-ink-200 text-ink-500')}>{r}%</button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-ink-600">中心部の径（初期値 10%）</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {RATIO_OPTIONS.map((r) => (
                      <button key={r} type="button" onClick={() => changeRatio('core', r)} className={clsx('rounded-md border px-2 py-1 text-[10.5px]', coreRatio === r ? 'border-violet-400 bg-violet-50 text-violet-800' : 'border-ink-200 text-ink-500')}>{r}%</button>
                    ))}
                  </div>
                </div>
              </div>
              <label className="mt-3 flex items-center justify-between rounded-xl border border-ink-200 px-3 py-2">
                <span className="text-[11.5px] font-medium text-ink-800">ホワイトバランス補正</span>
                <input type="checkbox" className="h-4 w-4 accent-berry-600" checked={wb} onChange={(e) => setWb(e.target.checked)} />
              </label>
              {metrics && (
                <dl className="mt-3 grid grid-cols-3 gap-1.5 text-center">
                  <div className="rounded-lg bg-ink-50 py-1.5"><dt className="text-[9.5px] text-ink-400">スコア</dt><dd className="num text-[13px] font-semibold">{metrics.colorScore.toFixed(1)}</dd></div>
                  <div className="rounded-lg bg-ink-50 py-1.5"><dt className="text-[9.5px] text-ink-400">a*</dt><dd className="num text-[13px] font-semibold">{metrics.aValue.toFixed(1)}</dd></div>
                  <div className="rounded-lg bg-ink-50 py-1.5"><dt className="text-[9.5px] text-ink-400">赤色率</dt><dd className="num text-[13px] font-semibold">{metrics.redRatio.toFixed(0)}%</dd></div>
                </dl>
              )}
            </Card>
          </div>
        </div>
      )}

      {step === 4 && metrics && masks && work && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr]">
          <Card className="p-4">
            <SectionHeader eyebrow="Result" title="解析結果" description="内容を確認して保存してください。" />
            <div className="mt-3">
              <SegmentPreview imageSrc={imageSrc} width={work.width} height={work.height} mask={usedMask as Uint8Array} color={modeMeta.color} badge={modeMeta.label} />
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-ink-400">
              <span>{modeMeta.label} / 面積 {areaPct.toFixed(1)}%</span>
              <span>{metrics.sampledPixels.toLocaleString('ja-JP')} 画素 / WB {metrics.gains ? 'ON' : 'OFF'}</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-lg border border-ink-200 px-2.5 py-1.5"><span className="text-ink-400">自動認識精度</span><p className="num font-semibold text-ink-900">{base?.confidence ?? 0}%</p></div>
              <div className="rounded-lg border border-ink-200 px-2.5 py-1.5"><span className="text-ink-400">手動修正</span><p className="font-semibold text-ink-900">{history.length ? `あり（${history.length}操作）` : 'なし'}</p></div>
            </div>
            <label className="mt-3 flex items-start gap-2 rounded-xl border border-ink-200 px-3 py-2">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-berry-600" checked={saveAll} onChange={(e) => setSaveAll(e.target.checked)} />
              <span className="text-[11px] leading-relaxed text-ink-600">果実全体・果皮・果肉・中心部を同一画像からまとめて保存する（比較用に5件の記録を作成）</span>
            </label>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="eyebrow">Flesh color score</p>
                <p className="num mt-1 text-[34px] font-semibold leading-none text-ink-900">{metrics.colorScore.toFixed(1)}</p>
                <p className="mt-1 text-[11px] text-ink-500">{band?.label}（{band?.min}–{band?.max}）</p>
              </div>
              <Badge tone="neutral">{modeMeta.label}</Badge>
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
              <Row label="解析対象面積" value={`${areaPct.toFixed(1)} %`} />
            </dl>
            <div className="mt-4 flex items-center justify-between">
              <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => setStep(3)}>調整</Button>
              <Button icon={Sparkles} loading={saving} onClick={() => void save()}>解析して保存</Button>
            </div>
          </Card>

          {comparison && (
            <Card className="p-4 lg:col-span-2">
              <SectionHeader eyebrow="Comparison" title="同一画像の区分別比較" description="同じ画像から抽出した果実全体・果皮・果肉・中心部の指標を比較します。" />
              <div className="mt-4 grid gap-4 lg:grid-cols-3">
                <div>
                  <p className="mb-2 text-[11px] font-medium text-ink-600">棒グラフ（果肉色スコア）</p>
                  <BarsChart items={COMPARE_KEYS.map((key) => ({ label: ANALYSIS_MODE_MAP[key].label, value: comparison[key]?.colorScore ?? 0, color: ANALYSIS_MODE_MAP[key].color }))} />
                </div>
                <div>
                  <p className="mb-2 text-[11px] font-medium text-ink-600">折れ線グラフ（スコア推移）</p>
                  <MultiLineChart
                    labels={COMPARE_KEYS.map((key) => ANALYSIS_MODE_MAP[key].short)}
                    series={[{ label: '果肉色スコア', color: '#e11d48', points: COMPARE_KEYS.map((key) => comparison[key]?.colorScore ?? null) }]}
                    height={160}
                  />
                </div>
                <div>
                  <p className="mb-2 text-[11px] font-medium text-ink-600">ヒートマップ（指標別・0–100 正規化）</p>
                  <Heatmap
                    rows={COMPARE_KEYS.map((key) => ANALYSIS_MODE_MAP[key].short)}
                    cols={[{ label: 'スコア' }, { label: 'a*' }, { label: 'RI' }, { label: '赤色率' }, { label: '色ムラ' }]}
                    values={COMPARE_KEYS.map((key) => {
                      const m = comparison[key];
                      if (!m) return [null, null, null, null, null];
                      return [
                        m.colorScore,
                        Math.max(0, Math.min(100, ((m.aValue - 10) / 38) * 100)),
                        Math.max(0, Math.min(100, ((m.redIndex - 0.1) / 0.5) * 100)),
                        Math.max(0, Math.min(100, (m.redRatio / 85) * 100)),
                        Math.max(0, Math.min(100, (m.colorVariance / 12) * 100)),
                      ];
                    })}
                  />
                </div>
              </div>
            </Card>
          )}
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
