import React, { useState, useEffect, useMemo, useRef } from 'react';
import * as XLSX from 'xlsx';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, AreaChart, Area, Cell
} from 'recharts';
import {
  TrendingUp, TrendingDown, DollarSign, Percent, Calendar as CalendarIcon,
  Plus, Image as ImageIcon, Upload, Trash2, LayoutDashboard, List,
  ChevronLeft, ChevronRight, X, Loader2, Sparkles, Target, Activity,
  ArrowUpRight, ArrowDownRight, Wallet, Award, AlertCircle, CheckCircle2,
  Pencil, Save, FileText, Clock, Globe, Sun, Moon,
  FileSpreadsheet, Download
} from 'lucide-react';

const STORAGE_KEY = 'forex-journal-v1';

const DEFAULT_DATA = {
  trades: [],
  settings: { initialCapital: 10000, currency: 'USD', brokerOffset: 0 }
};

// ---------- timezone helpers ----------
// Broker time (as shown in MT5) <-> stored UTC ISO.
// User-local display is handled by the browser's own timezone via toLocaleString.
const pad2 = (n) => String(n).padStart(2, '0');

// Convert a "broker local" datetime-local string ("YYYY-MM-DDTHH:MM")
// to a true UTC ISO string, given the broker's GMT offset in hours.
const brokerLocalToUTC = (localStr, brokerOffset = 0) => {
  if (!localStr) return null;
  const [datePart, timePart = '00:00'] = localStr.split('T');
  const [y, mo, d] = datePart.split('-').map(Number);
  const [h, mi] = timePart.split(':').map(Number);
  const ms = Date.UTC(y, mo - 1, d, h, mi, 0) - brokerOffset * 3600 * 1000;
  return new Date(ms).toISOString();
};

// Convert stored UTC ISO -> "YYYY-MM-DDTHH:MM" in broker local time,
// suitable as the value of a <input type="datetime-local"> field.
const utcToBrokerLocalInput = (iso, brokerOffset = 0) => {
  if (!iso) return '';
  const ms = new Date(iso).getTime() + brokerOffset * 3600 * 1000;
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
};

const offsetLabel = (n) => {
  const v = Number(n) || 0;
  if (v === 0) return 'GMT';
  return 'GMT' + (v > 0 ? '+' : '') + v;
};

// Format a hold duration (ms) as "Xh Ym" / "Xd Yh" / "Zm".
const fmtHold = (ms) => {
  if (!ms || ms < 0) return '—';
  const totalMin = Math.floor(ms / 60000);
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
};

const DOW_LABELS_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const DOW_LABELS_LONG = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
// Convert JS getDay() (0=Sun..6=Sat) -> Monday-first index (0=Mon..6=Sun)
const jsDayToMonFirst = (n) => (n + 6) % 7;

// ---------- utils ----------
const fmtMoney = (n, cur = 'USD') => {
  const v = Number(n) || 0;
  return (v < 0 ? '-' : '') + '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const fmtPct = (n) => (n >= 0 ? '+' : '') + (Number(n) || 0).toFixed(2) + '%';
const fmtDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};
const fmtTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
};
const dayKey = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const monthKey = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const uid = () => Math.random().toString(36).slice(2, 11) + Date.now().toString(36).slice(-4);

// ---------- main ----------
export default function TradingJournal() {
  const [data, setData] = useState(DEFAULT_DATA);
  const [tab, setTab] = useState('dashboard');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const r = await window.storage.get(STORAGE_KEY);
        if (r) setData(JSON.parse(r.value));
      } catch (e) { /* no data yet */ }
      setLoading(false);
    })();
  }, []);

  const persist = async (next) => {
    setData(next);
    try { await window.storage.set(STORAGE_KEY, JSON.stringify(next)); }
    catch (e) { console.error(e); }
  };

  const addTrades = (newTrades) => {
    const withIds = newTrades.map(t => ({ ...t, id: t.id || uid() }));
    persist({ ...data, trades: [...data.trades, ...withIds] });
    showToast(`${newTrades.length} operaci${newTrades.length === 1 ? 'ón agregada' : 'ones agregadas'}`, 'success');
  };
  const updateTrade = (id, patch) => {
    persist({ ...data, trades: data.trades.map(t => t.id === id ? { ...t, ...patch } : t) });
  };
  const deleteTrade = (id) => {
    persist({ ...data, trades: data.trades.filter(t => t.id !== id) });
    showToast('Operación eliminada', 'info');
  };
  const updateSettings = (patch) => persist({ ...data, settings: { ...data.settings, ...patch } });
  const clearAll = () => {
    if (confirm('¿Borrar todas las operaciones? Esta acción no se puede deshacer.')) {
      persist(DEFAULT_DATA);
      showToast('Historial limpio', 'info');
    }
  };

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3200);
  };

  return (
    <div className="min-h-screen w-full" style={styles.app}>
      <style>{GLOBAL_CSS}</style>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <Header tab={tab} setTab={setTab} />

        <main className="mt-6">
          {loading ? (
            <div className="flex items-center justify-center py-24">
              <Loader2 className="animate-spin" size={24} style={{ color: 'var(--text-dim)' }} />
            </div>
          ) : (
            <>
              {tab === 'dashboard' && <Dashboard data={data} />}
              {tab === 'trades' && <TradesList data={data} onDelete={deleteTrade} onUpdate={updateTrade} brokerOffset={data.settings.brokerOffset} />}
              {tab === 'add' && <AddTab onAdd={addTrades} brokerOffset={data.settings.brokerOffset} />}
              {tab === 'calendar' && <CalendarView data={data} />}
              {tab === 'settings' && <Settings data={data} onUpdate={updateSettings} onClear={clearAll} />}
            </>
          )}
        </main>

        <footer className="mt-16 pb-6 text-center text-xs" style={{ color: 'var(--text-faint)' }}>
          <span className="font-display italic">Trading Journal</span>
          <span style={{ margin: '0 0.5em', color: 'var(--border)' }}>·</span>
          <span style={{ color: 'var(--accent)', opacity: 0.7 }}>by Maxi Paponi</span>
          <span style={{ margin: '0 0.5em', color: 'var(--border)' }}>·</span>
          datos guardados localmente
        </footer>
      </div>

      {toast && <Toast {...toast} />}
    </div>
  );
}

// ---------- Header ----------
function Header({ tab, setTab }) {
  const tabs = [
    { id: 'dashboard', label: 'Panel', icon: LayoutDashboard },
    { id: 'trades', label: 'Operaciones', icon: List },
    { id: 'add', label: 'Agregar', icon: Plus },
    { id: 'calendar', label: 'Calendario', icon: CalendarIcon },
    { id: 'settings', label: 'Ajustes', icon: Activity },
  ];
  return (
    <header>
      {/* Brand row */}
      <div className="flex items-center gap-4 mb-1">
        {/* Logo — frosted glass */}
        <div className="glass-logo w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0" style={{ position: 'relative' }}>
          <TrendingUp size={20} strokeWidth={2} style={{ color: 'var(--accent)', position: 'relative', zIndex: 1 }} />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2 flex-wrap">
            <h1 className="font-display leading-none" style={{ fontSize: 'clamp(1.5rem, 4vw, 2.25rem)', color: 'var(--text)', letterSpacing: '-0.02em' }}>
              Trading<span style={{ color: 'var(--accent)', marginLeft: '0.35ch' }}>Journal</span>
            </h1>
            {/* Author badge — frosted glass pill */}
            <span className="glass-badge text-xs font-medium px-2.5 py-1 rounded-full whitespace-nowrap" style={{ color: 'var(--accent)', letterSpacing: '0.01em' }}>
              by Maxi Paponi
            </span>
          </div>
          <p className="text-xs mt-1.5" style={{ color: 'var(--text-faint)', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
            Historial · Análisis · Rendimiento
          </p>
        </div>
      </div>

      {/* Nav tabs — frosted glass bar */}
      <nav className="mt-5 flex gap-1 overflow-x-auto pb-1 no-scrollbar glass-nav rounded-xl px-1.5 py-1.5">
        {tabs.map(t => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all"
              style={{
                background: active ? 'rgba(255,255,255,0.08)' : 'transparent',
                color: active ? 'var(--text)' : 'var(--text-dim)',
                border: `1px solid ${active ? 'rgba(255,255,255,0.12)' : 'transparent'}`,
                boxShadow: active ? '0 1px 8px rgba(0,0,0,0.35)' : 'none',
                backdropFilter: active ? 'blur(8px)' : 'none',
              }}
            >
              <Icon size={15} />
              {t.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}

// ---------- Metrics calc ----------
function computeMetrics(trades, settings) {
  const initialCapital = Number(settings.initialCapital) || 10000;
  const sorted = [...trades].sort((a, b) => new Date(a.closeDate) - new Date(b.closeDate));
  const totalPnl = sorted.reduce((s, t) => s + (Number(t.pnl) || 0), 0);
  const wins = sorted.filter(t => Number(t.pnl) > 0);
  const losses = sorted.filter(t => Number(t.pnl) < 0);
  const winRate = sorted.length ? (wins.length / sorted.length) * 100 : 0;
  const grossProfit = wins.reduce((s, t) => s + Number(t.pnl), 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + Number(t.pnl), 0));
  const profitFactor = grossLoss ? grossProfit / grossLoss : (grossProfit > 0 ? Infinity : 0);
  const avgWin = wins.length ? grossProfit / wins.length : 0;
  const avgLoss = losses.length ? -grossLoss / losses.length : 0;
  const expectancy = sorted.length ? totalPnl / sorted.length : 0;
  const growth = (totalPnl / initialCapital) * 100;

  // equity curve
  let eq = initialCapital;
  const equity = sorted.map(t => {
    eq += Number(t.pnl) || 0;
    return { date: t.closeDate, pnl: Number(t.pnl), equity: eq, pair: t.pair };
  });

  // drawdown
  let peak = initialCapital, maxDd = 0;
  equity.forEach(p => {
    if (p.equity > peak) peak = p.equity;
    const dd = ((peak - p.equity) / peak) * 100;
    if (dd > maxDd) maxDd = dd;
  });

  // by day
  const byDay = {};
  sorted.forEach(t => {
    const k = dayKey(t.closeDate);
    if (!byDay[k]) byDay[k] = { date: k, pnl: 0, count: 0, trades: [] };
    byDay[k].pnl += Number(t.pnl) || 0;
    byDay[k].count += 1;
    byDay[k].trades.push(t);
  });

  // by month
  const byMonth = {};
  sorted.forEach(t => {
    const k = monthKey(t.closeDate);
    if (!byMonth[k]) byMonth[k] = { month: k, pnl: 0, count: 0 };
    byMonth[k].pnl += Number(t.pnl) || 0;
    byMonth[k].count += 1;
  });
  const monthly = Object.values(byMonth).sort((a, b) => a.month.localeCompare(b.month));

  // by pair
  const byPair = {};
  sorted.forEach(t => {
    if (!byPair[t.pair]) byPair[t.pair] = { pair: t.pair, pnl: 0, count: 0, wins: 0 };
    byPair[t.pair].pnl += Number(t.pnl) || 0;
    byPair[t.pair].count += 1;
    if (Number(t.pnl) > 0) byPair[t.pair].wins += 1;
  });
  const pairs = Object.values(byPair).sort((a, b) => b.pnl - a.pnl);

  // today / this month
  const today = new Date();
  const todayKey = dayKey(today);
  const thisMonthKey = monthKey(today);
  const todayPnl = byDay[todayKey]?.pnl || 0;
  const monthPnl = byMonth[thisMonthKey]?.pnl || 0;

  // streak
  let streak = 0;
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = Number(sorted[i].pnl);
    if (i === sorted.length - 1) { streak = p > 0 ? 1 : p < 0 ? -1 : 0; continue; }
    if (streak > 0 && p > 0) streak++;
    else if (streak < 0 && p < 0) streak--;
    else break;
  }

  const best = sorted.reduce((b, t) => (!b || Number(t.pnl) > Number(b.pnl) ? t : b), null);
  const worst = sorted.reduce((w, t) => (!w || Number(t.pnl) < Number(w.pnl) ? t : w), null);

  return {
    totalPnl, winRate, wins: wins.length, losses: losses.length, total: sorted.length,
    grossProfit, grossLoss, profitFactor, avgWin, avgLoss, expectancy, growth,
    currentEquity: initialCapital + totalPnl, maxDd,
    equity, byDay, monthly, pairs, todayPnl, monthPnl, streak, best, worst, initialCapital
  };
}

// ---------- Dashboard ----------
function Dashboard({ data }) {
  const m = useMemo(() => computeMetrics(data.trades, data.settings), [data]);
  const cur = data.settings.currency;

  if (!data.trades.length) {
    return <EmptyState message="Aún no hay operaciones cargadas. Arrancá agregando la primera." />;
  }

  return (
    <div className="space-y-5">
      {/* Top KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi
          label="PnL Total"
          value={fmtMoney(m.totalPnl, cur)}
          sub={fmtPct(m.growth) + ' sobre capital'}
          tone={m.totalPnl >= 0 ? 'pos' : 'neg'}
          icon={Wallet}
          big
        />
        <Kpi
          label="PnL Hoy"
          value={fmtMoney(m.todayPnl, cur)}
          sub={new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'short' })}
          tone={m.todayPnl > 0 ? 'pos' : m.todayPnl < 0 ? 'neg' : 'neutral'}
          icon={m.todayPnl >= 0 ? ArrowUpRight : ArrowDownRight}
        />
        <Kpi
          label="PnL del mes"
          value={fmtMoney(m.monthPnl, cur)}
          sub={new Date().toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })}
          tone={m.monthPnl > 0 ? 'pos' : m.monthPnl < 0 ? 'neg' : 'neutral'}
          icon={CalendarIcon}
        />
        <Kpi
          label="Equity actual"
          value={fmtMoney(m.currentEquity, cur)}
          sub={`inicial ${fmtMoney(m.initialCapital, cur)}`}
          tone="neutral"
          icon={DollarSign}
        />
      </div>

      {/* Equity curve */}
      <Panel title="Curva de equity" subtitle="Evolución del capital">
        <div className="h-72">
          <ResponsiveContainer>
            <AreaChart data={m.equity.map((p, i) => ({ ...p, i }))} margin={{ top: 10, right: 8, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="eq" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--profit)" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="var(--profit)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.35} />
              <XAxis dataKey="i" hide />
              <YAxis
                stroke="var(--text-faint)"
                tick={{ fill: 'var(--text-faint)', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                tickFormatter={(v) => '$' + Math.round(v / 1000) + 'k'}
                width={55}
              />
              <Tooltip content={<EquityTip cur={cur} />} />
              <Area type="monotone" dataKey="equity" stroke="var(--profit)" strokeWidth={2} fill="url(#eq)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      {/* Secondary KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <MiniKpi label="Win rate" value={m.winRate.toFixed(1) + '%'} tone={m.winRate >= 50 ? 'pos' : 'neg'} />
        <MiniKpi label="Operaciones" value={m.total} />
        <MiniKpi label="Profit factor" value={isFinite(m.profitFactor) ? m.profitFactor.toFixed(2) : '∞'} tone={m.profitFactor >= 1.5 ? 'pos' : m.profitFactor >= 1 ? 'neutral' : 'neg'} />
        <MiniKpi label="Expectancy" value={fmtMoney(m.expectancy, cur)} tone={m.expectancy >= 0 ? 'pos' : 'neg'} />
        <MiniKpi label="Drawdown máx" value={m.maxDd.toFixed(2) + '%'} tone="neg" />
        <MiniKpi label="Racha" value={m.streak === 0 ? '—' : (m.streak > 0 ? `+${m.streak}` : `${m.streak}`)} tone={m.streak > 0 ? 'pos' : m.streak < 0 ? 'neg' : 'neutral'} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Monthly PnL */}
        <Panel title="PnL mensual" subtitle="Rendimiento por mes">
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={m.monthly} margin={{ top: 10, right: 8, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.35} />
                <XAxis dataKey="month" stroke="var(--text-faint)" tick={{ fill: 'var(--text-faint)', fontSize: 11, fontFamily: 'JetBrains Mono' }} />
                <YAxis stroke="var(--text-faint)" tick={{ fill: 'var(--text-faint)', fontSize: 11, fontFamily: 'JetBrains Mono' }} width={55} />
                <Tooltip content={<MonthlyTip cur={cur} />} />
                <Bar dataKey="pnl" radius={[4, 4, 0, 0]}>
                  {m.monthly.map((d, i) => (
                    <Cell key={i} fill={d.pnl >= 0 ? 'var(--profit)' : 'var(--loss)'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        {/* Pair breakdown */}
        <Panel title="Rendimiento por par" subtitle="Desglose por instrumento">
          <div className="space-y-2.5 pt-1">
            {m.pairs.slice(0, 8).map(p => {
              const maxAbs = Math.max(...m.pairs.map(x => Math.abs(x.pnl))) || 1;
              const pct = (Math.abs(p.pnl) / maxAbs) * 100;
              const wr = p.count ? ((p.wins / p.count) * 100) : 0;
              return (
                <div key={p.pair}>
                  <div className="flex items-center justify-between text-sm mb-1">
                    <span className="font-mono font-medium" style={{ color: 'var(--text)' }}>{p.pair}</span>
                    <span className="text-xs" style={{ color: 'var(--text-dim)' }}>
                      {p.count} ops · {wr.toFixed(0)}% wr
                    </span>
                    <span className="font-mono text-sm" style={{ color: p.pnl >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                      {fmtMoney(p.pnl, cur)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--surface-2)' }}>
                    <div className="h-full rounded-full transition-all" style={{
                      width: pct + '%',
                      background: p.pnl >= 0 ? 'var(--profit)' : 'var(--loss)',
                      opacity: 0.85
                    }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>

      {/* Best / Worst */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {m.best && <BestWorstCard trade={m.best} type="best" cur={cur} />}
        {m.worst && <BestWorstCard trade={m.worst} type="worst" cur={cur} />}
      </div>

      <TimeAnalysis trades={data.trades} cur={cur} />
    </div>
  );
}

function BestWorstCard({ trade, type, cur }) {
  const pos = type === 'best';
  return (
    <Panel>
      <div className="flex items-center gap-2 mb-2">
        {pos ? <Award size={15} style={{ color: 'var(--profit)' }} /> : <AlertCircle size={15} style={{ color: 'var(--loss)' }} />}
        <span className="text-xs uppercase tracking-wider" style={{ color: 'var(--text-dim)', letterSpacing: '0.1em' }}>
          {pos ? 'Mejor operación' : 'Peor operación'}
        </span>
      </div>
      <div className="flex items-baseline justify-between">
        <span className="font-mono text-lg" style={{ color: 'var(--text)' }}>{trade.pair}</span>
        <span className="font-display text-2xl" style={{ color: pos ? 'var(--profit)' : 'var(--loss)' }}>
          {fmtMoney(trade.pnl, cur)}
        </span>
      </div>
      <div className="text-xs mt-2 font-mono" style={{ color: 'var(--text-faint)' }}>
        {fmtDate(trade.closeDate)} · {trade.lots} lotes · {trade.type?.toUpperCase()}
      </div>
    </Panel>
  );
}

function EquityTip({ active, payload, cur }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="glass rounded-lg px-3 py-2 text-xs font-mono">
      <div style={{ color: 'var(--text)' }}>{fmtMoney(p.equity, cur)}</div>
      <div style={{ color: p.pnl >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
        {(p.pnl >= 0 ? '+' : '') + fmtMoney(p.pnl, cur)}
      </div>
      <div style={{ color: 'var(--text-dim)' }}>{fmtDate(p.date)} · {p.pair}</div>
    </div>
  );
}
function MonthlyTip({ active, payload, cur }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="glass rounded-lg px-3 py-2 text-xs font-mono">
      <div style={{ color: 'var(--text)' }}>{p.month}</div>
      <div style={{ color: p.pnl >= 0 ? 'var(--profit)' : 'var(--loss)' }}>{fmtMoney(p.pnl, cur)}</div>
      <div style={{ color: 'var(--text-dim)' }}>{p.count} ops</div>
    </div>
  );
}

// ---------- Panel / KPIs ----------
function Panel({ title, subtitle, children, action }) {
  return (
    <section className="glass-panel rounded-xl p-4 sm:p-5">
      {(title || action) && (
        <div className="flex items-start justify-between mb-3">
          <div>
            {title && <h2 className="font-display text-lg leading-tight" style={{ color: 'var(--text)' }}>{title}</h2>}
            {subtitle && <p className="text-xs mt-0.5" style={{ color: 'var(--text-dim)' }}>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

function Kpi({ label, value, sub, tone = 'neutral', icon: Icon, big }) {
  const color = tone === 'pos' ? 'var(--profit)' : tone === 'neg' ? 'var(--loss)' : 'var(--text)';
  return (
    <div className="glass-kpi rounded-xl p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs uppercase tracking-wider" style={{ color: 'var(--text-dim)', letterSpacing: '0.1em' }}>{label}</span>
        {Icon && <Icon size={14} style={{ color: 'var(--text-faint)' }} />}
      </div>
      <div className={`font-mono ${big ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'} font-semibold leading-none`} style={{ color }}>
        {value}
      </div>
      {sub && <div className="text-xs mt-2" style={{ color: 'var(--text-faint)' }}>{sub}</div>}
    </div>
  );
}

function MiniKpi({ label, value, tone = 'neutral' }) {
  const color = tone === 'pos' ? 'var(--profit)' : tone === 'neg' ? 'var(--loss)' : 'var(--text)';
  return (
    <div className="glass-kpi rounded-lg p-3">
      <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-dim)', letterSpacing: '0.1em' }}>{label}</div>
      <div className="font-mono text-base font-semibold mt-1" style={{ color }}>{value}</div>
    </div>
  );
}

// ---------- Trades list ----------
function TradesList({ data, onDelete, onUpdate, brokerOffset = 0 }) {
  const [filter, setFilter] = useState('');
  const [pairFilter, setPairFilter] = useState('');
  const [editingId, setEditingId] = useState(null);

  const pairs = useMemo(() => [...new Set(data.trades.map(t => t.pair))].sort(), [data.trades]);
  const rows = useMemo(() => {
    let r = [...data.trades].sort((a, b) => new Date(b.closeDate) - new Date(a.closeDate));
    if (pairFilter) r = r.filter(t => t.pair === pairFilter);
    if (filter) {
      const q = filter.toLowerCase();
      r = r.filter(t => t.pair.toLowerCase().includes(q) || (t.notes || '').toLowerCase().includes(q));
    }
    return r;
  }, [data.trades, filter, pairFilter]);

  if (!data.trades.length) return <EmptyState message="Todavía no cargaste ninguna operación." />;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={filter}
          onChange={e => setFilter(e.target.value)}
          placeholder="Buscar por par o notas..."
          className="flex-1 px-3 py-2 rounded-md text-sm outline-none"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' }}
        />
        <select
          value={pairFilter}
          onChange={e => setPairFilter(e.target.value)}
          className="px-3 py-2 rounded-md text-sm outline-none"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' }}
        >
          <option value="">Todos los pares</option>
          {pairs.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
      </div>

      <div className="glass-panel rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left" style={{ background: 'var(--surface-2)' }}>
                <Th>Apertura</Th>
                <Th>Cierre</Th>
                <Th>Par</Th>
                <Th>Tipo</Th>
                <Th className="text-right">Lotes</Th>
                <Th className="text-right">PnL</Th>
                <Th></Th>
              </tr>
            </thead>
            <tbody>
              {rows.map(t => editingId === t.id ? (
                <EditRow key={t.id} trade={t} brokerOffset={brokerOffset} onSave={(patch) => { onUpdate(t.id, patch); setEditingId(null); }} onCancel={() => setEditingId(null)} />
              ) : (
                <tr key={t.id} className="hover:bg-opacity-50 transition-colors" style={{ borderTop: '1px solid var(--border)' }}>
                  <Td>
                    <div className="font-mono text-xs">{fmtDate(t.openDate)}</div>
                    <div className="font-mono text-xs" style={{ color: 'var(--text-faint)' }}>{fmtTime(t.openDate)}</div>
                  </Td>
                  <Td>
                    <div className="font-mono text-xs">{fmtDate(t.closeDate)}</div>
                    <div className="font-mono text-xs" style={{ color: 'var(--text-faint)' }}>{fmtTime(t.closeDate)}</div>
                  </Td>
                  <Td><span className="font-mono font-medium">{t.pair}</span></Td>
                  <Td>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider" style={{
                      background: t.type === 'buy' ? 'rgba(74,222,128,0.12)' : 'rgba(248,113,113,0.12)',
                      color: t.type === 'buy' ? 'var(--profit)' : 'var(--loss)'
                    }}>
                      {t.type === 'buy' ? 'Compra' : 'Venta'}
                    </span>
                  </Td>
                  <Td className="text-right font-mono">{Number(t.lots).toFixed(2)}</Td>
                  <Td className="text-right">
                    <span className="font-mono font-semibold" style={{ color: Number(t.pnl) >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                      {fmtMoney(t.pnl)}
                    </span>
                  </Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-1">
                      <button onClick={() => setEditingId(t.id)} className="p-1.5 rounded hover:opacity-80 transition-opacity" style={{ color: 'var(--text-faint)' }} title="Editar">
                        <Pencil size={13} />
                      </button>
                      <button onClick={() => onDelete(t.id)} className="p-1.5 rounded hover:opacity-80 transition-opacity" style={{ color: 'var(--loss)' }} title="Eliminar">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 text-xs" style={{ color: 'var(--text-dim)', borderTop: '1px solid var(--border)', background: 'rgba(255,255,255,0.02)' }}>
          {rows.length} de {data.trades.length} operaciones
        </div>
      </div>
    </div>
  );
}

function Th({ children, className = '' }) {
  return <th className={`px-3 py-2.5 text-xs font-medium uppercase tracking-wider ${className}`} style={{ color: 'var(--text-dim)', letterSpacing: '0.08em' }}>{children}</th>;
}
function Td({ children, className = '' }) {
  return <td className={`px-3 py-2.5 ${className}`} style={{ color: 'var(--text)' }}>{children}</td>;
}

function EditRow({ trade, onSave, onCancel, brokerOffset = 0 }) {
  const [f, setF] = useState({
    openDate: utcToBrokerLocalInput(trade.openDate, brokerOffset),
    closeDate: utcToBrokerLocalInput(trade.closeDate, brokerOffset),
    pair: trade.pair,
    type: trade.type || 'buy',
    lots: trade.lots,
    pnl: trade.pnl
  });
  const save = () => {
    onSave({
      openDate: brokerLocalToUTC(f.openDate, brokerOffset),
      closeDate: brokerLocalToUTC(f.closeDate, brokerOffset),
      pair: f.pair.toUpperCase(),
      type: f.type,
      lots: Number(f.lots),
      pnl: Number(f.pnl)
    });
  };
  return (
    <tr style={{ borderTop: '1px solid var(--border)', background: 'rgba(255,255,255,0.03)' }}>
      <Td><input type="datetime-local" value={f.openDate} onChange={e => setF({ ...f, openDate: e.target.value })} className="w-full px-1 py-0.5 text-xs font-mono rounded" style={inlineInput} /></Td>
      <Td><input type="datetime-local" value={f.closeDate} onChange={e => setF({ ...f, closeDate: e.target.value })} className="w-full px-1 py-0.5 text-xs font-mono rounded" style={inlineInput} /></Td>
      <Td><input type="text" value={f.pair} onChange={e => setF({ ...f, pair: e.target.value })} className="w-20 px-1 py-0.5 text-xs font-mono rounded" style={inlineInput} /></Td>
      <Td>
        <select value={f.type} onChange={e => setF({ ...f, type: e.target.value })} className="px-1 py-0.5 text-xs rounded" style={inlineInput}>
          <option value="buy">Compra</option>
          <option value="sell">Venta</option>
        </select>
      </Td>
      <Td><input type="number" step="0.01" value={f.lots} onChange={e => setF({ ...f, lots: e.target.value })} className="w-16 px-1 py-0.5 text-xs font-mono rounded text-right" style={inlineInput} /></Td>
      <Td><input type="number" step="0.01" value={f.pnl} onChange={e => setF({ ...f, pnl: e.target.value })} className="w-20 px-1 py-0.5 text-xs font-mono rounded text-right" style={inlineInput} /></Td>
      <Td className="text-right">
        <div className="flex justify-end gap-1">
          <button onClick={save} className="p-1.5 rounded" style={{ color: 'var(--profit)' }}><Save size={13} /></button>
          <button onClick={onCancel} className="p-1.5 rounded" style={{ color: 'var(--text-faint)' }}><X size={13} /></button>
        </div>
      </Td>
    </tr>
  );
}
const inlineInput = { background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text)', outline: 'none' };

// ---------- Add tab ----------
function AddTab({ onAdd, brokerOffset }) {
  const [mode, setMode] = useState('manual');
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <ModeBtn active={mode === 'manual'} onClick={() => setMode('manual')} icon={Pencil} label="Carga manual" />
        <ModeBtn active={mode === 'image'} onClick={() => setMode('image')} icon={ImageIcon} label="Desde imagen de MT5" />
        <ModeBtn active={mode === 'excel'} onClick={() => setMode('excel')} icon={FileSpreadsheet} label="Desde Excel / CSV" />
      </div>
      {mode === 'manual' && <ManualForm onAdd={onAdd} brokerOffset={brokerOffset} />}
      {mode === 'image' && <ImageExtractor onAdd={onAdd} brokerOffset={brokerOffset} />}
      {mode === 'excel' && <ExcelImporter onAdd={onAdd} brokerOffset={brokerOffset} />}
    </div>
  );
}

function ModeBtn({ active, onClick, icon: Icon, label }) {
  return (
    <button onClick={onClick} className="flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-medium transition-all" style={{
      background: active ? 'var(--surface-2)' : 'var(--surface)',
      color: active ? 'var(--text)' : 'var(--text-dim)',
      border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`
    }}>
      <Icon size={15} />
      {label}
    </button>
  );
}

function ManualForm({ onAdd, brokerOffset = 0 }) {
  // Default date: "now" in broker time
  const defaultDate = useMemo(() => {
    const ms = Date.now() + brokerOffset * 3600 * 1000;
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth()+1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
  }, [brokerOffset]);

  const [f, setF] = useState({
    openDate: defaultDate, closeDate: defaultDate, pair: 'EURUSD', type: 'buy', lots: '0.10', pnl: '', notes: ''
  });
  useEffect(() => {
    setF(prev => ({ ...prev, openDate: defaultDate, closeDate: defaultDate }));
  }, [defaultDate]);

  const submit = (e) => {
    e.preventDefault();
    if (!f.pair || f.pnl === '' || !f.lots) return;
    onAdd([{
      openDate: brokerLocalToUTC(f.openDate, brokerOffset),
      closeDate: brokerLocalToUTC(f.closeDate, brokerOffset),
      pair: f.pair.toUpperCase().trim(),
      type: f.type,
      lots: Number(f.lots),
      pnl: Number(f.pnl),
      notes: f.notes
    }]);
    setF({ ...f, pnl: '', notes: '' });
  };

  const gmt = offsetLabel(brokerOffset);

  return (
    <Panel title="Nueva operación" subtitle={`Ingresá los horarios tal como aparecen en MT5 (hora del broker: ${gmt}). Se guardan en UTC y se muestran en tu hora local.`}>
      <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
        <Field label={`Apertura · hora broker ${gmt}`}>
          <input type="datetime-local" required value={f.openDate} onChange={e => setF({ ...f, openDate: e.target.value })} style={inputStyle} className="w-full px-3 py-2 rounded-md font-mono text-sm" />
        </Field>
        <Field label={`Cierre · hora broker ${gmt}`}>
          <input type="datetime-local" required value={f.closeDate} onChange={e => setF({ ...f, closeDate: e.target.value })} style={inputStyle} className="w-full px-3 py-2 rounded-md font-mono text-sm" />
        </Field>
        <Field label="Par">
          <input type="text" required value={f.pair} onChange={e => setF({ ...f, pair: e.target.value })} placeholder="EURUSD" style={inputStyle} className="w-full px-3 py-2 rounded-md font-mono text-sm uppercase" />
        </Field>
        <Field label="Tipo">
          <select value={f.type} onChange={e => setF({ ...f, type: e.target.value })} style={inputStyle} className="w-full px-3 py-2 rounded-md text-sm">
            <option value="buy">Compra (Buy)</option>
            <option value="sell">Venta (Sell)</option>
          </select>
        </Field>
        <Field label="Lotaje">
          <input type="number" step="0.01" min="0" required value={f.lots} onChange={e => setF({ ...f, lots: e.target.value })} style={inputStyle} className="w-full px-3 py-2 rounded-md font-mono text-sm" />
        </Field>
        <Field label="PnL">
          <input type="number" step="0.01" required value={f.pnl} onChange={e => setF({ ...f, pnl: e.target.value })} placeholder="ej: 45.20 o -12.50" style={inputStyle} className="w-full px-3 py-2 rounded-md font-mono text-sm" />
        </Field>
        <div className="md:col-span-2">
          <Field label="Notas (opcional)">
            <textarea value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} rows={2} placeholder="Setup, timeframe, observaciones..." style={inputStyle} className="w-full px-3 py-2 rounded-md text-sm resize-none" />
          </Field>
        </div>
        <div className="md:col-span-2 flex justify-end">
          <button type="submit" className="flex items-center gap-2 px-5 py-2.5 rounded-md text-sm font-semibold" style={{ background: 'var(--accent)', color: '#0a0a0c' }}>
            <Plus size={15} strokeWidth={2.5} />
            Guardar operación
          </button>
        </div>
      </form>
    </Panel>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-xs uppercase tracking-wider block mb-1.5" style={{ color: 'var(--text-dim)', letterSpacing: '0.1em' }}>{label}</span>
      {children}
    </label>
  );
}
const inputStyle = { background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text)', outline: 'none' };

// ---------- Image extractor ----------
function ImageExtractor({ onAdd, brokerOffset = 0 }) {
  const [imageData, setImageData] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [mediaType, setMediaType] = useState(null);
  const [extracting, setExtracting] = useState(false);
  // Each item: { _openLocal, _closeLocal, pair, type, lots, pnl }
  // _openLocal/_closeLocal are broker-local strings for datetime-local inputs
  const [extracted, setExtracted] = useState(null);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);

  // Convert a normalized trade (UTC ISO dates) to an editable row with broker-local date strings
  const toEditableRow = (t) => ({
    _openLocal: utcToBrokerLocalInput(t.openDate, brokerOffset),
    _closeLocal: utcToBrokerLocalInput(t.closeDate, brokerOffset),
    pair: t.pair || '',
    type: t.type === 'sell' ? 'sell' : 'buy',
    lots: String(t.lots ?? ''),
    pnl: String(t.pnl ?? '')
  });

  // Convert an editable row back to a storable trade (UTC ISO dates)
  const fromEditableRow = (r) => ({
    openDate: brokerLocalToUTC(r._openLocal, brokerOffset),
    closeDate: brokerLocalToUTC(r._closeLocal, brokerOffset),
    pair: r.pair.toUpperCase().trim(),
    type: r.type,
    lots: Number(r.lots) || 0,
    pnl: Number(r.pnl) || 0
  });

  const updateExtracted = (i, field, val) =>
    setExtracted(rows => rows.map((r, idx) => idx === i ? { ...r, [field]: val } : r));

  const removeExtracted = (i) =>
    setExtracted(rows => rows.filter((_, idx) => idx !== i));

  const addExtractedRow = () => {
    const now = Date.now() + brokerOffset * 3600 * 1000;
    const d = new Date(now);
    const local = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth()+1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
    setExtracted(rows => [...rows, { _openLocal: local, _closeLocal: local, pair: 'EURUSD', type: 'buy', lots: '0.10', pnl: '0' }]);
  };

  const handleFile = (file) => {
    if (!file) return;
    setError(null); setExtracted(null);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const res = ev.target.result;
      setImageData(res.split(',')[1]);
      setImagePreview(res);
      setMediaType(file.type);
    };
    reader.readAsDataURL(file);
  };

  const extract = async () => {
    if (!imageData) return;
    setExtracting(true); setError(null);
    try {
      const prompt = `Sos un extractor de datos de capturas de MetaTrader 5. En esta imagen hay un historial de operaciones cerradas.

Extrae TODAS las operaciones cerradas visibles y devolvé SOLO un array JSON (sin preámbulo, sin markdown, sin texto extra). Cada elemento debe tener esta forma exacta:

{
  "openDate": "YYYY-MM-DDTHH:MM:00",
  "closeDate": "YYYY-MM-DDTHH:MM:00",
  "pair": "EURUSD",
  "type": "buy" o "sell",
  "lots": 0.10,
  "pnl": 25.30
}

Reglas:
- Las fechas y horas deben ser EXACTAMENTE como aparecen en la imagen (es hora del servidor del broker, no la conviertas a otra zona horaria).
- Si el año no está visible, asumí el año actual ${new Date().getFullYear()}.
- El par debe ir en mayúsculas sin barras (EURUSD, no EUR/USD).
- PnL es el profit o utilidad neta en dólares (incluyendo swap y comisión si están consolidados, o solo profit si se muestra separado).
- Si no podés leer con certeza algún valor, omití esa operación completa.
- Devolvé SOLO el array JSON, nada más.`;

      const resp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'claude-sonnet-4-20250514',
          max_tokens: 2000,
          messages: [{
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: mediaType, data: imageData } },
              { type: 'text', text: prompt }
            ]
          }]
        })
      });
      const data = await resp.json();
      if (data.error) throw new Error(data.error.message || 'Error en la API');
      const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
      const parsed = JSON.parse(text.replace(/```json|```/g, '').trim());
      if (!Array.isArray(parsed)) throw new Error('Respuesta inesperada');

      // Normalise to editable row format
      const editableRows = parsed
        .map(t => {
          const cleanOpen = String(t.openDate || '').replace(/Z$|[+-]\d\d:?\d\d$/, '').slice(0, 16);
          const cleanClose = String(t.closeDate || '').replace(/Z$|[+-]\d\d:?\d\d$/, '').slice(0, 16);
          return toEditableRow({
            openDate: brokerLocalToUTC(cleanOpen, brokerOffset),
            closeDate: brokerLocalToUTC(cleanClose, brokerOffset),
            pair: (t.pair || '').toUpperCase(),
            type: t.type === 'sell' ? 'sell' : 'buy',
            lots: Number(t.lots) || 0,
            pnl: Number(t.pnl) || 0
          });
        })
        .filter(r => r.pair && r._openLocal && r._closeLocal);

      if (!editableRows.length) throw new Error('No encontré operaciones válidas en la imagen.');
      setExtracted(editableRows);
    } catch (e) {
      setError(e.message || 'No pude extraer las operaciones');
    } finally {
      setExtracting(false);
    }
  };

  const confirm = () => {
    if (!extracted?.length) return;
    onAdd(extracted.map(fromEditableRow).filter(t => t.pair));
    reset();
  };

  const reset = () => {
    setImageData(null); setImagePreview(null); setExtracted(null); setError(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <Panel title="Extraer desde imagen de MT5" subtitle={`Subí una captura del historial. La IA lee los horarios como hora del broker (${offsetLabel(brokerOffset)}) y los convierte automáticamente.`}>
      {!imagePreview ? (
        <div
          className="border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors"
          style={{ border: '2px dashed var(--border)', background: 'var(--bg)' }}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); handleFile(e.dataTransfer.files[0]); }}
        >
          <Upload size={28} className="mx-auto mb-2" style={{ color: 'var(--text-faint)' }} />
          <div className="text-sm" style={{ color: 'var(--text)' }}>Tocá o arrastrá una imagen</div>
          <div className="text-xs mt-1" style={{ color: 'var(--text-dim)' }}>JPG, PNG o WEBP desde tu celular o PC</div>
          <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={e => handleFile(e.target.files?.[0])} />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="relative rounded-lg overflow-hidden" style={{ border: '1px solid var(--border)' }}>
            <img src={imagePreview} alt="preview" className="w-full max-h-80 object-contain" style={{ background: 'var(--bg)' }} />
            <button onClick={reset} className="absolute top-2 right-2 p-1.5 rounded-md" style={{ background: 'rgba(0,0,0,0.7)', color: 'var(--text)' }}>
              <X size={14} />
            </button>
          </div>

          {!extracted && (
            <button onClick={extract} disabled={extracting} className="w-full flex items-center justify-center gap-2 py-3 rounded-md text-sm font-semibold" style={{ background: 'var(--accent)', color: '#0a0a0c', opacity: extracting ? 0.6 : 1 }}>
              {extracting ? <><Loader2 size={16} className="animate-spin" /> Analizando imagen...</> : <><Sparkles size={16} /> Extraer operaciones con IA</>}
            </button>
          )}

          {error && (
            <div className="rounded-md p-3 text-sm flex items-start gap-2" style={{ background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.3)', color: 'var(--loss)' }}>
              <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
              <div>{error}</div>
            </div>
          )}

          {extracted && (
            <div className="space-y-3">
              <div className="rounded-md p-3 text-sm flex items-center gap-2" style={{ background: 'rgba(74,222,128,0.1)', border: '1px solid rgba(74,222,128,0.3)', color: 'var(--profit)' }}>
                <CheckCircle2 size={16} />
                Detecté {extracted.length} operaci{extracted.length === 1 ? 'ón' : 'ones'}. Revisá, editá si es necesario, y confirmá.
              </div>

              {/* Editable table */}
              <div className="rounded-lg overflow-hidden" style={{ border: '1px solid var(--border)' }}>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs" style={{ minWidth: 680 }}>
                    <thead>
                      <tr style={{ background: 'var(--surface-2)' }}>
                        <Th>Apertura (broker)</Th>
                        <Th>Cierre (broker)</Th>
                        <Th>Par</Th>
                        <Th>Tipo</Th>
                        <Th className="text-right">Lotes</Th>
                        <Th className="text-right">PnL</Th>
                        <Th></Th>
                      </tr>
                    </thead>
                    <tbody>
                      {extracted.map((row, i) => (
                        <tr key={i} style={{ borderTop: '1px solid var(--border)' }}>
                          <Td>
                            <input
                              type="datetime-local"
                              value={row._openLocal}
                              onChange={e => updateExtracted(i, '_openLocal', e.target.value)}
                              className="px-1 py-0.5 text-xs font-mono rounded w-full"
                              style={inlineInput}
                            />
                          </Td>
                          <Td>
                            <input
                              type="datetime-local"
                              value={row._closeLocal}
                              onChange={e => updateExtracted(i, '_closeLocal', e.target.value)}
                              className="px-1 py-0.5 text-xs font-mono rounded w-full"
                              style={inlineInput}
                            />
                          </Td>
                          <Td>
                            <input
                              type="text"
                              value={row.pair}
                              onChange={e => updateExtracted(i, 'pair', e.target.value.toUpperCase())}
                              className="px-1 py-0.5 text-xs font-mono rounded uppercase"
                              style={{ ...inlineInput, width: 80 }}
                            />
                          </Td>
                          <Td>
                            <select
                              value={row.type}
                              onChange={e => updateExtracted(i, 'type', e.target.value)}
                              className="px-1 py-0.5 text-xs rounded"
                              style={{ ...inlineInput, width: 72 }}
                            >
                              <option value="buy">Buy</option>
                              <option value="sell">Sell</option>
                            </select>
                          </Td>
                          <Td className="text-right">
                            <input
                              type="number"
                              step="0.01"
                              value={row.lots}
                              onChange={e => updateExtracted(i, 'lots', e.target.value)}
                              className="px-1 py-0.5 text-xs font-mono rounded text-right"
                              style={{ ...inlineInput, width: 64 }}
                            />
                          </Td>
                          <Td className="text-right">
                            <input
                              type="number"
                              step="0.01"
                              value={row.pnl}
                              onChange={e => updateExtracted(i, 'pnl', e.target.value)}
                              className="px-1 py-0.5 text-xs font-mono rounded text-right"
                              style={{
                                ...inlineInput,
                                width: 80,
                                color: Number(row.pnl) >= 0 ? 'var(--profit)' : 'var(--loss)'
                              }}
                            />
                          </Td>
                          <Td className="text-right">
                            <button
                              onClick={() => removeExtracted(i)}
                              className="p-1.5 rounded hover:opacity-80"
                              style={{ color: 'var(--loss)' }}
                              title="Eliminar fila"
                            >
                              <Trash2 size={13} />
                            </button>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Footer: add row + total */}
                <div
                  className="px-3 py-2 flex items-center justify-between gap-3"
                  style={{ borderTop: '1px solid var(--border)', background: 'var(--surface-2)' }}
                >
                  <button
                    onClick={addExtractedRow}
                    className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md"
                    style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-dim)' }}
                  >
                    <Plus size={12} strokeWidth={2.5} />
                    Agregar fila
                  </button>
                  <div className="flex items-center gap-2 text-xs font-mono">
                    <span style={{ color: 'var(--text-dim)' }}>{extracted.length} ops · total:</span>
                    <span className="font-semibold" style={{
                      color: extracted.reduce((s, r) => s + (Number(r.pnl) || 0), 0) >= 0 ? 'var(--profit)' : 'var(--loss)'
                    }}>
                      {fmtMoney(extracted.reduce((s, r) => s + (Number(r.pnl) || 0), 0))}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={reset}
                  className="px-4 py-2.5 rounded-md text-sm"
                  style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)' }}
                >
                  Cancelar
                </button>
                <button
                  onClick={confirm}
                  disabled={!extracted.length}
                  className="flex-1 py-2.5 rounded-md text-sm font-semibold"
                  style={{ background: 'var(--profit)', color: '#0a0a0c', opacity: extracted.length ? 1 : 0.5 }}
                >
                  Confirmar y agregar {extracted.length} operaci{extracted.length === 1 ? 'ón' : 'ones'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

// ---------- Excel helpers ----------
// Column order used for both export and import. Keeping it stable ensures
// that an exported file can be re-imported without mapping issues.
const EXCEL_COLUMNS = [
  { key: 'openDate',  header: 'Apertura (broker)' },
  { key: 'closeDate', header: 'Cierre (broker)'   },
  { key: 'pair',      header: 'Par'               },
  { key: 'type',      header: 'Tipo'              },
  { key: 'lots',      header: 'Lotes'             },
  { key: 'pnl',       header: 'PnL'               },
  { key: 'notes',     header: 'Notas'             },
];

// Export every trade to an .xlsx file. Dates are written in broker local time
// (matching what the user sees in MT5) to keep the round-trip lossless.
const exportToExcel = (trades, brokerOffset = 0, filename = null) => {
  const rows = trades.map(t => ({
    'Apertura (broker)': utcToBrokerLocalInput(t.openDate,  brokerOffset).replace('T', ' '),
    'Cierre (broker)':   utcToBrokerLocalInput(t.closeDate, brokerOffset).replace('T', ' '),
    'Par':   t.pair || '',
    'Tipo':  t.type === 'sell' ? 'sell' : 'buy',
    'Lotes': Number(t.lots) || 0,
    'PnL':   Number(t.pnl)  || 0,
    'Notas': t.notes || '',
  }));

  const ws = XLSX.utils.json_to_sheet(rows, { header: EXCEL_COLUMNS.map(c => c.header) });

  // Nice column widths
  ws['!cols'] = [
    { wch: 20 }, { wch: 20 }, { wch: 10 }, { wch: 8 },
    { wch: 8 },  { wch: 12 }, { wch: 40 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Operaciones');

  const name = filename || `trading-journal-${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, name);
};

// Parse one raw row (already in the shape {header: value}) into a trade object
// in the editable format used by ExcelImporter.
const parseExcelRow = (row, brokerOffset = 0) => {
  // Header aliases so the import is tolerant to minor spelling variants
  const get = (aliases) => {
    for (const a of aliases) {
      for (const k of Object.keys(row)) {
        if (k.toLowerCase().trim() === a.toLowerCase().trim()) return row[k];
      }
    }
    return undefined;
  };

  const rawOpen  = get(['Apertura (broker)', 'Apertura', 'Open', 'Open Time', 'Fecha apertura']);
  const rawClose = get(['Cierre (broker)',   'Cierre',   'Close', 'Close Time', 'Fecha cierre']);
  const rawPair  = get(['Par', 'Symbol', 'Pair', 'Instrumento']);
  const rawType  = get(['Tipo', 'Type', 'Direction']);
  const rawLots  = get(['Lotes', 'Lots', 'Volumen', 'Volume', 'Size']);
  const rawPnl   = get(['PnL', 'Profit', 'P/L', 'Net', 'Resultado']);
  const rawNotes = get(['Notas', 'Notes', 'Comentario', 'Comment']);

  // Normalize date: accept "YYYY-MM-DD HH:MM", "YYYY-MM-DDTHH:MM", Excel date serial, or JS Date
  const normalizeDate = (v) => {
    if (v == null || v === '') return '';
    // Excel serial number?
    if (typeof v === 'number') {
      // xlsx can convert via SSF, but a manual conversion keeps it simple
      const excelEpoch = new Date(Date.UTC(1899, 11, 30));
      const ms = excelEpoch.getTime() + v * 86400 * 1000;
      const d = new Date(ms);
      return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth()+1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
    }
    if (v instanceof Date) {
      return `${v.getFullYear()}-${pad2(v.getMonth()+1)}-${pad2(v.getDate())}T${pad2(v.getHours())}:${pad2(v.getMinutes())}`;
    }
    const s = String(v).trim().replace(' ', 'T').slice(0, 16);
    return s;
  };

  const typeNorm = String(rawType || '').toLowerCase().trim();
  const type = (typeNorm.startsWith('s') || typeNorm === 'sell' || typeNorm === 'venta') ? 'sell' : 'buy';

  return {
    _openLocal:  normalizeDate(rawOpen),
    _closeLocal: normalizeDate(rawClose),
    pair:  String(rawPair || '').toUpperCase().trim(),
    type,
    lots:  String(Number(rawLots) || 0),
    pnl:   String(Number(rawPnl)  || 0),
    notes: String(rawNotes || ''),
  };
};

// ---------- Excel importer component ----------
function ExcelImporter({ onAdd, brokerOffset = 0 }) {
  const [rows, setRows] = useState(null);
  const [fileName, setFileName] = useState(null);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);

  const handleFile = async (file) => {
    if (!file) return;
    setError(null); setRows(null);
    setFileName(file.name);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', cellDates: true });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      if (!sheet) throw new Error('El archivo no contiene hojas.');
      const raw = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      if (!raw.length) throw new Error('No se encontraron filas con datos.');

      const parsed = raw
        .map(r => parseExcelRow(r, brokerOffset))
        .filter(r => r.pair && r._openLocal && r._closeLocal);

      if (!parsed.length) throw new Error('No pude mapear ninguna fila. Revisá que el archivo tenga las columnas esperadas.');
      setRows(parsed);
    } catch (e) {
      setError(e.message || 'No se pudo leer el archivo.');
    }
  };

  const update = (i, field, val) =>
    setRows(rs => rs.map((r, idx) => idx === i ? { ...r, [field]: val } : r));

  const remove = (i) => setRows(rs => rs.filter((_, idx) => idx !== i));

  const addRow = () => {
    const now = Date.now() + brokerOffset * 3600 * 1000;
    const d = new Date(now);
    const local = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth()+1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
    setRows(rs => [...rs, { _openLocal: local, _closeLocal: local, pair: 'EURUSD', type: 'buy', lots: '0.10', pnl: '0', notes: '' }]);
  };

  const confirm = () => {
    if (!rows?.length) return;
    const trades = rows.map(r => ({
      openDate:  brokerLocalToUTC(r._openLocal,  brokerOffset),
      closeDate: brokerLocalToUTC(r._closeLocal, brokerOffset),
      pair:  r.pair.toUpperCase().trim(),
      type:  r.type === 'sell' ? 'sell' : 'buy',
      lots:  Number(r.lots) || 0,
      pnl:   Number(r.pnl)  || 0,
      notes: r.notes || '',
    })).filter(t => t.pair);
    onAdd(trades);
    reset();
  };

  const reset = () => {
    setRows(null); setFileName(null); setError(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const downloadTemplate = () => {
    const template = [
      { openDate: new Date().toISOString(), closeDate: new Date().toISOString(), pair: 'EURUSD', type: 'buy', lots: 0.10, pnl: 0, notes: '' },
    ];
    exportToExcel(template, brokerOffset, 'trading-journal-plantilla.xlsx');
  };

  return (
    <Panel
      title="Importar desde Excel / CSV"
      subtitle={`Subí un .xlsx o .csv con tus operaciones. Los horarios se interpretan como hora del broker (${offsetLabel(brokerOffset)}).`}
    >
      {!rows ? (
        <div className="space-y-3">
          <div
            className="border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors"
            style={{ border: '2px dashed var(--glass-border)', background: 'rgba(255,255,255,0.015)' }}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); handleFile(e.dataTransfer.files[0]); }}
          >
            <FileSpreadsheet size={28} className="mx-auto mb-2" style={{ color: 'var(--text-faint)' }} />
            <div className="text-sm" style={{ color: 'var(--text)' }}>Tocá o arrastrá un archivo</div>
            <div className="text-xs mt-1" style={{ color: 'var(--text-dim)' }}>Formatos soportados: .xlsx, .xls, .csv</div>
            <input
              ref={inputRef} type="file"
              accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
              className="hidden" onChange={e => handleFile(e.target.files?.[0])}
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-xs" style={{ color: 'var(--text-dim)' }}>
            <span>¿No sabés qué columnas usar? Descargá la plantilla vacía:</span>
            <button onClick={downloadTemplate} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs" style={{ background: 'var(--glass-bg)', border: '1px solid var(--glass-border)', color: 'var(--text)' }}>
              <Download size={12} /> Plantilla
            </button>
          </div>

          <div className="rounded-md p-3 text-xs" style={{ background: 'rgba(212,175,55,0.06)', border: '1px solid rgba(212,175,55,0.18)', color: 'var(--text-dim)' }}>
            <div className="font-medium mb-1" style={{ color: 'var(--accent)' }}>Columnas reconocidas</div>
            <div className="font-mono text-[11px]">
              Apertura (broker) · Cierre (broker) · Par · Tipo · Lotes · PnL · Notas
            </div>
            <div className="mt-1.5">También acepta variantes en inglés: Open / Close / Symbol / Type / Volume / Profit.</div>
          </div>

          {error && (
            <div className="rounded-md p-3 text-sm flex items-start gap-2" style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.25)', color: 'var(--loss)' }}>
              <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
              <div>{error}</div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-md p-3 text-sm flex items-center gap-2" style={{ background: 'rgba(74,222,128,0.1)', border: '1px solid rgba(74,222,128,0.3)', color: 'var(--profit)' }}>
            <CheckCircle2 size={16} />
            <span>{fileName}: {rows.length} operaci{rows.length === 1 ? 'ón detectada' : 'ones detectadas'}. Revisá y confirmá.</span>
          </div>

          <div className="glass-panel rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs" style={{ minWidth: 780 }}>
                <thead>
                  <tr style={{ background: 'rgba(255,255,255,0.03)' }}>
                    <Th>Apertura (broker)</Th>
                    <Th>Cierre (broker)</Th>
                    <Th>Par</Th>
                    <Th>Tipo</Th>
                    <Th className="text-right">Lotes</Th>
                    <Th className="text-right">PnL</Th>
                    <Th></Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => (
                    <tr key={i} style={{ borderTop: '1px solid var(--border)' }}>
                      <Td><input type="datetime-local" value={row._openLocal}  onChange={e => update(i, '_openLocal',  e.target.value)} className="px-1 py-0.5 text-xs font-mono rounded w-full" style={inlineInput} /></Td>
                      <Td><input type="datetime-local" value={row._closeLocal} onChange={e => update(i, '_closeLocal', e.target.value)} className="px-1 py-0.5 text-xs font-mono rounded w-full" style={inlineInput} /></Td>
                      <Td><input type="text" value={row.pair} onChange={e => update(i, 'pair', e.target.value.toUpperCase())} className="px-1 py-0.5 text-xs font-mono rounded uppercase" style={{ ...inlineInput, width: 80 }} /></Td>
                      <Td>
                        <select value={row.type} onChange={e => update(i, 'type', e.target.value)} className="px-1 py-0.5 text-xs rounded" style={{ ...inlineInput, width: 72 }}>
                          <option value="buy">Buy</option>
                          <option value="sell">Sell</option>
                        </select>
                      </Td>
                      <Td className="text-right"><input type="number" step="0.01" value={row.lots} onChange={e => update(i, 'lots', e.target.value)} className="px-1 py-0.5 text-xs font-mono rounded text-right" style={{ ...inlineInput, width: 64 }} /></Td>
                      <Td className="text-right"><input type="number" step="0.01" value={row.pnl} onChange={e => update(i, 'pnl', e.target.value)} className="px-1 py-0.5 text-xs font-mono rounded text-right" style={{ ...inlineInput, width: 80, color: Number(row.pnl) >= 0 ? 'var(--profit)' : 'var(--loss)' }} /></Td>
                      <Td className="text-right">
                        <button onClick={() => remove(i)} className="p-1.5 rounded hover:opacity-80" style={{ color: 'var(--loss)' }} title="Eliminar fila">
                          <Trash2 size={13} />
                        </button>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-3 py-2 flex items-center justify-between gap-3" style={{ borderTop: '1px solid var(--border)', background: 'rgba(255,255,255,0.02)' }}>
              <button onClick={addRow} className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md" style={{ background: 'var(--glass-bg)', border: '1px solid var(--glass-border)', color: 'var(--text-dim)' }}>
                <Plus size={12} strokeWidth={2.5} /> Agregar fila
              </button>
              <div className="flex items-center gap-2 text-xs font-mono">
                <span style={{ color: 'var(--text-dim)' }}>{rows.length} ops · total:</span>
                <span className="font-semibold" style={{ color: rows.reduce((s, r) => s + (Number(r.pnl) || 0), 0) >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                  {fmtMoney(rows.reduce((s, r) => s + (Number(r.pnl) || 0), 0))}
                </span>
              </div>
            </div>
          </div>

          <div className="flex gap-2">
            <button onClick={reset} className="px-4 py-2.5 rounded-md text-sm" style={{ background: 'var(--glass-bg)', border: '1px solid var(--glass-border)', color: 'var(--text)' }}>
              Cancelar
            </button>
            <button onClick={confirm} disabled={!rows.length} className="flex-1 py-2.5 rounded-md text-sm font-semibold" style={{ background: 'var(--profit)', color: '#0a0a0c', opacity: rows.length ? 1 : 0.5 }}>
              Confirmar y agregar {rows.length} operaci{rows.length === 1 ? 'ón' : 'ones'}
            </button>
          </div>
        </div>
      )}
    </Panel>
  );
}

// ---------- Time Analysis ----------
function TimeAnalysis({ trades, cur }) {
  const m = useMemo(() => {
    if (!trades.length) return null;

    // by hour (local browser hour)
    const byHour = Array.from({ length: 24 }, (_, h) => ({ hour: h, pnl: 0, count: 0, wins: 0 }));
    // by day-of-week, Monday-first (0=Mon..6=Sun)
    const byDow = Array.from({ length: 7 }, (_, i) => ({ dow: i, pnl: 0, count: 0, wins: 0 }));
    // heat[dow][hour]
    const heat = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ pnl: 0, count: 0, wins: 0 })));

    // first trade of local day
    const byDay = {};
    trades.forEach(t => {
      const k = dayKey(t.openDate);
      if (!byDay[k] || new Date(t.openDate) < new Date(byDay[k].openDate)) {
        byDay[k] = t;
      }
    });
    const firsts = Object.values(byDay);
    const firstPnl = firsts.reduce((s, t) => s + (Number(t.pnl) || 0), 0);
    const firstWins = firsts.filter(t => Number(t.pnl) > 0).length;

    let totalHold = 0;
    let holdCount = 0;

    trades.forEach(t => {
      const open = new Date(t.openDate);
      const close = new Date(t.closeDate);
      const pnl = Number(t.pnl) || 0;
      const isWin = pnl > 0 ? 1 : 0;
      const h = open.getHours();
      const dow = jsDayToMonFirst(open.getDay());

      byHour[h].pnl += pnl; byHour[h].count += 1; byHour[h].wins += isWin;
      byDow[dow].pnl += pnl; byDow[dow].count += 1; byDow[dow].wins += isWin;
      heat[dow][h].pnl += pnl; heat[dow][h].count += 1; heat[dow][h].wins += isWin;

      const hold = close - open;
      if (hold > 0) { totalHold += hold; holdCount += 1; }
    });

    const activeHours = byHour.filter(x => x.count > 0);
    const bestHour = activeHours.reduce((b, x) => !b || x.pnl > b.pnl ? x : b, null);
    const worstHour = activeHours.reduce((w, x) => !w || x.pnl < w.pnl ? x : w, null);

    const activeDow = byDow.filter(x => x.count > 0);
    const bestDow = activeDow.reduce((b, x) => !b || x.pnl > b.pnl ? x : b, null);
    const worstDow = activeDow.reduce((w, x) => !w || x.pnl < w.pnl ? x : w, null);

    const heatMaxAbs = Math.max(1, ...heat.flat().map(c => Math.abs(c.pnl)));

    return {
      byHour, byDow, heat, heatMaxAbs,
      bestHour, worstHour, bestDow, worstDow,
      firstAvg: firsts.length ? firstPnl / firsts.length : 0,
      firstWr: firsts.length ? (firstWins / firsts.length) * 100 : 0,
      firstTotal: firstPnl, firstCount: firsts.length,
      avgHold: holdCount ? totalHold / holdCount : 0
    };
  }, [trades]);

  if (!m) return null;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 mt-2 mb-1">
        <Clock size={16} style={{ color: 'var(--accent)' }} />
        <h2 className="font-display text-xl" style={{ color: 'var(--text)' }}>Análisis temporal</h2>
        <span className="text-xs" style={{ color: 'var(--text-dim)' }}>· horas en tu zona local</span>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <TimeCard
          label="Mejor hora"
          icon={Sun}
          value={m.bestHour ? `${pad2(m.bestHour.hour)}:00` : '—'}
          sub={m.bestHour ? fmtMoney(m.bestHour.pnl, cur) : ''}
          tone="pos"
        />
        <TimeCard
          label="Peor hora"
          icon={Moon}
          value={m.worstHour ? `${pad2(m.worstHour.hour)}:00` : '—'}
          sub={m.worstHour ? fmtMoney(m.worstHour.pnl, cur) : ''}
          tone="neg"
        />
        <TimeCard
          label="Mejor día"
          icon={CalendarIcon}
          value={m.bestDow ? DOW_LABELS_SHORT[m.bestDow.dow] : '—'}
          sub={m.bestDow ? fmtMoney(m.bestDow.pnl, cur) : ''}
          tone="pos"
        />
        <TimeCard
          label="Peor día"
          icon={CalendarIcon}
          value={m.worstDow ? DOW_LABELS_SHORT[m.worstDow.dow] : '—'}
          sub={m.worstDow ? fmtMoney(m.worstDow.pnl, cur) : ''}
          tone="neg"
        />
        <TimeCard
          label="1er trade del día"
          icon={Target}
          value={fmtMoney(m.firstAvg, cur)}
          sub={`${m.firstWr.toFixed(0)}% wr · ${m.firstCount} días`}
          tone={m.firstAvg >= 0 ? 'pos' : 'neg'}
        />
        <TimeCard
          label="Hold promedio"
          icon={Clock}
          value={fmtHold(m.avgHold)}
          sub="tiempo en posición"
          tone="neutral"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Day of week bars */}
        <Panel title="PnL por día de la semana" subtitle="Rendimiento agregado según día">
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={m.byDow.map(d => ({ ...d, name: DOW_LABELS_SHORT[d.dow] }))} margin={{ top: 10, right: 8, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.35} />
                <XAxis dataKey="name" stroke="var(--text-faint)" tick={{ fill: 'var(--text-faint)', fontSize: 11, fontFamily: 'JetBrains Mono' }} />
                <YAxis stroke="var(--text-faint)" tick={{ fill: 'var(--text-faint)', fontSize: 11, fontFamily: 'JetBrains Mono' }} width={55} />
                <Tooltip content={<DowTip cur={cur} />} />
                <Bar dataKey="pnl" radius={[4, 4, 0, 0]}>
                  {m.byDow.map((d, i) => (
                    <Cell key={i} fill={d.pnl >= 0 ? 'var(--profit)' : 'var(--loss)'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        {/* Hour of day bars */}
        <Panel title="PnL por hora del día" subtitle="Agrupado por hora de apertura (local)">
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={m.byHour} margin={{ top: 10, right: 8, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.35} />
                <XAxis
                  dataKey="hour"
                  stroke="var(--text-faint)"
                  tick={{ fill: 'var(--text-faint)', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                  tickFormatter={h => (h % 3 === 0 ? pad2(h) : '')}
                  interval={0}
                />
                <YAxis stroke="var(--text-faint)" tick={{ fill: 'var(--text-faint)', fontSize: 11, fontFamily: 'JetBrains Mono' }} width={55} />
                <Tooltip content={<HourTip cur={cur} />} />
                <Bar dataKey="pnl" radius={[3, 3, 0, 0]}>
                  {m.byHour.map((d, i) => (
                    <Cell key={i} fill={d.count === 0 ? 'var(--surface-2)' : (d.pnl >= 0 ? 'var(--profit)' : 'var(--loss)')} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Heatmap */}
      <Panel title="Mapa de calor · día × hora" subtitle="Intensidad según PnL acumulado en esa franja. Pasá el mouse para ver detalle.">
        <div className="overflow-x-auto -mx-1 px-1">
          <div style={{ minWidth: 640 }}>
            {/* Hour header */}
            <div className="flex items-center gap-[2px] mb-1" style={{ paddingLeft: 44 }}>
              {Array.from({ length: 24 }, (_, h) => (
                <div key={h} className="text-center text-[9px] font-mono" style={{ width: 22, color: 'var(--text-faint)' }}>
                  {h % 3 === 0 ? pad2(h) : ''}
                </div>
              ))}
            </div>
            {/* Day rows */}
            {Array.from({ length: 7 }, (_, dow) => (
              <div key={dow} className="flex items-center gap-[2px] mb-[2px]">
                <div className="text-[10px] font-medium" style={{ width: 42, color: 'var(--text-dim)' }}>{DOW_LABELS_SHORT[dow]}</div>
                {Array.from({ length: 24 }, (_, h) => {
                  const cell = m.heat[dow][h];
                  const has = cell.count > 0;
                  const intensity = has ? Math.min(1, Math.abs(cell.pnl) / m.heatMaxAbs) : 0;
                  const bg = has
                    ? (cell.pnl >= 0
                      ? `rgba(74, 222, 128, ${0.18 + intensity * 0.6})`
                      : `rgba(248, 113, 113, ${0.18 + intensity * 0.6})`)
                    : 'var(--surface-2)';
                  const tooltip = has
                    ? `${DOW_LABELS_SHORT[dow]} ${pad2(h)}:00 · ${fmtMoney(cell.pnl, cur)} · ${cell.count} op${cell.count !== 1 ? 's' : ''} · ${((cell.wins / cell.count) * 100).toFixed(0)}% wr`
                    : `${DOW_LABELS_SHORT[dow]} ${pad2(h)}:00 · sin operaciones`;
                  return (
                    <div
                      key={h}
                      title={tooltip}
                      className="rounded-sm"
                      style={{
                        width: 22, height: 22,
                        background: bg,
                        border: `1px solid ${has ? 'rgba(255,255,255,0.05)' : 'var(--border)'}`,
                        cursor: has ? 'help' : 'default'
                      }}
                    />
                  );
                })}
              </div>
            ))}
            {/* Legend */}
            <div className="flex items-center gap-3 mt-4 text-[10px]" style={{ color: 'var(--text-faint)' }}>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 rounded-sm" style={{ background: 'rgba(248,113,113,0.7)' }} />
                <span>Pérdida</span>
              </div>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 rounded-sm" style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }} />
                <span>Sin datos</span>
              </div>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 rounded-sm" style={{ background: 'rgba(74,222,128,0.7)' }} />
                <span>Ganancia</span>
              </div>
            </div>
          </div>
        </div>
      </Panel>
    </div>
  );
}

function TimeCard({ label, value, sub, icon: Icon, tone }) {
  const color = tone === 'pos' ? 'var(--profit)' : tone === 'neg' ? 'var(--loss)' : 'var(--text)';
  return (
    <div className="glass-kpi rounded-lg p-3">
      <div className="flex items-center gap-1.5 mb-1.5">
        {Icon && <Icon size={12} style={{ color: 'var(--text-faint)' }} />}
        <span className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-dim)', letterSpacing: '0.1em' }}>{label}</span>
      </div>
      <div className="font-mono text-base font-semibold leading-none" style={{ color }}>{value}</div>
      {sub && <div className="text-[10px] mt-1.5 font-mono" style={{ color: 'var(--text-faint)' }}>{sub}</div>}
    </div>
  );
}

function HourTip({ active, payload, cur }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  if (p.count === 0) {
    return (
      <div className="glass rounded-lg px-3 py-2 text-xs font-mono" style={{ color: 'var(--text-dim)' }}>
        {pad2(p.hour)}:00 · sin ops
      </div>
    );
  }
  const wr = ((p.wins / p.count) * 100).toFixed(0);
  return (
    <div className="glass rounded-lg px-3 py-2 text-xs font-mono">
      <div style={{ color: 'var(--text)' }}>{pad2(p.hour)}:00</div>
      <div style={{ color: p.pnl >= 0 ? 'var(--profit)' : 'var(--loss)' }}>{fmtMoney(p.pnl, cur)}</div>
      <div style={{ color: 'var(--text-dim)' }}>{p.count} ops · {wr}% wr</div>
    </div>
  );
}

function DowTip({ active, payload, cur }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  if (p.count === 0) {
    return (
      <div className="glass rounded-lg px-3 py-2 text-xs font-mono" style={{ color: 'var(--text-dim)' }}>
        {DOW_LABELS_LONG[p.dow]} · sin ops
      </div>
    );
  }
  const wr = ((p.wins / p.count) * 100).toFixed(0);
  return (
    <div className="glass rounded-lg px-3 py-2 text-xs font-mono">
      <div style={{ color: 'var(--text)' }}>{DOW_LABELS_LONG[p.dow]}</div>
      <div style={{ color: p.pnl >= 0 ? 'var(--profit)' : 'var(--loss)' }}>{fmtMoney(p.pnl, cur)}</div>
      <div style={{ color: 'var(--text-dim)' }}>{p.count} ops · {wr}% wr</div>
    </div>
  );
}

// ---------- Calendar ----------
function CalendarView({ data }) {
  const [cursor, setCursor] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState(null);

  const byDay = useMemo(() => {
    const m = {};
    data.trades.forEach(t => {
      const k = dayKey(t.closeDate);
      if (!m[k]) m[k] = { pnl: 0, count: 0, trades: [] };
      m[k].pnl += Number(t.pnl) || 0;
      m[k].count += 1;
      m[k].trades.push(t);
    });
    return m;
  }, [data.trades]);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startOffset = (firstDay.getDay() + 6) % 7; // Monday first
  const daysInMonth = lastDay.getDate();

  const cells = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const monthPnl = Object.entries(byDay)
    .filter(([k]) => k.startsWith(`${year}-${String(month + 1).padStart(2, '0')}`))
    .reduce((s, [, v]) => s + v.pnl, 0);
  const monthCount = Object.entries(byDay)
    .filter(([k]) => k.startsWith(`${year}-${String(month + 1).padStart(2, '0')}`))
    .reduce((s, [, v]) => s + v.count, 0);

  const prev = () => setCursor(new Date(year, month - 1, 1));
  const next = () => setCursor(new Date(year, month + 1, 1));

  const maxAbs = Math.max(1, ...Object.values(byDay).map(v => Math.abs(v.pnl)));

  const monthName = cursor.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  const weekDays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

  return (
    <div className="space-y-4">
      <Panel>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display text-xl capitalize leading-tight" style={{ color: 'var(--text)' }}>{monthName}</h2>
            <p className="text-xs mt-0.5 font-mono" style={{ color: 'var(--text-dim)' }}>
              <span style={{ color: monthPnl >= 0 ? 'var(--profit)' : 'var(--loss)' }}>{fmtMoney(monthPnl)}</span> · {monthCount} ops
            </p>
          </div>
          <div className="flex gap-1">
            <button onClick={prev} className="p-2 rounded-md" style={{ background: 'var(--surface-2)', color: 'var(--text)' }}><ChevronLeft size={16} /></button>
            <button onClick={() => setCursor(new Date())} className="px-3 rounded-md text-xs" style={{ background: 'var(--surface-2)', color: 'var(--text)' }}>Hoy</button>
            <button onClick={next} className="p-2 rounded-md" style={{ background: 'var(--surface-2)', color: 'var(--text)' }}><ChevronRight size={16} /></button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 mb-1">
          {weekDays.map(d => (
            <div key={d} className="text-center text-[10px] uppercase tracking-wider py-1" style={{ color: 'var(--text-dim)', letterSpacing: '0.1em' }}>{d}</div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (d === null) return <div key={i} className="aspect-square" />;
            const k = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const info = byDay[k];
            const isToday = k === dayKey(new Date());
            const isSelected = selectedDay === k;
            const intensity = info ? Math.min(1, Math.abs(info.pnl) / maxAbs) : 0;
            const bg = info
              ? (info.pnl >= 0
                ? `rgba(74, 222, 128, ${0.12 + intensity * 0.35})`
                : `rgba(248, 113, 113, ${0.12 + intensity * 0.35})`)
              : 'var(--surface)';
            return (
              <button
                key={i}
                onClick={() => info && setSelectedDay(k === selectedDay ? null : k)}
                className="aspect-square rounded-md p-1.5 flex flex-col justify-between text-left transition-all relative"
                style={{
                  background: bg,
                  border: `1px solid ${isSelected ? 'var(--accent)' : isToday ? 'var(--text-dim)' : 'var(--border)'}`,
                  cursor: info ? 'pointer' : 'default'
                }}
              >
                <div className="text-xs font-medium" style={{ color: isToday ? 'var(--accent)' : 'var(--text)' }}>{d}</div>
                {info && (
                  <div>
                    <div className="font-mono text-[10px] leading-none font-semibold" style={{ color: info.pnl >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                      {(info.pnl >= 0 ? '+' : '') + info.pnl.toFixed(0)}
                    </div>
                    <div className="text-[9px] mt-0.5" style={{ color: 'var(--text-faint)' }}>{info.count} op{info.count !== 1 ? 's' : ''}</div>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </Panel>

      {selectedDay && byDay[selectedDay] && (
        <Panel
          title={new Date(selectedDay).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}
          subtitle={`${byDay[selectedDay].count} operaciones · PnL ${fmtMoney(byDay[selectedDay].pnl)}`}
          action={<button onClick={() => setSelectedDay(null)} className="p-1" style={{ color: 'var(--text-faint)' }}><X size={16} /></button>}
        >
          <div className="space-y-1.5">
            {byDay[selectedDay].trades
              .sort((a, b) => new Date(a.closeDate) - new Date(b.closeDate))
              .map(t => (
                <div key={t.id} className="flex items-center gap-3 py-2 px-3 rounded-md" style={{ background: 'var(--bg)' }}>
                  <span className="font-mono text-xs" style={{ color: 'var(--text-dim)' }}>{fmtTime(t.closeDate)}</span>
                  <span className="font-mono text-sm font-medium flex-1" style={{ color: 'var(--text)' }}>{t.pair}</span>
                  <span className="text-[10px] uppercase font-semibold" style={{ color: t.type === 'buy' ? 'var(--profit)' : 'var(--loss)' }}>{t.type}</span>
                  <span className="font-mono text-xs" style={{ color: 'var(--text-dim)' }}>{Number(t.lots).toFixed(2)} lot</span>
                  <span className="font-mono text-sm font-semibold w-20 text-right" style={{ color: Number(t.pnl) >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                    {fmtMoney(t.pnl)}
                  </span>
                </div>
              ))}
          </div>
        </Panel>
      )}
    </div>
  );
}

// ---------- Settings ----------
function Settings({ data, onUpdate, onClear }) {
  const [cap, setCap] = useState(data.settings.initialCapital);
  const [off, setOff] = useState(data.settings.brokerOffset ?? 0);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `forex-journal-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const localOffsetH = -new Date().getTimezoneOffset() / 60;
  const presets = [
    { v: 0, l: 'GMT (UTC)' },
    { v: 2, l: 'GMT+2 · EET invierno' },
    { v: 3, l: 'GMT+3 · EET verano (Pepperstone, IC Markets, etc.)' },
    { v: -5, l: 'GMT-5 · Este EEUU' },
  ];

  return (
    <div className="space-y-4 max-w-2xl">
      <Panel title="Zona horaria del broker / MT5" subtitle={`Tu hora local: ${offsetLabel(localOffsetH)}. Los trades se muestran siempre en tu hora local, pero los ingresás en hora del broker para que coincidan con lo que ves en MT5.`}>
        <div className="flex flex-col sm:flex-row gap-2 mt-2">
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <Globe size={14} style={{ color: 'var(--text-dim)' }} />
              <span className="font-mono text-sm" style={{ color: 'var(--text)' }}>{offsetLabel(off)}</span>
            </div>
            <input
              type="range" min="-12" max="14" step="1"
              value={off} onChange={e => setOff(Number(e.target.value))}
              className="w-full mt-2"
              style={{ accentColor: 'var(--accent)' }}
            />
            <div className="flex flex-wrap gap-1.5 mt-3">
              {presets.map(p => (
                <button
                  key={p.v}
                  onClick={() => setOff(p.v)}
                  className="px-2 py-1 rounded text-[11px]"
                  style={{
                    background: off === p.v ? 'var(--accent)' : 'var(--surface-2)',
                    color: off === p.v ? '#0a0a0c' : 'var(--text-dim)',
                    border: '1px solid var(--border)'
                  }}
                >
                  {p.l}
                </button>
              ))}
            </div>
          </div>
          <button onClick={() => onUpdate({ brokerOffset: Number(off) })} className="px-4 py-2 rounded-md text-sm font-medium self-start" style={{ background: 'var(--accent)', color: '#0a0a0c' }}>
            Guardar
          </button>
        </div>
        <div className="mt-3 p-2.5 rounded-md text-xs flex items-start gap-2" style={{ background: 'rgba(212,175,55,0.08)', border: '1px solid rgba(212,175,55,0.2)', color: 'var(--text-dim)' }}>
          <AlertCircle size={13} className="flex-shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
          <div>Si cambiás este valor después de haber cargado operaciones, los trades existentes no se reajustan. Configurálo una vez al principio.</div>
        </div>
      </Panel>

      <Panel title="Capital inicial" subtitle="Usado para calcular el porcentaje de crecimiento y el drawdown">
        <div className="flex gap-2 mt-2">
          <input type="number" step="1" value={cap} onChange={e => setCap(e.target.value)} style={inputStyle} className="flex-1 px-3 py-2 rounded-md font-mono text-sm" />
          <button onClick={() => onUpdate({ initialCapital: Number(cap) })} className="px-4 py-2 rounded-md text-sm font-medium" style={{ background: 'var(--accent)', color: '#0a0a0c' }}>
            Guardar
          </button>
        </div>
      </Panel>
      <Panel title="Datos" subtitle={`${data.trades.length} operaciones guardadas localmente en este dispositivo`}>
        <div className="flex flex-col sm:flex-row flex-wrap gap-2 mt-1">
          <button
            onClick={() => exportToExcel(data.trades, data.settings.brokerOffset ?? 0)}
            disabled={!data.trades.length}
            className="flex items-center justify-center gap-2 px-4 py-2 rounded-md text-sm font-medium"
            style={{
              background: 'rgba(74,222,128,0.12)',
              border: '1px solid rgba(74,222,128,0.3)',
              color: 'var(--profit)',
              opacity: data.trades.length ? 1 : 0.5,
              cursor: data.trades.length ? 'pointer' : 'not-allowed'
            }}
          >
            <FileSpreadsheet size={14} /> Exportar Excel (.xlsx)
          </button>
          <button onClick={exportJson} className="flex items-center justify-center gap-2 px-4 py-2 rounded-md text-sm" style={{ background: 'var(--glass-bg)', border: '1px solid var(--glass-border)', color: 'var(--text)' }}>
            <FileText size={14} /> Exportar JSON
          </button>
          <button onClick={onClear} className="flex items-center justify-center gap-2 px-4 py-2 rounded-md text-sm" style={{ background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.3)', color: 'var(--loss)' }}>
            <Trash2 size={14} /> Borrar todo
          </button>
        </div>
        <div className="mt-3 text-xs" style={{ color: 'var(--text-faint)' }}>
          El Excel exportado tiene el mismo formato que el importador acepta, así podés editarlo en hoja de cálculo y volverlo a subir.
        </div>
      </Panel>
    </div>
  );
}

// ---------- Empty ----------
function EmptyState({ message }) {
  return (
    <div className="glass-panel rounded-xl p-12 text-center" style={{ borderStyle: 'dashed' }}>
      <Target size={32} className="mx-auto mb-3" style={{ color: 'var(--text-faint)' }} />
      <p className="text-sm" style={{ color: 'var(--text-dim)' }}>{message}</p>
    </div>
  );
}

// ---------- Toast ----------
function Toast({ msg, type }) {
  const colors = {
    success: { bg: 'rgba(74,222,128,0.12)', border: 'rgba(74,222,128,0.35)', text: 'var(--profit)' },
    info: { bg: 'rgba(255,255,255,0.06)', border: 'rgba(255,255,255,0.1)', text: 'var(--text)' },
    error: { bg: 'rgba(248,113,113,0.12)', border: 'rgba(248,113,113,0.35)', text: 'var(--loss)' }
  };
  const c = colors[type] || colors.info;
  return (
    <div
      className="fixed bottom-6 left-1/2 -translate-x-1/2 px-4 py-2.5 rounded-xl text-sm font-medium shadow-lg z-50 animate-fadein"
      style={{
        background: c.bg,
        border: `1px solid ${c.border}`,
        color: c.text,
        backdropFilter: 'blur(20px) saturate(160%)',
        WebkitBackdropFilter: 'blur(20px) saturate(160%)',
        boxShadow: '0 8px 32px rgba(0,0,0,0.6)'
      }}
    >
      {msg}
    </div>
  );
}

// ---------- styles ----------
const styles = {
  app: {
    background: 'var(--bg)',
    color: 'var(--text)',
    fontFamily: "'Manrope', system-ui, -apple-system, sans-serif",
    minHeight: '100vh',
    position: 'relative',
    overflowX: 'hidden',
  }
};

const GLOBAL_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..600&family=JetBrains+Mono:wght@400..700&family=Manrope:wght@300..700&display=swap');

  :root {
    --bg: #07070a;
    --surface: rgba(22, 22, 28, 0.72);
    --surface-solid: #16161c;
    --surface-2: rgba(30, 30, 38, 0.80);
    --border: rgba(255, 255, 255, 0.07);
    --border-strong: rgba(255, 255, 255, 0.12);
    --text: #f0f0eb;
    --text-dim: #8a8a94;
    --text-faint: #4e4e58;
    --profit: #4ade80;
    --loss: #f87171;
    --accent: #d4af37;
    --glass-blur: 16px;
    --glass-bg: rgba(255, 255, 255, 0.035);
    --glass-bg-hover: rgba(255, 255, 255, 0.055);
    --glass-border: rgba(255, 255, 255, 0.09);
    --glass-shadow: 0 4px 24px rgba(0,0,0,0.55), 0 1px 0 rgba(255,255,255,0.04) inset;
  }

  /* ── ambient background ── */
  body { background: var(--bg); }

  #root::before {
    content: '';
    position: fixed;
    top: -30vh; left: -20vw;
    width: 70vw; height: 70vh;
    background: radial-gradient(ellipse at center, rgba(212,175,55,0.055) 0%, transparent 65%);
    pointer-events: none; z-index: 0;
  }
  #root::after {
    content: '';
    position: fixed;
    bottom: -20vh; right: -15vw;
    width: 55vw; height: 55vh;
    background: radial-gradient(ellipse at center, rgba(74,222,128,0.035) 0%, transparent 65%);
    pointer-events: none; z-index: 0;
  }

  /* ── fonts ── */
  .font-display {
    font-family: 'Fraunces', Georgia, serif;
    font-optical-sizing: auto;
    font-variation-settings: "opsz" 48, "SOFT" 50;
  }
  .font-mono { font-family: 'JetBrains Mono', 'SF Mono', monospace; font-feature-settings: 'tnum' 1; }

  /* ── glass ── */
  .glass {
    background: var(--glass-bg);
    backdrop-filter: blur(var(--glass-blur)) saturate(160%);
    -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(160%);
    border: 1px solid var(--glass-border);
    box-shadow: var(--glass-shadow);
  }
  .glass-logo {
    background: linear-gradient(135deg, rgba(212,175,55,0.18) 0%, rgba(212,175,55,0.06) 100%);
    backdrop-filter: blur(12px) saturate(140%);
    -webkit-backdrop-filter: blur(12px) saturate(140%);
    border: 1px solid rgba(212,175,55,0.28);
    box-shadow: 0 0 18px rgba(212,175,55,0.12), 0 1px 0 rgba(255,255,255,0.06) inset;
  }
  .glass-badge {
    background: rgba(212,175,55,0.10);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    border: 1px solid rgba(212,175,55,0.22);
    box-shadow: 0 1px 6px rgba(212,175,55,0.08);
  }
  .glass-nav {
    background: rgba(255,255,255,0.025);
    backdrop-filter: blur(14px) saturate(140%);
    -webkit-backdrop-filter: blur(14px) saturate(140%);
    border: 1px solid var(--glass-border);
    box-shadow: 0 2px 16px rgba(0,0,0,0.4);
  }
  .glass-panel {
    background: var(--glass-bg);
    backdrop-filter: blur(var(--glass-blur)) saturate(150%);
    -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(150%);
    border: 1px solid var(--glass-border);
    box-shadow: var(--glass-shadow);
    transition: box-shadow 0.2s ease, border-color 0.2s ease;
  }
  .glass-panel:hover {
    border-color: var(--border-strong);
    box-shadow: 0 6px 32px rgba(0,0,0,0.65), 0 1px 0 rgba(255,255,255,0.06) inset;
  }
  .glass-kpi {
    background: linear-gradient(145deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.02) 100%);
    backdrop-filter: blur(12px) saturate(140%);
    -webkit-backdrop-filter: blur(12px) saturate(140%);
    border: 1px solid var(--glass-border);
    box-shadow: 0 2px 12px rgba(0,0,0,0.45), 0 1px 0 rgba(255,255,255,0.05) inset;
    transition: transform 0.15s ease, box-shadow 0.15s ease;
  }
  .glass-kpi:hover {
    transform: translateY(-1px);
    box-shadow: 0 6px 20px rgba(0,0,0,0.55), 0 1px 0 rgba(255,255,255,0.07) inset;
  }

  /* ── scrollbar ── */
  .no-scrollbar::-webkit-scrollbar { display: none; }
  .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }

  /* ── inputs ── */
  input::-webkit-calendar-picker-indicator { filter: invert(0.6); cursor: pointer; }
  input:focus, select:focus, textarea:focus { border-color: rgba(212,175,55,0.5) !important; outline: none; }

  table { border-collapse: collapse; }

  @keyframes fadein { from { opacity: 0; transform: translate(-50%, 8px); } to { opacity: 1; transform: translate(-50%, 0); } }
  .animate-fadein { animation: fadein 0.25s ease-out; }

  @keyframes shimmer {
    0%   { background-position: -200% center; }
    100% { background-position:  200% center; }
  }
`;
