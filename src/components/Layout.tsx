import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import { BarChart3, Download, Home, Images, Menu, Plus, ScanLine, Settings, Smartphone, TrendingUp, WifiOff, X } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { useInstallPrompt, useOnlineStatus } from '../lib/pwa';
import { Badge, Button, StatusDot } from './ui';
import { StrawberryMark } from './ScoreRing';

const NAV = [
  { to: '/', label: 'ホーム', icon: Home, end: true },
  { to: '/new', label: '新規解析', icon: ScanLine },
  { to: '/records', label: '解析履歴', icon: Images },
  { to: '/varieties', label: '品種比較', icon: BarChart3 },
  { to: '/analytics', label: '分析', icon: TrendingUp },
];

const BOTTOM = [
  { to: '/', label: 'ホーム', icon: Home, end: true },
  { to: '/new', label: '解析', icon: Plus },
  { to: '/records', label: '履歴', icon: Images },
  { to: '/varieties', label: '比較', icon: BarChart3 },
  { to: '/settings', label: '設定', icon: Settings },
];

export function Brand({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-berry-600 text-white shadow-sm">
        <StrawberryMark className="h-5 w-5" />
      </span>
      <span>
        <span className="block text-[15px] font-semibold tracking-tight text-ink-900">BerryScan</span>
        {!compact && <span className="block text-[10px] uppercase tracking-[0.18em] text-ink-400">Flesh color analyzer</span>}
      </span>
    </div>
  );
}

export function PageHeading({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="mt-1 text-[22px] font-semibold tracking-tight text-ink-900 sm:text-[26px]">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-ink-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Layout() {
  const { mode, pending } = useApp();
  const online = useOnlineStatus();
  const { canInstall, promptInstall, isIOS } = useInstallPrompt();
  const [menuOpen, setMenuOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-dvh bg-[#f6f6f7] md:pl-[240px]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[240px] flex-col border-r border-ink-200/70 bg-white px-4 py-5 md:flex">
        <Brand />
        <nav className="mt-7 space-y-1">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition',
                  isActive ? 'bg-berry-50 font-semibold text-berry-700' : 'text-ink-600 hover:bg-ink-50',
                )
              }
            >
              <item.icon className="h-4 w-4" />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-5 rounded-xl border border-berry-100 bg-berry-50/60 p-3">
          <Button size="sm" icon={Plus} className="w-full" onClick={() => window.location.assign('/new')}>
            解析をはじめる
          </Button>
          <p className="mt-2 text-[10.5px] leading-relaxed text-berry-900/70">断面写真を撮って、そのまま解析できます。</p>
        </div>

        <div className="mt-auto space-y-2 pt-6">
          <button type="button" onClick={() => setInstallOpen(true)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] text-ink-600 hover:bg-ink-50">
            <Download className="h-3.5 w-3.5 text-ink-400" /> アプリとしてインストール
          </button>
          <NavLink to="/settings" className={({ isActive }) => clsx('flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12px] text-ink-600 hover:bg-ink-50', isActive && 'bg-ink-100 text-ink-900')}>
            <Settings className="h-3.5 w-3.5 text-ink-400" /> 設定
          </NavLink>
          <div className="rounded-xl border border-ink-200/70 bg-white p-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[10.5px] font-semibold text-ink-500">
                <StatusDot tone={online ? (mode === 'firebase' ? 'ok' : 'warn') : 'off'} />
                {mode === 'firebase' ? 'Firestore 接続' : 'ローカルモード'}
              </span>
              <span className="text-[9.5px] text-ink-400">v1.0.0</span>
            </div>
            <p className="mt-1 text-[9.5px] leading-relaxed text-ink-400">
              {mode === 'firebase' ? '解析結果はクラウド、画像は端末内に保存' : '端末内のみに保存されます'}
            </p>
            {pending > 0 && <p className="mt-1 rounded bg-amber-50 px-1.5 py-0.5 text-[9.5px] text-amber-700">未同期 {pending} 件</p>}
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-ink-200/60 bg-[#f6f6f7]/90 px-4 py-2.5 backdrop-blur md:hidden">
        <Brand compact />
        <div className="flex items-center gap-1">
          {canInstall && (
            <button type="button" onClick={() => void promptInstall()} className="rounded-lg p-2 text-ink-500 hover:bg-ink-100" aria-label="インストール">
              <Download className="h-4.5 w-4.5" />
            </button>
          )}
          <button type="button" onClick={() => setMenuOpen((v) => !v)} className="rounded-lg p-2 text-ink-500 hover:bg-ink-100" aria-label="メニュー">
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        {menuOpen && (
          <div className="absolute inset-x-0 top-full grid grid-cols-2 gap-1.5 border-b border-ink-200 bg-white p-3 shadow-md">
            {[...NAV, { to: '/settings', label: '設定', icon: Settings }].map((item) => (
              <NavLink key={item.to} to={item.to} className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] text-ink-700 hover:bg-ink-50">
                <item.icon className="h-4 w-4 text-ink-400" /> {item.label}
              </NavLink>
            ))}
          </div>
        )}
      </header>

      {!online && (
        <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-[11.5px] text-amber-800">
          <WifiOff className="h-3.5 w-3.5" /> オフラインです。保存済みの記録とアプリ画面はそのまま利用できます。
        </div>
      )}
      {pending > 0 && (
        <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50/80 px-4 py-1.5 text-[11.5px] text-amber-800">
          未同期の解析が {pending} 件あります（端末内に保持）。設定画面から再送できます。
        </div>
      )}

      <main className="mx-auto w-full max-w-[1040px] px-4 pb-28 pt-5 sm:px-6 md:pb-10">
        <Outlet />
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-200 bg-white/95 backdrop-blur md:hidden" style={{ paddingBottom: 'var(--safe-bottom)' }}>
        <div className="grid grid-cols-5">
          {BOTTOM.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => clsx('flex flex-col items-center gap-0.5 py-2 text-[10px]', isActive ? 'text-berry-600' : 'text-ink-400')}
            >
              <item.icon className="h-5 w-5" />
              {item.label}
            </NavLink>
          ))}
        </div>
      </nav>

      {installOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center" onClick={() => setInstallOpen(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <Smartphone className="h-5 w-5 text-berry-600" />
              <h2 className="text-[15px] font-semibold text-ink-900">アプリとしてインストール</h2>
            </div>
            <div className="mt-3 space-y-2 text-[12px] leading-relaxed text-ink-600">
              <p><strong>Android（Chrome）</strong>：メニューの「アプリをインストール」または下のボタン。</p>
              <p><strong>iPhone（Safari）</strong>：共有ボタン → 「ホーム画面に追加」。</p>
              <p><strong>PC（Chrome / Edge）</strong>：アドレスバー右のインストールアイコン。</p>
            </div>
            <div className="mt-4 flex gap-2">
              {canInstall ? (
                <Button size="sm" className="flex-1" onClick={() => { void promptInstall(); setInstallOpen(false); }}>
                  インストールする
                </Button>
              ) : (
                <Button size="sm" variant="secondary" className="flex-1" onClick={() => setInstallOpen(false)}>
                  {isIOS ? 'Safari の共有メニューから追加' : '閉じる'}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
