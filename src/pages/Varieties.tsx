import { Link } from 'react-router-dom';
import { BarChart3 } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { Card, EmptyState, SectionHeader, Spinner } from '../components/ui';
import { PageHeading } from '../components/Layout';
import { VarietyBars } from '../components/charts';
import { varietyAverages } from '../lib/stats';

export default function VarietiesPage() {
  const { records, loading } = useApp();
  const averages = varietyAverages(records);

  return (
    <div>
      <PageHeading eyebrow="Comparison" title="品種比較" description="品種ごとの平均果肉色スコアを比較します。" />

      {loading ? (
        <Spinner label="集計中" />
      ) : averages.length === 0 ? (
        <Card><EmptyState icon={BarChart3} title="比較できる記録がありません" description="解析を保存すると、品種ごとの平均スコアが表示されます。" action={<Link to="/new" className="btn-primary btn-sm">新規解析</Link>} /></Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <Card className="p-5">
            <SectionHeader eyebrow="Average score" title="品種平均果肉色スコア" description="0〜100点。棒の長さが平均スコアです。" />
            <div className="mt-5">
              <VarietyBars items={averages} />
            </div>
          </Card>
          <Card className="overflow-hidden">
            <div className="border-b border-ink-200 px-4 py-3">
              <SectionHeader eyebrow="Detail" title="品種別サマリ" />
            </div>
            <table className="w-full text-[12px]">
              <thead className="bg-ink-50 text-[10px] uppercase tracking-wide text-ink-400">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">品種</th>
                  <th className="px-2 py-2 text-right font-medium">平均</th>
                  <th className="px-2 py-2 text-right font-medium">最小</th>
                  <th className="px-2 py-2 text-right font-medium">最大</th>
                  <th className="px-4 py-2 text-right font-medium">n</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {averages.map((a) => (
                  <tr key={a.variety}>
                    <td className="px-4 py-2 font-medium text-ink-900">{a.variety}</td>
                    <td className="num px-2 py-2 text-right font-semibold text-ink-900">{a.mean.toFixed(1)}</td>
                    <td className="num px-2 py-2 text-right text-ink-500">{a.min.toFixed(1)}</td>
                    <td className="num px-2 py-2 text-right text-ink-500">{a.max.toFixed(1)}</td>
                    <td className="num px-4 py-2 text-right text-ink-400">{a.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </div>
  );
}
