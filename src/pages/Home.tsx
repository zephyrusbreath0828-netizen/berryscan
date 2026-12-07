import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, Camera, Images, Leaf, ScanLine, Sprout, TrendingUp } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { Badge, Card, EmptyState, ScorePill, SectionHeader, Spinner, StatusDot } from '../components/ui';
import { PageHeading } from '../components/Layout';
import { formatDate, relativeDate, summary, varietyAverages } from '../lib/stats';
import { Sparkline } from '../components/charts';

export default function HomePage() {
  const { records, loading, totalCount, mode } = useApp();
  const stats = summary(records);
  const varieties = varietyAverages(records).slice(0, 3);
  const recent = records.slice(0, 6);
  const trend = [...records].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)).map((r) => r.colorScore).slice(-12);

  return (
    <div>
      <PageHeading
        eyebrow="Dashboard"
        title="ホーム"
        description="登録した解析の概要と最近の記録を確認できます。"
        actions={
          <>
            <Badge tone={mode === 'firebase' ? 'green' : 'amber'}>
              <StatusDot tone={mode === 'firebase' ? 'ok' : 'warn'} />
              {mode === 'firebase' ? 'Firestore' : 'ローカル'}
            </Badge>
            <Link to="/new" className="btn-primary btn-sm">
              <ScanLine className="h-4 w-4" /> 新規解析
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="登録解析数" value={String(totalCount || records.length)} unit="件" icon={Images} />
        <StatCard label="品種数" value={String(stats.varieties)} unit="品種" icon={Leaf} />
        <StatCard label="個体数" value={String(stats.plants)} unit="個体" icon={Sprout} />
        <StatCard label="平均スコア" value={stats.avgScore ? stats.avgScore.toFixed(1) : '—'} unit="点" icon={TrendingUp} extra={trend.length > 1 ? <Sparkline values={trend} /> : undefined} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-4">
          <SectionHeader
            eyebrow="Recent"
            title="最近の解析"
            action={<Link to="/records" className="text-[11.5px] font-medium text-berry-600 hover:underline">すべて見る</Link>}
          />
          {loading ? (
            <Spinner label="読み込み中" />
          ) : recent.length === 0 ? (
            <EmptyState icon={Camera} title="まだ解析がありません" description="断面画像を撮影して、最初の解析をはじめましょう。" action={<Link to="/new" className="btn-primary btn-sm">新規解析をはじめる</Link>} />
          ) : (
            <ul className="mt-3 divide-y divide-ink-100">
              {recent.map((r) => (
                <li key={r.id}>
                  <Link to={`/records/${r.id}`} className="flex items-center gap-3 py-2.5 hover:bg-ink-50/60">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-ink-900">
                        {r.varietyName}
                        {r.plantId && <span className="ml-1.5 text-[11px] font-normal text-ink-400">個体 {r.plantId}</span>}
                        {r.fruitNo && <span className="ml-1 text-[11px] font-normal text-ink-400">No.{r.fruitNo}</span>}
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-ink-400">
                        {formatDate(r.measurementDate)} ・ {relativeDate(r.createdAt)} ・ {r.lightingCondition}
                      </p>
                    </div>
                    <ScorePill score={r.colorScore} size="sm" />
                    <ArrowRight className="h-3.5 w-3.5 text-ink-300" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-4">
            <SectionHeader eyebrow="Varieties" title="品種別の平均" action={<Link to="/varieties" className="text-[11.5px] font-medium text-berry-600 hover:underline">比較</Link>} />
            {varieties.length === 0 ? (
              <p className="py-6 text-center text-[12px] text-ink-400">データがありません</p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {varieties.map((v) => (
                  <li key={v.variety}>
                    <div className="flex items-baseline justify-between text-[12px]">
                      <span className="text-ink-700">{v.variety}</span>
                      <span className="num font-semibold text-ink-900">{v.mean.toFixed(1)}</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-ink-100">
                      <div className="h-full rounded-full bg-gradient-to-r from-berry-300 to-berry-600" style={{ width: `${Math.max(2, v.mean)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-4">
            <SectionHeader eyebrow="Quick actions" title="すぐに使う" />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <QuickLink to="/new" label="新規解析" icon={ScanLine} />
              <QuickLink to="/records" label="解析履歴" icon={Images} />
              <QuickLink to="/varieties" label="品種比較" icon={BarChart3} />
              <QuickLink to="/analytics" label="グラフ分析" icon={TrendingUp} />
            </div>
          </Card>
        </div>
      </div>

      <Card className="mt-4 p-4">
        <p className="text-[11px] leading-relaxed text-ink-500">
          解析結果は Firestore（analysis_records）に保存され、解析画像は端末内の IndexedDB にのみ保存されます。画像が外部へ送信されることはありません。
        </p>
      </Card>
    </div>
  );
}

function StatCard({ label, value, unit, icon: Icon, extra }: { label: string; value: string; unit: string; icon: typeof Images; extra?: React.ReactNode }) {
  return (
    <Card className="p-3.5">
      <div className="flex items-start justify-between">
        <p className="text-[10.5px] font-medium uppercase tracking-wider text-ink-400">{label}</p>
        <Icon className="h-3.5 w-3.5 text-ink-300" />
      </div>
      <p className="mt-1.5 flex items-baseline gap-1">
        <span className="num text-[26px] font-semibold leading-none tracking-tight text-ink-900">{value}</span>
        <span className="text-[10.5px] text-ink-400">{unit}</span>
      </p>
      {extra && <div className="mt-1">{extra}</div>}
    </Card>
  );
}

function QuickLink({ to, label, icon: Icon }: { to: string; label: string; icon: typeof Images }) {
  return (
    <Link to={to} className="flex items-center gap-2 rounded-lg border border-ink-200 px-2.5 py-2 text-[12px] text-ink-700 transition hover:border-berry-200 hover:bg-berry-50/50">
      <Icon className="h-3.5 w-3.5 text-berry-500" /> {label}
    </Link>
  );
}
