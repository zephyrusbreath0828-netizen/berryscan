import { useEffect, useState } from 'react';
import { Cloud, CloudOff, Database, Download, FileJson, HardDrive, Info, Laptop, RefreshCw, ShieldCheck, SlidersHorizontal, Smartphone, SmartphoneCharging, Wifi } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { Badge, Button, Card, SectionHeader, TextInput } from '../components/ui';
import { PageHeading } from '../components/Layout';
import { useInstallPrompt, useOnlineStatus } from '../lib/pwa';
import { repository } from '../lib/repository';
import { formatBytes } from '../lib/stats';
import { downloadCsv, downloadExcel, exportFilename } from '../lib/export';
import { FIREBASE_PROJECT_ID, isFirebaseConfigured } from '../lib/firebase';

export default function SettingsPage() {
  const { settings, updateSettings, mode, pending, syncPending, records, notify } = useApp();
  const online = useOnlineStatus();
  const { canInstall, promptInstall, installed, isIOS } = useInstallPrompt();
  const [estimate, setEstimate] = useState<{ usage: number; quota: number } | null>(null);
  const [images, setImages] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [threshold, setThreshold] = useState(String(settings.redThreshold));
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    void repository.storageEstimate().then(setEstimate);
    void repository.localImageCount().then(setImages);
  }, [records.length]);

  useEffect(() => setThreshold(String(settings.redThreshold)), [settings.redThreshold]);

  const commitThreshold = () => {
    const v = Number(threshold);
    if (Number.isFinite(v)) updateSettings({ redThreshold: Math.max(0, Math.min(60, Math.round(v))) });
    else setThreshold(String(settings.redThreshold));
  };

  const handleExcel = async () => {
    setExporting(true);
    try {
      await downloadExcel(records, exportFilename('BerryScan_全記録', 'xlsx'));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Excel 出力に失敗しました', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <PageHeading eyebrow="Settings" title="設定" description="保存先・解析パラメータ・アプリの状態を管理します。" actions={<Badge tone="neutral">v1.0.0</Badge>} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <SectionHeader eyebrow="Storage" title="保存先" description="解析結果は Firestore、画像は端末内。" />
          <div className={`mt-4 rounded-xl border p-4 ${mode === 'firebase' ? 'border-emerald-200 bg-emerald-50/60' : 'border-amber-200 bg-amber-50/60'}`}>
            <div className="flex items-start gap-2.5">
              {mode === 'firebase' ? <Cloud className="mt-0.5 h-5 w-5 text-emerald-600" /> : <CloudOff className="mt-0.5 h-5 w-5 text-amber-600" />}
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-ink-900">{mode === 'firebase' ? 'Firebase（Firestore）' : 'ローカルモード（この端末）'}</p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-ink-600">
                  {mode === 'firebase'
                    ? '解析結果を analysis_records に保存しています。画像は IndexedDB（berryscan_local）に保存します。'
                    : 'Firebase が未設定のため、端末内のみに保存しています。.env.local に VITE_FIREBASE_* を設定してください。'}
                </p>
                {mode === 'firebase' && <p className="mt-1 truncate text-[10.5px] text-ink-400">project: {FIREBASE_PROJECT_ID}</p>}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[10.5px]">
              <Badge tone={online ? 'green' : 'amber'}><Wifi className="h-3 w-3" /> {online ? 'オンライン' : 'オフライン'}</Badge>
              {pending > 0 && <Badge tone="amber">未同期 {pending} 件</Badge>}
              {pending > 0 && (
                <Button size="sm" variant="secondary" icon={RefreshCw} loading={syncing} onClick={async () => { setSyncing(true); try { await syncPending(); } finally { setSyncing(false); } }}>
                  再送する
                </Button>
              )}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 text-[11.5px]">
            <div className="rounded-lg border border-ink-200 px-2.5 py-2">
              <p className="text-[9.5px] text-ink-400">端末使用量</p>
              <p className="num mt-0.5 font-semibold text-ink-800">{estimate ? formatBytes(estimate.usage) : '—'}</p>
            </div>
            <div className="rounded-lg border border-ink-200 px-2.5 py-2">
              <p className="text-[9.5px] text-ink-400">空き容量</p>
              <p className="num mt-0.5 font-semibold text-ink-800">{estimate ? formatBytes(Math.max(0, estimate.quota - estimate.usage)) : '—'}</p>
            </div>
            <div className="rounded-lg border border-ink-200 px-2.5 py-2">
              <p className="text-[9.5px] text-ink-400">端末内画像</p>
              <p className="num mt-0.5 font-semibold text-ink-800">{images} 件</p>
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <SectionHeader eyebrow="Analysis" title="解析パラメータ" description="新規解析に適用されます。" />
          <div className="mt-4 space-y-2.5">
            <div className="rounded-xl border border-ink-200 p-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[12.5px] font-medium text-ink-800">赤色しきい値（a*）</p>
                  <p className="text-[10px] text-ink-400">この値以上の画素を赤色と判定</p>
                </div>
                <TextInput value={threshold} type="number" min={0} max={60} onChange={(e) => setThreshold(e.target.value)} onBlur={commitThreshold} onKeyDown={(e) => e.key === 'Enter' && commitThreshold()} className="w-16 py-1 text-center" />
              </div>
              <input type="range" min={0} max={60} value={Number(threshold) || 0} onChange={(e) => setThreshold(e.target.value)} onMouseUp={commitThreshold} onTouchEnd={commitThreshold} className="mt-2.5 w-full accent-berry-600" />
            </div>
            {([
              ['excludeDark', '暗部（種子・陰影）を除外', 'V < 17% の画素を計算から除外'],
              ['excludeBackground', '白背景を除外', '低彩度・高輝度の画素を除外'],
              ['whiteBalance', 'ホワイトバランス補正を既定で ON', 'グレーワールド法による色かぶり補正'],
            ] as const).map(([key, title, desc]) => (
              <label key={key} className="flex items-center justify-between gap-3 rounded-xl border border-ink-200 px-3 py-2.5">
                <span>
                  <span className="block text-[12.5px] font-medium text-ink-800">{title}</span>
                  <span className="block text-[10px] text-ink-400">{desc}</span>
                </span>
                <input type="checkbox" className="h-4 w-4 accent-berry-600" checked={settings[key]} onChange={(e) => updateSettings({ [key]: e.target.checked })} />
              </label>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <SectionHeader eyebrow="Install" title="アプリとして使う" description="PWA としてホーム画面に追加できます。" />
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[{ icon: Smartphone, label: 'Android' }, { icon: SmartphoneCharging, label: 'iPhone' }, { icon: Laptop, label: 'PC' }].map((item) => (
              <div key={item.label} className="rounded-lg border border-ink-200 py-3">
                <item.icon className="mx-auto h-4 w-4 text-ink-400" />
                <p className="mt-1 text-[10.5px] text-ink-600">{item.label}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between rounded-lg bg-berry-50/60 px-3 py-2.5">
            <span className="text-[11.5px] text-berry-900">
              {installed ? 'インストール済み' : canInstall ? 'インストール可能' : isIOS ? 'Safari の「共有」から追加' : 'ブラウザメニューから追加'}
            </span>
            {canInstall && !installed ? <Button size="sm" icon={Download} onClick={() => void promptInstall()}>追加する</Button> : <Badge tone={installed ? 'green' : 'neutral'}>{installed ? 'Installed' : 'PWA'}</Badge>}
          </div>
          <ul className="mt-2 space-y-1 text-[10.5px] leading-relaxed text-ink-400">
            <li>・オフラインでも画面と保存済み記録を表示できます。</li>
            <li>・インストール後は全画面表示で起動します。</li>
            <li>・更新は次回起動時に自動適用されます。</li>
          </ul>
        </Card>

        <Card className="p-5">
          <SectionHeader eyebrow="Data" title="エクスポート" description="研究ノートや統計ソフト向けに出力できます。" />
          <div className="mt-4 space-y-2">
            <button type="button" onClick={() => downloadCsv(records, exportFilename('BerryScan_全記録', 'csv'))} disabled={!records.length} className="flex w-full items-center gap-3 rounded-xl border border-ink-200 px-3.5 py-3 text-left hover:border-ink-300 hover:bg-ink-50 disabled:opacity-40">
              <FileJson className="h-4 w-4 text-ink-400" />
              <span className="flex-1"><span className="block text-[12.5px] font-medium text-ink-800">CSV（UTF-8 BOM）</span><span className="block text-[10px] text-ink-400">Excel でそのまま開けます</span></span>
              <Download className="h-4 w-4 text-ink-300" />
            </button>
            <button type="button" onClick={() => void handleExcel()} disabled={!records.length} className="flex w-full items-center gap-3 rounded-xl border border-ink-200 px-3.5 py-3 text-left hover:border-ink-300 hover:bg-ink-50 disabled:opacity-40">
              <Database className="h-4 w-4 text-ink-400" />
              <span className="flex-1"><span className="block text-[12.5px] font-medium text-ink-800">Excel（.xlsx）</span><span className="block text-[10px] text-ink-400">指標定義シート付き</span></span>
              <Download className="h-4 w-4 text-ink-300" />
            </button>
          </div>
          <p className="mt-3 flex items-start gap-1.5 text-[10.5px] leading-relaxed text-ink-400">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            エクスポートは読込済みの記録が対象です。全件出力する場合は解析履歴で「さらに読み込む」を実行してください。
          </p>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <SectionHeader eyebrow="About" title="このアプリについて" />
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 text-[11.5px] leading-relaxed text-ink-600">
              <p className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-berry-500" />画像は端末内 IndexedDB（<code className="rounded bg-ink-100 px-1">berryscan_local</code>）に保存し、Firestore には送信しません。</p>
              <p className="flex items-start gap-2"><SlidersHorizontal className="mt-0.5 h-3.5 w-3.5 shrink-0 text-berry-500" />解析はブラウザ内（Canvas）で実行。外部 API へ画像を送信しません。</p>
              <p className="flex items-start gap-2"><HardDrive className="mt-0.5 h-3.5 w-3.5 shrink-0 text-berry-500" />Firebase 未設定でもローカルモードで全機能が動作します。</p>
            </div>
            <div className="rounded-xl border border-ink-200 p-3.5 text-[11px] leading-relaxed text-ink-500">
              <p className="font-semibold text-ink-700">指標の定義</p>
              <ul className="mt-1.5 space-y-1">
                <li>Red Index = (R − G) / (R + G)</li>
                <li>赤色面積率 = a* ≥ しきい値の画素割合</li>
                <li>色ムラ指数 = a* の標準偏差</li>
                <li>スコア = a*(45%) + RI(30%) + 面積率(25%)</li>
              </ul>
              <p className="mt-2 text-[10px] text-ink-400">BerryScan v1.0.0 / CIELAB D65</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 pt-3 text-[10.5px] text-ink-400">
            <span>BerryScan v1.0.0 — 研究・育種支援ツール</span>
            <span>{isFirebaseConfigured ? 'Firebase 設定済み' : 'Firebase 未設定（ローカルモード）'}</span>
          </div>
        </Card>
      </div>
    </div>
  );
}
