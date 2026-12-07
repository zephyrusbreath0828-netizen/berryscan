import { useEffect } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { FileQuestion } from 'lucide-react';
import { Layout } from './components/Layout';
import HomePage from './pages/Home';
import NewAnalysisPage from './pages/NewAnalysis';
import RecordsPage from './pages/Records';
import RecordDetailPage from './pages/RecordDetail';
import VarietiesPage from './pages/Varieties';
import AnalyticsPage from './pages/Analytics';
import SettingsPage from './pages/Settings';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="new" element={<NewAnalysisPage />} />
          <Route path="records" element={<RecordsPage />} />
          <Route path="records/:id" element={<RecordDetailPage />} />
          <Route path="varieties" element={<VarietiesPage />} />
          <Route path="analytics" element={<AnalyticsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </>
  );
}

function NotFound() {
  return (
    <div className="py-24 text-center">
      <FileQuestion className="mx-auto h-8 w-8 text-ink-300" />
      <p className="mt-4 text-[15px] font-semibold text-ink-800">ページが見つかりません</p>
      <Link to="/" className="btn-secondary mt-4 inline-flex">ホームへ戻る</Link>
    </div>
  );
}
