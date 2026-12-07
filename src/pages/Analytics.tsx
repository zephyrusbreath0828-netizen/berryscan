import { Link } from 'react-router-dom';
import { TrendingUp } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { Card, EmptyState, SectionHeader, Spinner } from '../components/ui';
import { PageHeading } from '../components/Layout';
import { BarsChart, Heatmap, Histogram, MultiLineChart, TrendChart, VarietyBars } from '../components/charts';
import { histogram, modeAverages, modeSeries, modeVarietyMatrix, summary, timeSeries, varietyAverages } from '../lib/stats';
import { ANALYSIS_MODE_MAP } from '../types';

export default function AnalyticsPage() {
  const { records, loading } = useApp();
  const stats = summary(records);
  const points = timeSeries(records);
  const bins = histogram(records.map((r) => r.colorScore));
  const varieties = varietyAverages(records);
  const modes = modeAverages(records);
  const series = modeSeries(records);
  const matrix = modeVarietyMatrix(records);

  return (
    <div>
      <PageHeading eyebrow="Analytics" title="グラフ分析" description="時系列推移・品種比較・スコア分布をまとめて確認できます。" />

      {loading ? (
        <Spinner label="集計中" />
      ) : records.length === 0 ? (
        <Card><EmptyState icon={TrendingUp} title="分析できるデータがありません" description="解析を保存すると、グラフが表示されます。" action={<Link to="/new" className="btn-primary btn-sm">新規解析</Link>} /></Card>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {([
              ['解析数', stats.count, '件'],
              ['品種数', stats.varieties, '品種'],
              ['個体数', stats.plants, '個体'],
              ['平均スコア', stats.avgScore, '点'],
            ] as const).map(([label, value, unit]) => (
              <Card key={label} className="p-3.5">
                <p className="text-[10.5px] uppercase tracking-wider text-ink-400">{label}</p>
                <p className="mt-1 num text-[22px] font-semibold leading-none text-ink-900">{value}<span className="ml-1 text-[10px] font-normal text-ink-400">{unit}</span></p>
              </Card>
            ))}
          </div>

          <Card className="p-5">
            <SectionHeader eyebrow="Segments" title="解析対象の比較" description="果実全体・果皮・果肉・中心部などの区分別平均スコア。" />
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <BarsChart items={modes.map((m) => ({ label: m.label, value: m.mean, color: m.color, sub: `n=${m.count}` }))} />
              <div>
                <p className="mb-2 text-[10.5px] text-ink-400">測定日ごとの区分別スコア</p>
                <MultiLineChart labels={series.dates} series={series.series} height={170} />
              </div>
            </div>
            <div className="mt-4">
              <p className="mb-2 text-[10.5px] text-ink-400">品種 × 解析対象のヒートマップ（平均スコア）</p>
              <Heatmap
                rows={matrix.varieties}
                cols={matrix.modes.map((m) => ({ label: ANALYSIS_MODE_MAP[m].short, color: ANALYSIS_MODE_MAP[m].color }))}
                values={matrix.cells}
              />
            </div>
          </Card>

          <Card className="p-5">
            <SectionHeader eyebrow="Time series" title="時系列推移" description="測定日順の果肉色スコア。点にカーソルを合わせると詳細が出ます。" />
            <div className="mt-3"><TrendChart points={points} /></div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <SectionHeader eyebrow="Varieties" title="品種比較" action={<Link to="/varieties" className="text-[11.5px] text-berry-600 hover:underline">詳細</Link>} />
              <div className="mt-4"><VarietyBars items={varieties} /></div>
            </Card>
            <Card className="p-5">
              <SectionHeader eyebrow="Distribution" title="スコア分布（ヒストグラム）" description="10点刻みの件数分布。" />
              <div className="mt-4"><Histogram bins={bins} /></div>
              <p className="mt-2 text-[10.5px] text-ink-400">濃い色ほど高スコア帯（濃赤）を示します。</p>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
