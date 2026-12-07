import { Link } from 'react-router-dom';
import { BarChart3, TrendingUp } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { Card, EmptyState, SectionHeader, Spinner } from '../components/ui';
import { PageHeading } from '../components/Layout';
import { Histogram, TrendChart, VarietyBars } from '../components/charts';
import { histogram, summary, timeSeries, varietyAverages } from '../lib/stats';

export default function AnalyticsPage() {
  const { records, loading } = useApp();
  const stats = summary(records);
  const points = timeSeries(records);
  const bins = histogram(records.map((r) => r.colorScore));
  const varieties = varietyAverages(records);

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
