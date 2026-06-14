import React, { useState, useEffect, useMemo, useRef } from 'react';
import * as XLSX from 'xlsx';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, AreaChart, Area, Cell
} from 'recharts';
import {
  TrendingUp, Calendar as CalendarIcon,
  Plus, Trash2, LayoutDashboard, List,
  ChevronLeft, ChevronRight, X, Loader2, Target, Activity,
  ArrowUpRight, ArrowDownRight, Wallet, Award, AlertCircle, CheckCircle2,
  Pencil, Save, FileText, Clock, Globe, Sun, Moon,
  FileSpreadsheet, Download, LogOut
} from 'lucide-react';
import { supabase, supabaseConfigured } from './lib/supabase';
import { GLOBAL_CSS } from './lib/styles';
import AuthGate from './components/AuthGate';

const STORAGE_KEY = 'forex-journal-v2';
const LEGACY_STORAGE_KEY = 'forex-journal-v1';

const DEFAULT_DATA = {
  trades: [],
  settings: { currency: 'USD', defaultTimezone: 0 }
};

// Default account value applied to legacy trades (migrated from v1) that don't have one.
const DEFAULT_ACCOUNT_VALUE = 10000;

// ---------- timezone helpers ----------
// Each trade is loaded in a specific timezone (chosen at entry), stored internally in UTC,
// and displayed in the user's local timezone (browser default).
const pad2 = (n) => String(n).padStart(2, '0');

// Convert a local datetime-local string ("YYYY-MM-DDTHH:MM") to UTC ISO,
// given the timezone offset (in hours) that the string was entered in.
const tzLocalToUTC = (localStr, tzOffset = 0) => {
  if (!localStr) return null;
  const [datePart, timePart = '00:00'] = localStr.split('T');
  const [y, mo, d] = datePart.split('-').map(Number);
  const [h, mi] = timePart.split(':').map(Number);
  const ms = Date.UTC(y, mo - 1, d, h, mi, 0) - tzOffset * 3600 * 1000;
  return new Date(ms).toISOString();
};

// Convert a UTC ISO to a "YYYY-MM-DDTHH:MM" string in the given timezone,
// suitable for <input type="datetime-local">.
const utcToTzLocalInput = (iso, tzOffset = 0) => {
  if (!iso) return '';
  const ms = new Date(iso).getTime() + tzOffset * 3600 * 1000;
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
};

// "Now" as a datetime-local string in the given timezone.
const nowTzLocalInput = (tzOffset = 0) => {
  const ms = Date.now() + tzOffset * 3600 * 1000;
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
};

const offsetLabel = (n) => {
  const v = Number(n) || 0;
  if (v === 0) return 'GMT';
  return 'GMT' + (v > 0 ? '+' : '') + v;
};

// Curated list of timezone presets shown in selectors.
const TZ_PRESETS = [
  { v: -5, l: 'GMT-5 · Este EEUU / NY' },
  { v: -3, l: 'GMT-3 · Argentina / BR' },
  { v:  0, l: 'GMT · UTC / Londres' },
  { v:  1, l: 'GMT+1 · Europa Central' },
  { v:  2, l: 'GMT+2 · EET invierno' },
  { v:  3, l: 'GMT+3 · EET verano (Pepperstone, IC Markets)' },
  { v:  4, l: 'GMT+4 · Dubái' },
  { v:  8, l: 'GMT+8 · Asia (HK, SG)' },
];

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
// Compact % without sign for tight cells (e.g. calendar tiles).
const fmtPctCompact = (n) => {
  const v = Number(n) || 0;
  const abs = Math.abs(v);
  const dp = abs >= 10 ? 1 : 2;
  return (v >= 0 ? '+' : '−') + abs.toFixed(dp) + '%';
};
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

// Read tz from a trade, falling back to a default. Lets older trades that don't carry
// their own tz still round-trip predictably.
const tradeTz = (t, fallback = 0) => {
  const v = t?.tz;
  if (v === undefined || v === null || v === '') return Number(fallback) || 0;
  return Number(v) || 0;
};
const tradeAccountValue = (t) => Number(t?.accountValue) || DEFAULT_ACCOUNT_VALUE;

// ---------- pair helpers ----------
// Normalize a pair symbol so the same instrument never splits into two by typo:
// uppercase, strip whitespace/slashes/dashes and any broker suffix (e.g. "EURUSD.r" -> "EURUSD").
const normalizePair = (raw) => {
  if (!raw) return '';
  return String(raw)
    .toUpperCase()
    .trim()
    .split('.')[0]            // drop broker suffix after a dot
    .replace(/[\s/_-]+/g, ''); // drop slashes, spaces, dashes, underscores
};

// Common instruments offered as autocomplete suggestions (free text still allowed).
const COMMON_PAIRS = [
  'EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'USDCAD', 'AUDUSD', 'NZDUSD',
  'EURGBP', 'EURJPY', 'GBPJPY', 'EURCHF', 'AUDJPY', 'CADJPY', 'CHFJPY',
  'EURAUD', 'EURCAD', 'GBPAUD', 'GBPCAD', 'AUDCAD', 'AUDNZD', 'NZDJPY',
  'XAUUSD', 'XAGUSD', 'BTCUSD', 'ETHUSD', 'US30', 'NAS100', 'SPX500',
];

// ---------- period helpers (dashboard filter) ----------
const PERIODS = [
  { v: '7d',  l: '7D'  },
  { v: '30d', l: '30D' },
  { v: 'mtd', l: 'Mes' },
  { v: 'ytd', l: 'YTD' },
  { v: 'all', l: 'Todo' },
];
const periodCutoff = (period) => {
  const now = new Date();
  if (period === '7d')  return new Date(now.getTime() - 7  * 86400000);
  if (period === '30d') return new Date(now.getTime() - 30 * 86400000);
  if (period === 'mtd') return new Date(now.getFullYear(), now.getMonth(), 1);
  if (period === 'ytd') return new Date(now.getFullYear(), 0, 1);
  return null; // 'all'
};
const filterByPeriod = (trades, period) => {
  const cut = periodCutoff(period);
  if (!cut) return trades;
  return trades.filter(t => t.closeDate && new Date(t.closeDate) >= cut);
};

// ---------- DB mappers (camelCase ↔ snake_case) ----------
const toDB = (trade, userId) => ({
  id: trade.id,
  user_id: userId,
  open_date: trade.openDate || null,
  close_date: trade.closeDate || null,
  pair: trade.pair || '',
  type: trade.type || 'buy',
  lots: Number(trade.lots) || 0,
  pnl: Number(trade.pnl) || 0,
  account_value: Number(trade.accountValue) || DEFAULT_ACCOUNT_VALUE,
  tz: Number(trade.tz) || 0,
  notes: trade.notes || '',
});

const fromDB = (row) => ({
  id: row.id,
  openDate: row.open_date,
  closeDate: row.close_date,
  pair: row.pair,
  type: row.type,
  lots: Number(row.lots),
  pnl: Number(row.pnl),
  accountValue: Number(row.account_value),
  tz: Number(row.tz),
  notes: row.notes || '',
});

// ---------- main ----------
export default function TradingJournal() {
  const [data, setData] = useState(DEFAULT_DATA);
  const [tab, setTab] = useState('dashboard');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);
  const [user, setUser] = useState(null);

  // ---- Auth listener ----
  useEffect(() => {
    if (!supabaseConfigured) { setLoading(false); return; }
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      if (!session?.user) setLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (!session?.user) { setData(DEFAULT_DATA); setLoading(false); }
    });
    return () => subscription.unsubscribe();
  }, []);

  // ---- Load data from Supabase when user is available ----
  useEffect(() => {
    if (!user) return;
    loadFromSupabase(user.id);
  }, [user?.id]);

  const loadFromSupabase = async (userId) => {
    setLoading(true);
    try {
      const [{ data: trades, error: tErr }, { data: settingsRow, error: sErr }] = await Promise.all([
        supabase.from('trades').select('*').eq('user_id', userId).order('open_date', { ascending: false }),
        supabase.from('settings').select('*').eq('user_id', userId).maybeSingle(),
      ]);
      if (tErr) throw tErr;
      if (sErr) throw sErr;

      const mappedSettings = settingsRow
        ? { currency: settingsRow.currency, defaultTimezone: Number(settingsRow.default_timezone) }
        : DEFAULT_DATA.settings;

      if (!trades || trades.length === 0) {
        // Try to migrate localStorage data on first login
        const migrated = await migrateLocalStorage(userId, mappedSettings);
        if (migrated) {
          // Reload after migration
          const { data: fresh } = await supabase.from('trades').select('*').eq('user_id', userId).order('open_date', { ascending: false });
          const { data: freshSettings } = await supabase.from('settings').select('*').eq('user_id', userId).maybeSingle();
          setData({
            trades: (fresh || []).map(fromDB),
            settings: freshSettings
              ? { currency: freshSettings.currency, defaultTimezone: Number(freshSettings.default_timezone) }
              : mappedSettings,
          });
        } else {
          setData({ trades: [], settings: mappedSettings });
        }
      } else {
        setData({ trades: trades.map(fromDB), settings: mappedSettings });
      }
    } catch (e) {
      console.error(e);
      showToast('Error al cargar datos', 'error');
    }
    setLoading(false);
  };

  const migrateLocalStorage = async (userId, fallbackSettings) => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      const localTrades = parsed.trades || [];
      if (!localTrades.length) return false;

      const legacyTz = Number(parsed.settings?.brokerOffset) || 0;
      const fallbackValue = Number(parsed.settings?.initialCapital) || DEFAULT_ACCOUNT_VALUE;
      const rows = localTrades.map(t => toDB({
        ...t,
        id: t.id || uid(),
        accountValue: Number(t.accountValue) || fallbackValue,
        tz: t.tz === undefined ? legacyTz : Number(t.tz) || 0,
      }, userId));

      const { error } = await supabase.from('trades').insert(rows);
      if (error) { console.error('Migration insert error:', error); return false; }

      await supabase.from('settings').upsert({
        user_id: userId,
        currency: parsed.settings?.currency || fallbackSettings.currency || 'USD',
        default_timezone: Number(parsed.settings?.defaultTimezone ?? parsed.settings?.brokerOffset) || 0,
      });

      showToast(`${localTrades.length} operación${localTrades.length !== 1 ? 'es' : ''} migrada${localTrades.length !== 1 ? 's' : ''} a la nube`, 'success');
      return true;
    } catch (e) {
      console.error('Migration error:', e);
      return false;
    }
  };

  const addTrades = async (newTrades) => {
    const withIds = newTrades.map(t => ({ ...t, id: t.id || uid() }));
    setData(prev => ({ ...prev, trades: [...prev.trades, ...withIds] }));
    const { error } = await supabase.from('trades').insert(withIds.map(t => toDB(t, user.id)));
    if (error) {
      setData(prev => ({ ...prev, trades: prev.trades.filter(t => !withIds.find(w => w.id === t.id)) }));
      showToast('Error al guardar', 'error');
    } else {
      showToast(`${newTrades.length} operaci${newTrades.length === 1 ? 'ón agregada' : 'ones agregadas'}`, 'success');
    }
  };

  const updateTrade = async (id, patch) => {
    const existing = data.trades.find(t => t.id === id);
    if (!existing) return;
    const merged = { ...existing, ...patch };
    setData(prev => ({ ...prev, trades: prev.trades.map(t => t.id === id ? merged : t) }));
    const { error } = await supabase.from('trades').update(toDB(merged, user.id)).eq('id', id).eq('user_id', user.id);
    if (error) {
      setData(prev => ({ ...prev, trades: prev.trades.map(t => t.id === id ? existing : t) }));
      showToast('Error al actualizar', 'error');
    }
  };

  const deleteTrade = async (id) => {
    const backup = data.trades.find(t => t.id === id);
    setData(prev => ({ ...prev, trades: prev.trades.filter(t => t.id !== id) }));
    const { error } = await supabase.from('trades').delete().eq('id', id).eq('user_id', user.id);
    if (error) {
      setData(prev => ({ ...prev, trades: [...prev.trades, backup] }));
      showToast('Error al eliminar', 'error');
    } else {
      showToast('Operación eliminada', 'info');
    }
  };

  const updateSettings = async (patch) => {
    const next = { ...data.settings, ...patch };
    setData(prev => ({ ...prev, settings: next }));
    const { error } = await supabase.from('settings').upsert({
      user_id: user.id,
      currency: next.currency,
      default_timezone: Number(next.defaultTimezone),
    });
    if (error) showToast('Error al guardar ajustes', 'error');
  };

  const clearAll = async () => {
    if (!confirm('¿Borrar todas las operaciones? Esta acción no se puede deshacer.')) return;
    const backup = data.trades;
    setData(prev => ({ ...prev, trades: [] }));
    const { error } = await supabase.from('trades').delete().eq('user_id', user.id);
    if (error) {
      setData(prev => ({ ...prev, trades: backup }));
      showToast('Error al borrar', 'error');
    } else {
      showToast('Historial limpio', 'info');
    }
  };

  // One-time cleanup: re-normalize pair symbols on already-saved trades so the same
  // instrument never splits into two by typo (e.g. "EUR/USD" + "EURUSD"). Returns the
  // number of trades fixed (or -1 on error) so the caller can toast accordingly.
  const normalizePairs = async () => {
    const dirty = data.trades.filter(t => normalizePair(t.pair) !== t.pair);
    if (!dirty.length) { showToast('Todos los pares ya están normalizados', 'info'); return 0; }
    const fixed = dirty.map(t => ({ ...t, pair: normalizePair(t.pair) }));
    const backup = data.trades;
    setData(prev => ({
      ...prev,
      trades: prev.trades.map(t => fixed.find(f => f.id === t.id) || t),
    }));
    const { error } = await supabase.from('trades').upsert(fixed.map(t => toDB(t, user.id)));
    if (error) {
      setData(prev => ({ ...prev, trades: backup }));
      showToast('Error al normalizar pares', 'error');
      return -1;
    }
    showToast(`${dirty.length} par${dirty.length === 1 ? '' : 'es'} normalizado${dirty.length === 1 ? '' : 's'}`, 'success');
    return dirty.length;
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3200);
  };

  if (!supabaseConfigured) return <SupabaseSetupNotice />;
  if (!user) return <AuthGate onAuth={setUser} />;

  return (
    <div className="min-h-screen w-full" style={styles.app}>
      <style>{GLOBAL_CSS}</style>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <Header tab={tab} setTab={setTab} user={user} onLogout={handleLogout} />

        <main className="mt-6">
          {loading ? (
            <div className="flex items-center justify-center py-24">
              <Loader2 className="animate-spin" size={24} style={{ color: 'var(--text-dim)' }} />
            </div>
          ) : (
            <>
              {tab === 'dashboard' && <Dashboard data={data} />}
              {tab === 'trades' && <TradesList data={data} onDelete={deleteTrade} onUpdate={updateTrade} defaultTimezone={data.settings.defaultTimezone} />}
              {tab === 'add' && <AddTab onAdd={addTrades} defaultTimezone={data.settings.defaultTimezone} />}
              {tab === 'calendar' && <CalendarView data={data} />}
              {tab === 'settings' && <Settings data={data} onUpdate={updateSettings} onClear={clearAll} onNormalizePairs={normalizePairs} />}
            </>
          )}
        </main>

        <footer className="mt-16 pb-6 text-center text-xs" style={{ color: 'var(--text-faint)' }}>
          <span className="font-display italic">Trading Journal</span>
          <span style={{ margin: '0 0.5em', color: 'var(--border)' }}>·</span>
          <span style={{ color: 'var(--accent)', opacity: 0.7 }}>by Maxi Paponi</span>
          <span style={{ margin: '0 0.5em', color: 'var(--border)' }}>·</span>
          sincronizado en la nube
        </footer>
      </div>

      {toast && <Toast {...toast} />}
    </div>
  );
}

// ---------- Header ----------
function Header({ tab, setTab, user, onLogout }) {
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

        {/* User + logout */}
        {user && (
          <div className="flex items-center gap-2 flex-shrink-0">
            <span className="hidden sm:block text-xs font-mono truncate max-w-[160px]" style={{ color: 'var(--text-faint)' }}>
              {user.email}
            </span>
            <button
              onClick={onLogout}
              title="Cerrar sesión"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium"
              style={{
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.08)',
                color: 'var(--text-dim)',
                cursor: 'pointer',
              }}
            >
              <LogOut size={13} />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        )}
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
// Each trade carries its own accountValue (the capital of the account at the time of the trade).
// The per-trade return (%) is pnl / accountValue * 100. Aggregated metrics sum these %s,
// which behaves intuitively when operating on accounts of very different sizes.
const pctOf = (t) => {
  const av = tradeAccountValue(t);
  return av > 0 ? (Number(t.pnl) || 0) / av * 100 : 0;
};

function computeMetrics(trades, settings) {
  const sorted = [...trades].sort((a, b) => new Date(a.closeDate) - new Date(b.closeDate));
  const totalPnl = sorted.reduce((s, t) => s + (Number(t.pnl) || 0), 0);
  const totalPct = sorted.reduce((s, t) => s + pctOf(t), 0);
  const wins = sorted.filter(t => Number(t.pnl) > 0);
  const losses = sorted.filter(t => Number(t.pnl) < 0);
  const winRate = sorted.length ? (wins.length / sorted.length) * 100 : 0;
  const grossProfit = wins.reduce((s, t) => s + Number(t.pnl), 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + Number(t.pnl), 0));
  const grossProfitPct = wins.reduce((s, t) => s + pctOf(t), 0);
  const grossLossPct = Math.abs(losses.reduce((s, t) => s + pctOf(t), 0));
  const profitFactor = grossLoss ? grossProfit / grossLoss : (grossProfit > 0 ? Infinity : 0);
  const avgWinPct = wins.length ? grossProfitPct / wins.length : 0;
  const avgLossPct = losses.length ? -grossLossPct / losses.length : 0;
  const avgWin = wins.length ? grossProfit / wins.length : 0;
  const avgLoss = losses.length ? -grossLoss / losses.length : 0;
  const expectancy = sorted.length ? totalPnl / sorted.length : 0;
  const expectancyPct = sorted.length ? totalPct / sorted.length : 0;
  // Risk:Reward — average win vs average loss (in %). >1 means wins outsize losses.
  const rr = avgLossPct !== 0 ? avgWinPct / Math.abs(avgLossPct) : (avgWinPct > 0 ? Infinity : 0);

  // Cumulative % curve + running drawdown (underwater) on the same pass.
  let acc = 0, peak = 0, maxDd = 0;
  const equity = sorted.map(t => {
    const p = pctOf(t);
    acc += p;
    if (acc > peak) peak = acc;
    const dd = peak - acc;          // distance below the running peak (>= 0)
    if (dd > maxDd) maxDd = dd;
    return {
      date: t.closeDate, pnl: Number(t.pnl) || 0, pct: p,
      cumPct: acc, peak, under: -dd, // `under` is negative for the underwater chart
      pair: t.pair, accountValue: tradeAccountValue(t),
    };
  });

  // by direction (long vs short)
  const dirStat = (arr) => {
    const pnl = arr.reduce((s, t) => s + (Number(t.pnl) || 0), 0);
    const pct = arr.reduce((s, t) => s + pctOf(t), 0);
    const w = arr.filter(t => Number(t.pnl) > 0).length;
    return { count: arr.length, pnl, pct, wins: w, winRate: arr.length ? (w / arr.length) * 100 : 0 };
  };
  const byDir = {
    long:  dirStat(sorted.filter(t => t.type === 'buy')),
    short: dirStat(sorted.filter(t => t.type === 'sell')),
  };

  // by day
  const byDay = {};
  sorted.forEach(t => {
    const k = dayKey(t.closeDate);
    if (!byDay[k]) byDay[k] = { date: k, pnl: 0, pct: 0, count: 0, trades: [] };
    byDay[k].pnl += Number(t.pnl) || 0;
    byDay[k].pct += pctOf(t);
    byDay[k].count += 1;
    byDay[k].trades.push(t);
  });

  // by month
  const byMonth = {};
  sorted.forEach(t => {
    const k = monthKey(t.closeDate);
    if (!byMonth[k]) byMonth[k] = { month: k, pnl: 0, pct: 0, count: 0 };
    byMonth[k].pnl += Number(t.pnl) || 0;
    byMonth[k].pct += pctOf(t);
    byMonth[k].count += 1;
  });
  const monthly = Object.values(byMonth).sort((a, b) => a.month.localeCompare(b.month));

  // by pair
  const byPair = {};
  sorted.forEach(t => {
    if (!byPair[t.pair]) byPair[t.pair] = { pair: t.pair, pnl: 0, pct: 0, count: 0, wins: 0 };
    byPair[t.pair].pnl += Number(t.pnl) || 0;
    byPair[t.pair].pct += pctOf(t);
    byPair[t.pair].count += 1;
    if (Number(t.pnl) > 0) byPair[t.pair].wins += 1;
  });
  const pairs = Object.values(byPair).sort((a, b) => b.pct - a.pct);

  // today / this month
  const todayKey = dayKey(new Date());
  const thisMonthKey = monthKey(new Date());
  const todayPnl = byDay[todayKey]?.pnl || 0;
  const todayPct = byDay[todayKey]?.pct || 0;
  const monthPnl = byMonth[thisMonthKey]?.pnl || 0;
  const monthPct = byMonth[thisMonthKey]?.pct || 0;

  // streak
  let streak = 0;
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = Number(sorted[i].pnl);
    if (i === sorted.length - 1) { streak = p > 0 ? 1 : p < 0 ? -1 : 0; continue; }
    if (streak > 0 && p > 0) streak++;
    else if (streak < 0 && p < 0) streak--;
    else break;
  }

  const best = sorted.reduce((b, t) => (!b || pctOf(t) > pctOf(b) ? t : b), null);
  const worst = sorted.reduce((w, t) => (!w || pctOf(t) < pctOf(w) ? t : w), null);

  return {
    totalPnl, totalPct,
    winRate, wins: wins.length, losses: losses.length, total: sorted.length,
    grossProfit, grossLoss, grossProfitPct, grossLossPct,
    profitFactor,
    avgWin, avgLoss, avgWinPct, avgLossPct,
    expectancy, expectancyPct, rr,
    maxDd,
    byDir,
    equity, byDay, monthly, pairs,
    todayPnl, todayPct, monthPnl, monthPct,
    streak, best, worst,
  };
}

// ---------- Dashboard ----------
function Dashboard({ data }) {
  const [period, setPeriod] = useState('all');
  const cur = data.settings.currency;
  const filtered = useMemo(() => filterByPeriod(data.trades, period), [data.trades, period]);
  const m = useMemo(() => computeMetrics(filtered, data.settings), [filtered, data.settings]);

  if (!data.trades.length) {
    return <EmptyState message="Aún no hay operaciones cargadas. Arrancá agregando la primera." />;
  }

  const periodSelector = (
    <div className="flex items-center gap-1.5 flex-wrap">
      {PERIODS.map(p => (
        <button
          key={p.v}
          onClick={() => setPeriod(p.v)}
          className="px-3 py-1.5 rounded-md text-xs font-medium transition-colors"
          style={{
            background: period === p.v ? 'var(--accent)' : 'var(--surface-2)',
            color: period === p.v ? '#0a0a0c' : 'var(--text-dim)',
            border: '1px solid var(--border)',
          }}
        >
          {p.l}
        </button>
      ))}
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Period filter */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="text-xs uppercase tracking-wider" style={{ color: 'var(--text-dim)', letterSpacing: '0.1em' }}>
          Período · {m.total} operaci{m.total === 1 ? 'ón' : 'ones'}
        </div>
        {periodSelector}
      </div>

      {!filtered.length ? (
        <EmptyState message="No hay operaciones en este período. Cambiá el filtro de arriba." />
      ) : (
      <div className="space-y-5">
      {/* Top KPIs - % primary, $ secondary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <KpiPctDual
          label="PnL Total"
          pct={m.totalPct}
          dollars={m.totalPnl}
          cur={cur}
          icon={Wallet}
          sub={`${m.total} operaci${m.total === 1 ? 'ón' : 'ones'}`}
          big
        />
        <KpiPctDual
          label="PnL Hoy"
          pct={m.todayPct}
          dollars={m.todayPnl}
          cur={cur}
          icon={m.todayPct >= 0 ? ArrowUpRight : ArrowDownRight}
          sub={new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'short' })}
        />
        <KpiPctDual
          label="PnL del mes"
          pct={m.monthPct}
          dollars={m.monthPnl}
          cur={cur}
          icon={CalendarIcon}
          sub={new Date().toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })}
        />
      </div>

      {/* Cumulative % curve */}
      <Panel title="Crecimiento acumulado" subtitle="Suma acumulada de los % por operación">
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
                tickFormatter={(v) => v.toFixed(1) + '%'}
                width={55}
              />
              <Tooltip content={<EquityTip cur={cur} />} />
              <Area type="monotone" dataKey="cumPct" stroke="var(--profit)" strokeWidth={2} fill="url(#eq)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        {/* Underwater (drawdown) strip */}
        <div className="mt-2">
          <div className="text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--text-faint)', letterSpacing: '0.1em' }}>
            Drawdown · máx {m.maxDd.toFixed(2)}%
          </div>
          <div className="h-16">
            <ResponsiveContainer>
              <AreaChart data={m.equity.map((p, i) => ({ ...p, i }))} margin={{ top: 2, right: 8, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="dd" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--loss)" stopOpacity={0} />
                    <stop offset="100%" stopColor="var(--loss)" stopOpacity={0.4} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="i" hide />
                <YAxis hide domain={['dataMin', 0]} />
                <Tooltip content={<DrawdownTip />} />
                <Area type="monotone" dataKey="under" stroke="var(--loss)" strokeWidth={1.5} fill="url(#dd)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </Panel>

      {/* Secondary KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <MiniKpi label="Win rate" value={m.winRate.toFixed(1) + '%'} tone={m.winRate >= 50 ? 'pos' : 'neg'} />
        <MiniKpi label="Operaciones" value={m.total} />
        <MiniKpi label="Profit factor" value={isFinite(m.profitFactor) ? m.profitFactor.toFixed(2) : '∞'} tone={m.profitFactor >= 1.5 ? 'pos' : m.profitFactor >= 1 ? 'neutral' : 'neg'} />
        <MiniKpi label="Expectancy" value={fmtPct(m.expectancyPct)} tone={m.expectancyPct >= 0 ? 'pos' : 'neg'} />
        <MiniKpi label="Drawdown máx" value={m.maxDd.toFixed(2) + '%'} tone="neg" />
        <MiniKpi label="Racha" value={m.streak === 0 ? '—' : (m.streak > 0 ? `+${m.streak}` : `${m.streak}`)} tone={m.streak > 0 ? 'pos' : m.streak < 0 ? 'neg' : 'neutral'} />
      </div>

      {/* Risk metrics (A) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <MiniKpi label="Riesgo : Beneficio" value={isFinite(m.rr) ? m.rr.toFixed(2) + ' R' : '∞'} tone={m.rr >= 1 ? 'pos' : 'neg'} />
        <MiniKpi label="Ganancia promedio" value={fmtPct(m.avgWinPct)} tone="pos" />
        <MiniKpi label="Pérdida promedio" value={fmtPct(m.avgLossPct)} tone="neg" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Monthly % */}
        <Panel title="Rendimiento mensual" subtitle="% acumulado por mes">
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={m.monthly} margin={{ top: 10, right: 8, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.35} />
                <XAxis dataKey="month" stroke="var(--text-faint)" tick={{ fill: 'var(--text-faint)', fontSize: 11, fontFamily: 'JetBrains Mono' }} />
                <YAxis stroke="var(--text-faint)" tick={{ fill: 'var(--text-faint)', fontSize: 11, fontFamily: 'JetBrains Mono' }} width={55} tickFormatter={(v) => v.toFixed(1) + '%'} />
                <Tooltip content={<MonthlyTip cur={cur} />} />
                <Bar dataKey="pct" radius={[4, 4, 0, 0]}>
                  {m.monthly.map((d, i) => (
                    <Cell key={i} fill={d.pct >= 0 ? 'var(--profit)' : 'var(--loss)'} />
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
              const maxAbs = Math.max(...m.pairs.map(x => Math.abs(x.pct))) || 1;
              const barPct = (Math.abs(p.pct) / maxAbs) * 100;
              const wr = p.count ? ((p.wins / p.count) * 100) : 0;
              return (
                <div key={p.pair}>
                  <div className="flex items-center justify-between text-sm mb-1 gap-2">
                    <span className="font-mono font-medium" style={{ color: 'var(--text)' }}>{p.pair}</span>
                    <span className="text-xs" style={{ color: 'var(--text-dim)' }}>
                      {p.count} ops · {wr.toFixed(0)}% wr
                    </span>
                    <div className="text-right">
                      <div className="font-mono text-sm font-semibold" style={{ color: p.pct >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                        {fmtPct(p.pct)}
                      </div>
                      <div className="font-mono text-[10px]" style={{ color: 'var(--text-faint)' }}>
                        {fmtMoney(p.pnl, cur)}
                      </div>
                    </div>
                  </div>
                  <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--surface-2)' }}>
                    <div className="h-full rounded-full transition-all" style={{
                      width: barPct + '%',
                      background: p.pct >= 0 ? 'var(--profit)' : 'var(--loss)',
                      opacity: 0.85
                    }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>

      {/* Long vs Short (C) */}
      <Panel title="Long vs Short" subtitle="Rendimiento por dirección">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <DirCard label="Long · Compras" stat={m.byDir.long} cur={cur} icon={ArrowUpRight} />
          <DirCard label="Short · Ventas" stat={m.byDir.short} cur={cur} icon={ArrowDownRight} />
        </div>
      </Panel>

      {/* Best / Worst */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {m.best && <BestWorstCard trade={m.best} type="best" cur={cur} />}
        {m.worst && <BestWorstCard trade={m.worst} type="worst" cur={cur} />}
      </div>

      <TimeAnalysis trades={filtered} cur={cur} />
      </div>
      )}
    </div>
  );
}

function DirCard({ label, stat, cur, icon: Icon }) {
  const tone = stat.pct > 0 ? 'var(--profit)' : stat.pct < 0 ? 'var(--loss)' : 'var(--text)';
  return (
    <div className="rounded-xl p-4" style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs uppercase tracking-wider" style={{ color: 'var(--text-dim)', letterSpacing: '0.1em' }}>{label}</span>
        {Icon && <Icon size={14} style={{ color: tone }} />}
      </div>
      {stat.count === 0 ? (
        <div className="font-mono text-sm" style={{ color: 'var(--text-faint)' }}>Sin operaciones</div>
      ) : (
        <>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="font-mono text-2xl font-semibold leading-none" style={{ color: tone }}>{fmtPct(stat.pct)}</span>
            <span className="font-mono text-sm" style={{ color: 'var(--text-faint)' }}>{fmtMoney(stat.pnl, cur)}</span>
          </div>
          <div className="text-xs mt-2 font-mono" style={{ color: 'var(--text-dim)' }}>
            {stat.count} ops · {stat.winRate.toFixed(0)}% win rate
          </div>
        </>
      )}
    </div>
  );
}

function BestWorstCard({ trade, type, cur }) {
  const pos = type === 'best';
  const pct = pctOf(trade);
  return (
    <Panel>
      <div className="flex items-center gap-2 mb-2">
        {pos ? <Award size={15} style={{ color: 'var(--profit)' }} /> : <AlertCircle size={15} style={{ color: 'var(--loss)' }} />}
        <span className="text-xs uppercase tracking-wider" style={{ color: 'var(--text-dim)', letterSpacing: '0.1em' }}>
          {pos ? 'Mejor operación' : 'Peor operación'}
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-mono text-lg" style={{ color: 'var(--text)' }}>{trade.pair}</span>
        <div className="text-right">
          <div className="font-display text-2xl" style={{ color: pos ? 'var(--profit)' : 'var(--loss)' }}>
            {fmtPct(pct)}
          </div>
          <div className="font-mono text-xs" style={{ color: 'var(--text-faint)' }}>
            {fmtMoney(trade.pnl, cur)}
          </div>
        </div>
      </div>
      <div className="text-xs mt-2 font-mono" style={{ color: 'var(--text-faint)' }}>
        {fmtDate(trade.closeDate)} · {trade.lots} lotes · {trade.type?.toUpperCase()} · cuenta {fmtMoney(tradeAccountValue(trade), cur)}
      </div>
    </Panel>
  );
}

function EquityTip({ active, payload, cur }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="glass rounded-lg px-3 py-2 text-xs font-mono">
      <div style={{ color: 'var(--text)' }}>Acumulado: {fmtPct(p.cumPct)}</div>
      <div style={{ color: p.pct >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
        Este trade: {fmtPct(p.pct)} ({fmtMoney(p.pnl, cur)})
      </div>
      <div style={{ color: 'var(--text-dim)' }}>{fmtDate(p.date)} · {p.pair}</div>
    </div>
  );
}
function DrawdownTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="glass rounded-lg px-3 py-2 text-xs font-mono">
      <div style={{ color: 'var(--loss)' }}>Drawdown: {fmtPct(p.under)}</div>
      <div style={{ color: 'var(--text-dim)' }}>{fmtDate(p.date)} · pico {fmtPct(p.peak)}</div>
    </div>
  );
}
function MonthlyTip({ active, payload, cur }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="glass rounded-lg px-3 py-2 text-xs font-mono">
      <div style={{ color: 'var(--text)' }}>{p.month}</div>
      <div style={{ color: p.pct >= 0 ? 'var(--profit)' : 'var(--loss)' }}>{fmtPct(p.pct)}</div>
      <div style={{ color: 'var(--text-faint)' }}>{fmtMoney(p.pnl, cur)}</div>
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

// KPI with percentage as primary value and dollar amount as secondary info below.
function KpiPctDual({ label, pct, dollars, cur = 'USD', sub, icon: Icon, big }) {
  const tone = pct > 0 ? 'pos' : pct < 0 ? 'neg' : 'neutral';
  const color = tone === 'pos' ? 'var(--profit)' : tone === 'neg' ? 'var(--loss)' : 'var(--text)';
  return (
    <div className="glass-kpi rounded-xl p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs uppercase tracking-wider" style={{ color: 'var(--text-dim)', letterSpacing: '0.1em' }}>{label}</span>
        {Icon && <Icon size={14} style={{ color: 'var(--text-faint)' }} />}
      </div>
      <div className="flex items-baseline gap-2 flex-wrap">
        <div className={`font-mono ${big ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'} font-semibold leading-none`} style={{ color }}>
          {fmtPct(pct)}
        </div>
        <div className="font-mono text-sm" style={{ color: 'var(--text-faint)' }}>
          {fmtMoney(dollars, cur)}
        </div>
      </div>
      {sub && <div className="text-xs mt-2" style={{ color: 'var(--text-faint)' }}>{sub}</div>}
    </div>
  );
}

// ---------- Trades list ----------
function TradesList({ data, onDelete, onUpdate, defaultTimezone = 0 }) {
  const [filter, setFilter] = useState('');
  const [pairFilter, setPairFilter] = useState('');
  const [editingId, setEditingId] = useState(null);

  const cur = data.settings.currency;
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
          <table className="w-full text-sm" style={{ minWidth: 920 }}>
            <thead>
              <tr className="text-left" style={{ background: 'var(--surface-2)' }}>
                <Th>Apertura</Th>
                <Th>Cierre</Th>
                <Th>Par</Th>
                <Th>Tipo</Th>
                <Th className="text-right">Lotes</Th>
                <Th className="text-right">PnL</Th>
                <Th className="text-right">%</Th>
                <Th className="text-right">Valor cuenta</Th>
                <Th></Th>
              </tr>
            </thead>
            <tbody>
              {rows.map(t => editingId === t.id ? (
                <EditRow key={t.id} trade={t} defaultTimezone={defaultTimezone} cur={cur}
                  onSave={(patch) => { onUpdate(t.id, patch); setEditingId(null); }}
                  onCancel={() => setEditingId(null)} />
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
                      {fmtMoney(t.pnl, cur)}
                    </span>
                  </Td>
                  <Td className="text-right">
                    <span className="font-mono font-semibold text-sm" style={{ color: pctOf(t) >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                      {fmtPct(pctOf(t))}
                    </span>
                  </Td>
                  <Td className="text-right">
                    <span className="font-mono text-xs" style={{ color: 'var(--text-dim)' }}>
                      {fmtMoney(tradeAccountValue(t), cur)}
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

function EditRow({ trade, onSave, onCancel, defaultTimezone = 0, cur = 'USD' }) {
  // Use the trade's own tz for editing so the displayed times match what the user
  // originally entered, regardless of the current default.
  const tz = tradeTz(trade, defaultTimezone);
  const [f, setF] = useState({
    openDate: utcToTzLocalInput(trade.openDate, tz),
    closeDate: utcToTzLocalInput(trade.closeDate, tz),
    pair: trade.pair,
    type: trade.type || 'buy',
    lots: trade.lots,
    pnl: trade.pnl,
    accountValue: tradeAccountValue(trade),
    tz: tz,
  });

  // When the tz field changes, re-display the same UTC moment in the new tz so the
  // user can correct a wrongly-set timezone without re-typing the date.
  const onTzChange = (newTz) => {
    setF(prev => {
      // Reinterpret the *displayed* date as the previous tz, then re-emit in the new tz.
      const utcOpen = tzLocalToUTC(prev.openDate, prev.tz);
      const utcClose = tzLocalToUTC(prev.closeDate, prev.tz);
      return {
        ...prev,
        tz: newTz,
        openDate: utcToTzLocalInput(utcOpen, newTz),
        closeDate: utcToTzLocalInput(utcClose, newTz),
      };
    });
  };

  const previewPct = (Number(f.accountValue) > 0)
    ? (Number(f.pnl) || 0) / Number(f.accountValue) * 100
    : 0;

  const save = () => {
    onSave({
      openDate: tzLocalToUTC(f.openDate, f.tz),
      closeDate: tzLocalToUTC(f.closeDate, f.tz),
      pair: normalizePair(f.pair),
      type: f.type,
      lots: Number(f.lots),
      pnl: Number(f.pnl),
      accountValue: Number(f.accountValue) || DEFAULT_ACCOUNT_VALUE,
      tz: Number(f.tz) || 0,
    });
  };
  return (
    <>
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
          <span className="font-mono text-xs font-semibold" style={{ color: previewPct >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
            {fmtPct(previewPct)}
          </span>
        </Td>
        <Td><input type="number" step="1" min="0" value={f.accountValue} onChange={e => setF({ ...f, accountValue: e.target.value })} className="w-24 px-1 py-0.5 text-xs font-mono rounded text-right" style={inlineInput} title="Valor de la cuenta cuando se hizo este trade" /></Td>
        <Td className="text-right">
          <div className="flex justify-end gap-1">
            <button onClick={save} className="p-1.5 rounded" style={{ color: 'var(--profit)' }}><Save size={13} /></button>
            <button onClick={onCancel} className="p-1.5 rounded" style={{ color: 'var(--text-faint)' }}><X size={13} /></button>
          </div>
        </Td>
      </tr>
      {/* Second row inside the edit slot — tz selector + helper text */}
      <tr style={{ background: 'rgba(255,255,255,0.03)' }}>
        <Td colSpan={9}>
          <div className="flex flex-wrap items-center gap-3 text-xs" style={{ color: 'var(--text-dim)' }}>
            <span className="flex items-center gap-1.5">
              <Globe size={12} style={{ color: 'var(--text-faint)' }} />
              <span>Timezone original:</span>
            </span>
            <select
              value={f.tz}
              onChange={e => onTzChange(Number(e.target.value))}
              className="px-2 py-1 rounded text-xs font-mono"
              style={inlineInput}
              title="Cambiar la timezone reajusta los horarios mostrados sin alterar el momento absoluto."
            >
              {TZ_PRESETS.some(p => p.v === Number(f.tz)) ? null : (
                <option value={f.tz}>{offsetLabel(f.tz)}</option>
              )}
              {TZ_PRESETS.map(p => (
                <option key={p.v} value={p.v}>{p.l}</option>
              ))}
            </select>
            <span style={{ color: 'var(--text-faint)' }}>· cambiar la TZ ajusta lo que ves, no el momento real guardado</span>
          </div>
        </Td>
      </tr>
    </>
  );
}
const inlineInput = { background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text)', outline: 'none' };

// ---------- Add tab ----------
function AddTab({ onAdd, defaultTimezone = 0 }) {
  const [mode, setMode] = useState('manual');
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <ModeBtn active={mode === 'manual'} onClick={() => setMode('manual')} icon={Pencil} label="Carga manual" />
        <ModeBtn active={mode === 'excel'} onClick={() => setMode('excel')} icon={FileSpreadsheet} label="Desde Excel / CSV" />
      </div>
      {mode === 'manual' && <ManualForm onAdd={onAdd} defaultTimezone={defaultTimezone} />}
      {mode === 'excel' && <ExcelImporter onAdd={onAdd} defaultTimezone={defaultTimezone} />}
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

function ManualForm({ onAdd, defaultTimezone = 0 }) {
  // Per-operation timezone (independent of the global default after the form mounts)
  const [tz, setTz] = useState(defaultTimezone);
  const defaultDate = useMemo(() => nowTzLocalInput(tz), [tz]);

  const [f, setF] = useState({
    openDate: defaultDate,
    closeDate: defaultDate,
    pair: 'EURUSD',
    type: 'buy',
    lots: '0.10',
    pnl: '',
    accountValue: '',
    notes: ''
  });

  // When tz changes, reinterpret the displayed dates so the chosen moment stays the same
  // *unless* the user hasn't typed yet (still using the default "now"), in which case
  // we just refresh "now" in the new tz.
  useEffect(() => {
    setF(prev => {
      const isDefaultOpen = prev.openDate === defaultDate;
      const isDefaultClose = prev.closeDate === defaultDate;
      const newDefault = nowTzLocalInput(tz);
      return {
        ...prev,
        openDate: isDefaultOpen ? newDefault : prev.openDate,
        closeDate: isDefaultClose ? newDefault : prev.closeDate,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tz]);

  const submit = (e) => {
    e.preventDefault();
    if (!f.pair || f.pnl === '' || !f.lots || !f.accountValue) return;
    onAdd([{
      openDate: tzLocalToUTC(f.openDate, tz),
      closeDate: tzLocalToUTC(f.closeDate, tz),
      pair: normalizePair(f.pair),
      type: f.type,
      lots: Number(f.lots),
      pnl: Number(f.pnl),
      accountValue: Number(f.accountValue),
      tz: Number(tz),
      notes: f.notes
    }]);
    setF({ ...f, pnl: '', notes: '' });
  };

  const previewPct = (Number(f.accountValue) > 0 && f.pnl !== '')
    ? (Number(f.pnl) || 0) / Number(f.accountValue) * 100
    : null;

  const gmt = offsetLabel(tz);

  return (
    <Panel
      title="Nueva operación"
      subtitle={`Cargá los horarios tal como aparecen en MT5. Esta operación se guarda con su propio timezone (${gmt}) y valor de cuenta para que los % se calculen bien aunque uses cuentas distintas.`}
    >
      <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
        {/* Timezone selector — per operation */}
        <div className="md:col-span-2">
          <Field label={`Timezone de carga · esta operación (${gmt})`}>
            <div className="flex flex-wrap gap-1.5">
              {TZ_PRESETS.some(p => p.v === Number(tz)) ? null : (
                <button type="button" onClick={() => {}} className="px-2.5 py-1.5 rounded text-[11px] font-mono"
                  style={{ background: 'var(--accent)', color: '#0a0a0c', border: '1px solid var(--accent)' }}>
                  {offsetLabel(tz)} (custom)
                </button>
              )}
              {TZ_PRESETS.map(p => (
                <button
                  key={p.v}
                  type="button"
                  onClick={() => setTz(p.v)}
                  className="px-2.5 py-1.5 rounded text-[11px]"
                  style={{
                    background: Number(tz) === p.v ? 'var(--accent)' : 'var(--surface-2)',
                    color: Number(tz) === p.v ? '#0a0a0c' : 'var(--text-dim)',
                    border: '1px solid var(--border)',
                    fontFamily: Number(tz) === p.v ? 'JetBrains Mono, monospace' : 'inherit',
                    fontWeight: Number(tz) === p.v ? 600 : 400,
                  }}
                >
                  {p.l}
                </button>
              ))}
            </div>
            <div className="mt-1.5 text-[11px]" style={{ color: 'var(--text-faint)' }}>
              Por defecto: {offsetLabel(defaultTimezone)} (configurable en Ajustes). Cada operación guarda su TZ.
            </div>
          </Field>
        </div>

        <Field label={`Apertura · hora ${gmt}`}>
          <input type="datetime-local" required value={f.openDate} onChange={e => setF({ ...f, openDate: e.target.value })} style={inputStyle} className="w-full px-3 py-2 rounded-md font-mono text-sm" />
        </Field>
        <Field label={`Cierre · hora ${gmt}`}>
          <input type="datetime-local" required value={f.closeDate} onChange={e => setF({ ...f, closeDate: e.target.value })} style={inputStyle} className="w-full px-3 py-2 rounded-md font-mono text-sm" />
        </Field>
        <Field label="Par">
          <input type="text" required list="common-pairs" value={f.pair} onChange={e => setF({ ...f, pair: e.target.value })} placeholder="EURUSD, XAUUSD, BTCUSD..." style={inputStyle} className="w-full px-3 py-2 rounded-md font-mono text-sm uppercase" />
          <datalist id="common-pairs">
            {COMMON_PAIRS.map(p => <option key={p} value={p} />)}
          </datalist>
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
        <Field label="Valor de la cuenta">
          <div className="relative">
            <input type="number" step="1" min="0" required value={f.accountValue} onChange={e => setF({ ...f, accountValue: e.target.value })} placeholder="ej: 5000 (para una cuenta de $5K)" style={inputStyle} className="w-full px-3 py-2 rounded-md font-mono text-sm" />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs" style={{ color: 'var(--text-faint)' }}>USD</span>
          </div>
          <div className="mt-1 text-[11px]" style={{ color: 'var(--text-faint)' }}>
            Capital de la cuenta donde se hizo este trade. Se usa para calcular el %.
          </div>
        </Field>
        <Field label="Resultado en %">
          <div
            className="w-full px-3 py-2 rounded-md font-mono text-sm flex items-center justify-between"
            style={{
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              color: previewPct === null ? 'var(--text-faint)' : (previewPct >= 0 ? 'var(--profit)' : 'var(--loss)'),
              minHeight: 38
            }}
          >
            <span style={{ fontWeight: 600 }}>
              {previewPct === null ? '—' : fmtPct(previewPct)}
            </span>
            {previewPct !== null && (
              <span className="text-[10px]" style={{ color: 'var(--text-faint)' }}>
                {fmtMoney(Number(f.pnl) || 0)} ÷ {fmtMoney(Number(f.accountValue) || 0)}
              </span>
            )}
          </div>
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

// ---------- Excel helpers ----------
// Column order used for both export and import. Keeping it stable ensures
// that an exported file can be re-imported without mapping issues.
const EXCEL_COLUMNS = [
  { key: 'openDate',     header: 'Apertura'         },
  { key: 'closeDate',    header: 'Cierre'           },
  { key: 'pair',         header: 'Par'              },
  { key: 'type',         header: 'Tipo'             },
  { key: 'lots',         header: 'Lotes'            },
  { key: 'pnl',          header: 'PnL'              },
  { key: 'accountValue', header: 'Valor Cuenta'     },
  { key: 'tz',           header: 'Timezone (GMT)'   },
  { key: 'notes',        header: 'Notas'            },
];

// Export every trade to an .xlsx file. Dates are written in each trade's own timezone,
// matching what the user originally entered (so the round-trip is lossless).
const exportToExcel = (trades, defaultTimezone = 0, filename = null) => {
  const rows = trades.map(t => {
    const tz = tradeTz(t, defaultTimezone);
    return {
      'Apertura':       utcToTzLocalInput(t.openDate,  tz).replace('T', ' '),
      'Cierre':         utcToTzLocalInput(t.closeDate, tz).replace('T', ' '),
      'Par':            t.pair || '',
      'Tipo':           t.type === 'sell' ? 'sell' : 'buy',
      'Lotes':          Number(t.lots) || 0,
      'PnL':            Number(t.pnl)  || 0,
      'Valor Cuenta':   tradeAccountValue(t),
      'Timezone (GMT)': tz,
      'Notas':          t.notes || '',
    };
  });

  const ws = XLSX.utils.json_to_sheet(rows, { header: EXCEL_COLUMNS.map(c => c.header) });

  // Nice column widths (matches header order)
  ws['!cols'] = [
    { wch: 18 }, { wch: 18 }, { wch: 10 }, { wch: 8 },
    { wch: 8 },  { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 40 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Operaciones');

  const name = filename || `trading-journal-${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, name);
};

// Parse one raw row (already in the shape {header: value}) into a trade object
// in the editable format used by ExcelImporter.
const parseExcelRow = (row, defaultTimezone = 0) => {
  // Header aliases so the import is tolerant to minor spelling variants
  const get = (aliases) => {
    for (const a of aliases) {
      for (const k of Object.keys(row)) {
        if (k.toLowerCase().trim() === a.toLowerCase().trim()) return row[k];
      }
    }
    return undefined;
  };

  const rawOpen     = get(['Apertura', 'Apertura (broker)', 'Open', 'Open Time', 'Fecha apertura']);
  const rawClose    = get(['Cierre',   'Cierre (broker)',   'Close', 'Close Time', 'Fecha cierre']);
  const rawPair     = get(['Par', 'Symbol', 'Pair', 'Instrumento']);
  const rawType     = get(['Tipo', 'Type', 'Direction']);
  const rawLots     = get(['Lotes', 'Lots', 'Volumen', 'Volume', 'Size']);
  const rawPnl      = get(['PnL', 'Profit', 'P/L', 'Net', 'Resultado']);
  const rawAccount  = get(['Valor Cuenta', 'Account', 'Account Value', 'Capital', 'Cuenta']);
  const rawTz       = get(['Timezone (GMT)', 'Timezone', 'TZ', 'GMT', 'Offset']);
  const rawNotes    = get(['Notas', 'Notes', 'Comentario', 'Comment']);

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

  // Parse a tz value that might be a number, "GMT+3", "+3", "3", etc.
  const normalizeTz = (v) => {
    if (v == null || v === '') return defaultTimezone;
    if (typeof v === 'number') return v;
    const s = String(v).trim().toUpperCase().replace('GMT', '').replace('UTC', '').replace(/^\+/, '');
    const n = Number(s);
    return Number.isFinite(n) ? n : defaultTimezone;
  };

  const typeNorm = String(rawType || '').toLowerCase().trim();
  const type = (typeNorm.startsWith('s') || typeNorm === 'sell' || typeNorm === 'venta') ? 'sell' : 'buy';

  return {
    _openLocal:   normalizeDate(rawOpen),
    _closeLocal:  normalizeDate(rawClose),
    pair:         String(rawPair || '').toUpperCase().trim(),
    type,
    lots:         String(Number(rawLots) || 0),
    pnl:          String(Number(rawPnl)  || 0),
    accountValue: String(Number(rawAccount) || DEFAULT_ACCOUNT_VALUE),
    tz:           String(normalizeTz(rawTz)),
    notes:        String(rawNotes || ''),
  };
};

// ---------- Excel importer component ----------
function ExcelImporter({ onAdd, defaultTimezone = 0 }) {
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
        .map(r => parseExcelRow(r, defaultTimezone))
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
    const local = nowTzLocalInput(defaultTimezone);
    setRows(rs => [...rs, {
      _openLocal: local, _closeLocal: local,
      pair: 'EURUSD', type: 'buy',
      lots: '0.10', pnl: '0',
      accountValue: String(DEFAULT_ACCOUNT_VALUE),
      tz: String(defaultTimezone),
      notes: ''
    }]);
  };

  const confirm = () => {
    if (!rows?.length) return;
    const trades = rows.map(r => {
      const tz = Number(r.tz) || 0;
      return {
        openDate:     tzLocalToUTC(r._openLocal,  tz),
        closeDate:    tzLocalToUTC(r._closeLocal, tz),
        pair:         normalizePair(r.pair),
        type:         r.type === 'sell' ? 'sell' : 'buy',
        lots:         Number(r.lots) || 0,
        pnl:          Number(r.pnl)  || 0,
        accountValue: Number(r.accountValue) || DEFAULT_ACCOUNT_VALUE,
        tz:           tz,
        notes:        r.notes || '',
      };
    }).filter(t => t.pair);
    onAdd(trades);
    reset();
  };

  const reset = () => {
    setRows(null); setFileName(null); setError(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const downloadTemplate = () => {
    const sampleTz = Number(defaultTimezone) || 0;
    const nowIso = new Date().toISOString();
    const template = [
      { openDate: nowIso, closeDate: nowIso, pair: 'EURUSD', type: 'buy',  lots: 0.10, pnl:  25.30, accountValue: 5000,  tz: sampleTz, notes: 'Ejemplo: setup en zona M' },
      { openDate: nowIso, closeDate: nowIso, pair: 'GBPUSD', type: 'sell', lots: 0.20, pnl: -12.40, accountValue: 10000, tz: sampleTz, notes: '' },
    ];
    exportToExcel(template, sampleTz, 'trading-journal-plantilla.xlsx');
  };

  return (
    <Panel
      title="Importar desde Excel / CSV"
      subtitle={`Subí un .xlsx o .csv con tus operaciones. Por defecto se asume timezone ${offsetLabel(defaultTimezone)}, pero cada fila puede traer su propia TZ y valor de cuenta.`}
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
            <span>¿No sabés qué columnas usar? Descargá la plantilla con ejemplos:</span>
            <button onClick={downloadTemplate} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs" style={{ background: 'var(--glass-bg)', border: '1px solid var(--glass-border)', color: 'var(--text)' }}>
              <Download size={12} /> Plantilla
            </button>
          </div>

          <div className="rounded-md p-3 text-xs" style={{ background: 'rgba(212,175,55,0.06)', border: '1px solid rgba(212,175,55,0.18)', color: 'var(--text-dim)' }}>
            <div className="font-medium mb-1" style={{ color: 'var(--accent)' }}>Columnas reconocidas</div>
            <div className="font-mono text-[11px]">
              Apertura · Cierre · Par · Tipo · Lotes · PnL · Valor Cuenta · Timezone (GMT) · Notas
            </div>
            <div className="mt-1.5">
              <strong style={{ color: 'var(--text-dim)' }}>Valor Cuenta</strong> y <strong style={{ color: 'var(--text-dim)' }}>Timezone (GMT)</strong> son opcionales: si faltan se usa{' '}
              <span className="font-mono">{fmtMoney(DEFAULT_ACCOUNT_VALUE)}</span> y{' '}
              <span className="font-mono">{offsetLabel(defaultTimezone)}</span>.
            </div>
            <div className="mt-1.5">También acepta variantes en inglés: Open / Close / Symbol / Type / Volume / Profit / Account / TZ.</div>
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
              <table className="w-full text-xs" style={{ minWidth: 1080 }}>
                <thead>
                  <tr style={{ background: 'rgba(255,255,255,0.03)' }}>
                    <Th>Apertura</Th>
                    <Th>Cierre</Th>
                    <Th>Par</Th>
                    <Th>Tipo</Th>
                    <Th className="text-right">Lotes</Th>
                    <Th className="text-right">PnL</Th>
                    <Th className="text-right">Valor cuenta</Th>
                    <Th>TZ</Th>
                    <Th className="text-right">%</Th>
                    <Th></Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => {
                    const av = Number(row.accountValue);
                    const pnl = Number(row.pnl);
                    const pct = (av > 0) ? (pnl / av * 100) : 0;
                    return (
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
                        <Td className="text-right"><input type="number" step="0.01" value={row.pnl} onChange={e => update(i, 'pnl', e.target.value)} className="px-1 py-0.5 text-xs font-mono rounded text-right" style={{ ...inlineInput, width: 80, color: pnl >= 0 ? 'var(--profit)' : 'var(--loss)' }} /></Td>
                        <Td className="text-right"><input type="number" step="1" min="0" value={row.accountValue} onChange={e => update(i, 'accountValue', e.target.value)} className="px-1 py-0.5 text-xs font-mono rounded text-right" style={{ ...inlineInput, width: 96 }} /></Td>
                        <Td>
                          <select value={row.tz} onChange={e => update(i, 'tz', e.target.value)} className="px-1 py-0.5 text-xs rounded font-mono" style={{ ...inlineInput, width: 72 }}>
                            {TZ_PRESETS.some(p => String(p.v) === String(row.tz)) ? null : (
                              <option value={row.tz}>{offsetLabel(row.tz)}</option>
                            )}
                            {TZ_PRESETS.map(p => (
                              <option key={p.v} value={p.v}>{offsetLabel(p.v)}</option>
                            ))}
                          </select>
                        </Td>
                        <Td className="text-right">
                          <span className="font-mono text-xs font-semibold" style={{ color: pct >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                            {av > 0 ? fmtPct(pct) : '—'}
                          </span>
                        </Td>
                        <Td className="text-right">
                          <button onClick={() => remove(i)} className="p-1.5 rounded hover:opacity-80" style={{ color: 'var(--loss)' }} title="Eliminar fila">
                            <Trash2 size={13} />
                          </button>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-3 py-2 flex items-center justify-between gap-3" style={{ borderTop: '1px solid var(--border)', background: 'rgba(255,255,255,0.02)' }}>
              <button onClick={addRow} className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md" style={{ background: 'var(--glass-bg)', border: '1px solid var(--glass-border)', color: 'var(--text-dim)' }}>
                <Plus size={12} strokeWidth={2.5} /> Agregar fila
              </button>
              <div className="flex items-center gap-3 text-xs font-mono">
                <span style={{ color: 'var(--text-dim)' }}>{rows.length} ops</span>
                <span>·</span>
                <span style={{ color: 'var(--text-dim)' }}>total $:</span>
                <span className="font-semibold" style={{ color: rows.reduce((s, r) => s + (Number(r.pnl) || 0), 0) >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                  {fmtMoney(rows.reduce((s, r) => s + (Number(r.pnl) || 0), 0))}
                </span>
                <span>·</span>
                <span style={{ color: 'var(--text-dim)' }}>total %:</span>
                <span className="font-semibold" style={{
                  color: rows.reduce((s, r) => {
                    const av = Number(r.accountValue); const pnl = Number(r.pnl) || 0;
                    return s + (av > 0 ? pnl / av * 100 : 0);
                  }, 0) >= 0 ? 'var(--profit)' : 'var(--loss)'
                }}>
                  {fmtPct(rows.reduce((s, r) => {
                    const av = Number(r.accountValue); const pnl = Number(r.pnl) || 0;
                    return s + (av > 0 ? pnl / av * 100 : 0);
                  }, 0))}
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

    // by hour (local browser hour) — accumulates both pct and pnl
    const byHour = Array.from({ length: 24 }, (_, h) => ({ hour: h, pct: 0, pnl: 0, count: 0, wins: 0 }));
    // by day-of-week, Monday-first (0=Mon..6=Sun)
    const byDow = Array.from({ length: 7 }, (_, i) => ({ dow: i, pct: 0, pnl: 0, count: 0, wins: 0 }));
    // heat[dow][hour]
    const heat = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ pct: 0, pnl: 0, count: 0, wins: 0 })));

    // first trade of local day
    const byDay = {};
    trades.forEach(t => {
      const k = dayKey(t.openDate);
      if (!byDay[k] || new Date(t.openDate) < new Date(byDay[k].openDate)) {
        byDay[k] = t;
      }
    });
    const firsts = Object.values(byDay);
    const firstPct = firsts.reduce((s, t) => s + pctOf(t), 0);
    const firstPnl = firsts.reduce((s, t) => s + (Number(t.pnl) || 0), 0);
    const firstWins = firsts.filter(t => Number(t.pnl) > 0).length;

    let totalHold = 0;
    let holdCount = 0;

    trades.forEach(t => {
      const open = new Date(t.openDate);
      const close = new Date(t.closeDate);
      const pnl = Number(t.pnl) || 0;
      const pct = pctOf(t);
      const isWin = pnl > 0 ? 1 : 0;
      const h = open.getHours();
      const dow = jsDayToMonFirst(open.getDay());

      byHour[h].pct += pct; byHour[h].pnl += pnl; byHour[h].count += 1; byHour[h].wins += isWin;
      byDow[dow].pct += pct; byDow[dow].pnl += pnl; byDow[dow].count += 1; byDow[dow].wins += isWin;
      heat[dow][h].pct += pct; heat[dow][h].pnl += pnl; heat[dow][h].count += 1; heat[dow][h].wins += isWin;

      const hold = close - open;
      if (hold > 0) { totalHold += hold; holdCount += 1; }
    });

    const activeHours = byHour.filter(x => x.count > 0);
    // "Best/worst" rank by % since cross-account comparisons need normalised returns.
    const bestHour = activeHours.reduce((b, x) => !b || x.pct > b.pct ? x : b, null);
    const worstHour = activeHours.reduce((w, x) => !w || x.pct < w.pct ? x : w, null);

    const activeDow = byDow.filter(x => x.count > 0);
    const bestDow = activeDow.reduce((b, x) => !b || x.pct > b.pct ? x : b, null);
    const worstDow = activeDow.reduce((w, x) => !w || x.pct < w.pct ? x : w, null);

    const heatMaxAbs = Math.max(0.01, ...heat.flat().map(c => Math.abs(c.pct)));

    return {
      byHour, byDow, heat, heatMaxAbs,
      bestHour, worstHour, bestDow, worstDow,
      firstAvgPct: firsts.length ? firstPct / firsts.length : 0,
      firstAvgPnl: firsts.length ? firstPnl / firsts.length : 0,
      firstWr: firsts.length ? (firstWins / firsts.length) * 100 : 0,
      firstTotalPct: firstPct, firstCount: firsts.length,
      avgHold: holdCount ? totalHold / holdCount : 0
    };
  }, [trades]);

  if (!m) return null;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 mt-2 mb-1">
        <Clock size={16} style={{ color: 'var(--accent)' }} />
        <h2 className="font-display text-xl" style={{ color: 'var(--text)' }}>Análisis temporal</h2>
        <span className="text-xs" style={{ color: 'var(--text-dim)' }}>· horas en tu zona local · ranking por %</span>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <TimeCard
          label="Mejor hora"
          icon={Sun}
          value={m.bestHour ? `${pad2(m.bestHour.hour)}:00` : '—'}
          sub={m.bestHour ? `${fmtPct(m.bestHour.pct)} · ${fmtMoney(m.bestHour.pnl, cur)}` : ''}
          tone="pos"
        />
        <TimeCard
          label="Peor hora"
          icon={Moon}
          value={m.worstHour ? `${pad2(m.worstHour.hour)}:00` : '—'}
          sub={m.worstHour ? `${fmtPct(m.worstHour.pct)} · ${fmtMoney(m.worstHour.pnl, cur)}` : ''}
          tone="neg"
        />
        <TimeCard
          label="Mejor día"
          icon={CalendarIcon}
          value={m.bestDow ? DOW_LABELS_SHORT[m.bestDow.dow] : '—'}
          sub={m.bestDow ? `${fmtPct(m.bestDow.pct)} · ${fmtMoney(m.bestDow.pnl, cur)}` : ''}
          tone="pos"
        />
        <TimeCard
          label="Peor día"
          icon={CalendarIcon}
          value={m.worstDow ? DOW_LABELS_SHORT[m.worstDow.dow] : '—'}
          sub={m.worstDow ? `${fmtPct(m.worstDow.pct)} · ${fmtMoney(m.worstDow.pnl, cur)}` : ''}
          tone="neg"
        />
        <TimeCard
          label="1er trade del día"
          icon={Target}
          value={fmtPct(m.firstAvgPct)}
          sub={`${m.firstWr.toFixed(0)}% wr · ${m.firstCount} días · ${fmtMoney(m.firstAvgPnl, cur)} avg`}
          tone={m.firstAvgPct >= 0 ? 'pos' : 'neg'}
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
        {/* Day of week bars — % */}
        <Panel title="Rendimiento por día de la semana" subtitle="% acumulado según día (apertura, hora local)">
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={m.byDow.map(d => ({ ...d, name: DOW_LABELS_SHORT[d.dow] }))} margin={{ top: 10, right: 8, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.35} />
                <XAxis dataKey="name" stroke="var(--text-faint)" tick={{ fill: 'var(--text-faint)', fontSize: 11, fontFamily: 'JetBrains Mono' }} />
                <YAxis stroke="var(--text-faint)" tick={{ fill: 'var(--text-faint)', fontSize: 11, fontFamily: 'JetBrains Mono' }} width={55} tickFormatter={(v) => v.toFixed(1) + '%'} />
                <Tooltip content={<DowTip cur={cur} />} />
                <Bar dataKey="pct" radius={[4, 4, 0, 0]}>
                  {m.byDow.map((d, i) => (
                    <Cell key={i} fill={d.pct >= 0 ? 'var(--profit)' : 'var(--loss)'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        {/* Hour of day bars — % */}
        <Panel title="Rendimiento por hora del día" subtitle="% acumulado por hora de apertura (local)">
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
                <YAxis stroke="var(--text-faint)" tick={{ fill: 'var(--text-faint)', fontSize: 11, fontFamily: 'JetBrains Mono' }} width={55} tickFormatter={(v) => v.toFixed(1) + '%'} />
                <Tooltip content={<HourTip cur={cur} />} />
                <Bar dataKey="pct" radius={[3, 3, 0, 0]}>
                  {m.byHour.map((d, i) => (
                    <Cell key={i} fill={d.count === 0 ? 'var(--surface-2)' : (d.pct >= 0 ? 'var(--profit)' : 'var(--loss)')} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Heatmap — intensity by % */}
      <Panel title="Mapa de calor · día × hora" subtitle="Intensidad según % acumulado en esa franja. Pasá el mouse para ver detalle.">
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
                  const intensity = has ? Math.min(1, Math.abs(cell.pct) / m.heatMaxAbs) : 0;
                  const bg = has
                    ? (cell.pct >= 0
                      ? `rgba(74, 222, 128, ${0.18 + intensity * 0.6})`
                      : `rgba(248, 113, 113, ${0.18 + intensity * 0.6})`)
                    : 'var(--surface-2)';
                  const tooltip = has
                    ? `${DOW_LABELS_SHORT[dow]} ${pad2(h)}:00 · ${fmtPct(cell.pct)} (${fmtMoney(cell.pnl, cur)}) · ${cell.count} op${cell.count !== 1 ? 's' : ''} · ${((cell.wins / cell.count) * 100).toFixed(0)}% wr`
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
                <span>% negativo</span>
              </div>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 rounded-sm" style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }} />
                <span>Sin datos</span>
              </div>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 rounded-sm" style={{ background: 'rgba(74,222,128,0.7)' }} />
                <span>% positivo</span>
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
      <div style={{ color: p.pct >= 0 ? 'var(--profit)' : 'var(--loss)' }}>{fmtPct(p.pct)}</div>
      <div style={{ color: 'var(--text-faint)' }}>{fmtMoney(p.pnl, cur)}</div>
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
      <div style={{ color: p.pct >= 0 ? 'var(--profit)' : 'var(--loss)' }}>{fmtPct(p.pct)}</div>
      <div style={{ color: 'var(--text-faint)' }}>{fmtMoney(p.pnl, cur)}</div>
      <div style={{ color: 'var(--text-dim)' }}>{p.count} ops · {wr}% wr</div>
    </div>
  );
}

// ---------- Calendar ----------
function CalendarView({ data }) {
  const [cursor, setCursor] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState(null);

  const cur = data.settings.currency;

  const byDay = useMemo(() => {
    const m = {};
    data.trades.forEach(t => {
      const k = dayKey(t.closeDate);
      if (!m[k]) m[k] = { pct: 0, pnl: 0, count: 0, trades: [] };
      m[k].pct += pctOf(t);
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

  const monthEntries = Object.entries(byDay)
    .filter(([k]) => k.startsWith(`${year}-${String(month + 1).padStart(2, '0')}`));
  const monthPct = monthEntries.reduce((s, [, v]) => s + v.pct, 0);
  const monthPnl = monthEntries.reduce((s, [, v]) => s + v.pnl, 0);
  const monthCount = monthEntries.reduce((s, [, v]) => s + v.count, 0);

  const prev = () => setCursor(new Date(year, month - 1, 1));
  const next = () => setCursor(new Date(year, month + 1, 1));

  // Intensity is driven by % (the cross-account-comparable metric).
  const maxAbsPct = Math.max(0.01, ...Object.values(byDay).map(v => Math.abs(v.pct)));

  const monthName = cursor.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  const weekDays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

  return (
    <div className="space-y-4">
      <Panel>
        <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
          <div>
            <h2 className="font-display text-xl capitalize leading-tight" style={{ color: 'var(--text)' }}>{monthName}</h2>
            <p className="text-xs mt-1 font-mono flex flex-wrap items-center gap-x-2" style={{ color: 'var(--text-dim)' }}>
              <span className="font-semibold" style={{ color: monthPct >= 0 ? 'var(--profit)' : 'var(--loss)' }}>{fmtPct(monthPct)}</span>
              <span style={{ color: 'var(--text-faint)' }}>·</span>
              <span style={{ color: monthPnl >= 0 ? 'var(--profit)' : 'var(--loss)' }}>{fmtMoney(monthPnl, cur)}</span>
              <span style={{ color: 'var(--text-faint)' }}>·</span>
              <span>{monthCount} ops</span>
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
            const intensity = info ? Math.min(1, Math.abs(info.pct) / maxAbsPct) : 0;
            const bg = info
              ? (info.pct >= 0
                ? `rgba(74, 222, 128, ${0.12 + intensity * 0.45})`
                : `rgba(248, 113, 113, ${0.12 + intensity * 0.45})`)
              : 'var(--surface)';
            const tooltip = info
              ? `${k} · ${fmtPct(info.pct)} · ${fmtMoney(info.pnl, cur)} · ${info.count} op${info.count !== 1 ? 's' : ''}`
              : '';
            return (
              <button
                key={i}
                onClick={() => info && setSelectedDay(k === selectedDay ? null : k)}
                title={tooltip}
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
                    <div className="font-mono text-[10px] leading-none font-semibold" style={{ color: info.pct >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                      {fmtPctCompact(info.pct)}
                    </div>
                    <div className="text-[9px] mt-0.5 font-mono" style={{ color: 'var(--text-faint)' }}>
                      {info.count} op{info.count !== 1 ? 's' : ''}
                    </div>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </Panel>

      {selectedDay && byDay[selectedDay] && (
        <Panel
          title={new Date(selectedDay + 'T00:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}
          subtitle={
            <span>
              {byDay[selectedDay].count} operaciones ·{' '}
              <span style={{ color: byDay[selectedDay].pct >= 0 ? 'var(--profit)' : 'var(--loss)', fontWeight: 600 }}>
                {fmtPct(byDay[selectedDay].pct)}
              </span>{' '}
              · {fmtMoney(byDay[selectedDay].pnl, cur)}
            </span>
          }
          action={<button onClick={() => setSelectedDay(null)} className="p-1" style={{ color: 'var(--text-faint)' }}><X size={16} /></button>}
        >
          <div className="space-y-1.5">
            {byDay[selectedDay].trades
              .sort((a, b) => new Date(a.closeDate) - new Date(b.closeDate))
              .map(t => {
                const p = pctOf(t);
                return (
                  <div key={t.id} className="flex items-center gap-3 py-2 px-3 rounded-md" style={{ background: 'var(--bg)' }}>
                    <span className="font-mono text-xs" style={{ color: 'var(--text-dim)' }}>{fmtTime(t.closeDate)}</span>
                    <span className="font-mono text-sm font-medium flex-1" style={{ color: 'var(--text)' }}>{t.pair}</span>
                    <span className="text-[10px] uppercase font-semibold" style={{ color: t.type === 'buy' ? 'var(--profit)' : 'var(--loss)' }}>{t.type}</span>
                    <span className="font-mono text-xs" style={{ color: 'var(--text-dim)' }}>{Number(t.lots).toFixed(2)} lot</span>
                    <span className="font-mono text-xs w-20 text-right" style={{ color: 'var(--text-faint)' }}>
                      {fmtMoney(t.pnl, cur)}
                    </span>
                    <span className="font-mono text-sm font-semibold w-20 text-right" style={{ color: p >= 0 ? 'var(--profit)' : 'var(--loss)' }}>
                      {fmtPct(p)}
                    </span>
                  </div>
                );
              })}
          </div>
        </Panel>
      )}
    </div>
  );
}

// ---------- Settings ----------
function Settings({ data, onUpdate, onClear, onNormalizePairs }) {
  const [tz, setTz] = useState(data.settings.defaultTimezone ?? 0);
  const dirtyPairs = useMemo(
    () => data.trades.filter(t => normalizePair(t.pair) !== t.pair).length,
    [data.trades]
  );

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `forex-journal-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const localOffsetH = -new Date().getTimezoneOffset() / 60;
  const currentSaved = data.settings.defaultTimezone ?? 0;
  const isDirty = Number(tz) !== Number(currentSaved);

  return (
    <div className="space-y-4 max-w-2xl">
      <Panel
        title="Timezone por defecto"
        subtitle={`Tu hora local: ${offsetLabel(localOffsetH)}. Esta es la TZ que se asume al cargar nuevas operaciones — cada operación queda con su propia TZ guardada, así que cambiar este valor más adelante NO afecta los trades existentes.`}
      >
        <div className="flex flex-col sm:flex-row gap-2 mt-2">
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <Globe size={14} style={{ color: 'var(--text-dim)' }} />
              <span className="font-mono text-sm" style={{ color: 'var(--text)' }}>{offsetLabel(tz)}</span>
              {isDirty && (
                <span className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'rgba(212,175,55,0.12)', color: 'var(--accent)', border: '1px solid rgba(212,175,55,0.25)' }}>
                  cambios sin guardar
                </span>
              )}
            </div>
            <input
              type="range" min="-12" max="14" step="1"
              value={tz} onChange={e => setTz(Number(e.target.value))}
              className="w-full mt-2"
              style={{ accentColor: 'var(--accent)' }}
            />
            <div className="flex flex-wrap gap-1.5 mt-3">
              {TZ_PRESETS.map(p => (
                <button
                  key={p.v}
                  onClick={() => setTz(p.v)}
                  className="px-2 py-1 rounded text-[11px]"
                  style={{
                    background: Number(tz) === p.v ? 'var(--accent)' : 'var(--surface-2)',
                    color: Number(tz) === p.v ? '#0a0a0c' : 'var(--text-dim)',
                    border: '1px solid var(--border)',
                    fontWeight: Number(tz) === p.v ? 600 : 400,
                  }}
                >
                  {p.l}
                </button>
              ))}
            </div>
          </div>
          <button onClick={() => onUpdate({ defaultTimezone: Number(tz) })} className="px-4 py-2 rounded-md text-sm font-medium self-start" style={{ background: 'var(--accent)', color: '#0a0a0c' }}>
            Guardar
          </button>
        </div>
        <div className="mt-3 p-2.5 rounded-md text-xs flex items-start gap-2" style={{ background: 'rgba(212,175,55,0.08)', border: '1px solid rgba(212,175,55,0.2)', color: 'var(--text-dim)' }}>
          <AlertCircle size={13} className="flex-shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
          <div>
            Cada operación se guarda con su propio timezone (elegible al cargarla). Esta config es solo el valor que aparece preseleccionado en formularios e importadores nuevos.
          </div>
        </div>
      </Panel>

      <Panel title="Cómo funcionan los porcentajes" subtitle="Por qué el % es la métrica primaria">
        <div className="text-xs space-y-2" style={{ color: 'var(--text-dim)', lineHeight: 1.6 }}>
          <p>
            Cada trade carga su propio <strong style={{ color: 'var(--text)' }}>valor de cuenta</strong> — el capital que tenías cuando lo operaste.
            El % de la operación es <span className="font-mono" style={{ color: 'var(--text)' }}>pnl ÷ valor_cuenta × 100</span>.
          </p>
          <p>
            Esto te permite comparar rendimiento entre cuentas de distinto tamaño (un $25 en una cuenta de $5K es 0.50%, mientras que el mismo $25 en una de $50K es 0.05%).
            Las métricas agregadas (PnL Total, Mensual, Drawdown, Best/Worst, etc.) usan esta normalización.
          </p>
          <p>
            <strong style={{ color: 'var(--text)' }}>Importante:</strong> si modificás el valor de cuenta de operaciones pasadas, los % se recalculan retroactivamente.
          </p>
        </div>
      </Panel>

      <Panel title="Datos" subtitle={`${data.trades.length} operaciones sincronizadas en la nube`}>
        <div className="flex flex-col sm:flex-row flex-wrap gap-2 mt-1">
          <button
            onClick={() => exportToExcel(data.trades, data.settings.defaultTimezone ?? 0)}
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
          El Excel exportado conserva el TZ y valor de cuenta de cada operación, así que podés editarlo en una hoja de cálculo y reimportarlo sin perder esa información.
        </div>
      </Panel>

      <Panel
        title="Normalizar pares"
        subtitle="Unifica el formato de los símbolos para que el mismo instrumento no se divida en dos por typo (ej. EUR/USD + EURUSD, o EURUSD.r)."
      >
        {dirtyPairs > 0 ? (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 mt-1">
            <button
              onClick={onNormalizePairs}
              className="flex items-center justify-center gap-2 px-4 py-2 rounded-md text-sm font-medium self-start"
              style={{ background: 'var(--accent)', color: '#0a0a0c' }}
            >
              <Save size={14} /> Normalizar {dirtyPairs} par{dirtyPairs === 1 ? '' : 'es'}
            </button>
            <span className="text-xs" style={{ color: 'var(--text-dim)' }}>
              {dirtyPairs} operaci{dirtyPairs === 1 ? 'ón tiene' : 'ones tienen'} un par con formato no estándar.
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm mt-1" style={{ color: 'var(--profit)' }}>
            <CheckCircle2 size={15} /> Todos los pares ya están normalizados.
          </div>
        )}
      </Panel>
    </div>
  );
}

// ---------- Setup notice (missing Supabase env) ----------
function SupabaseSetupNotice() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center p-6" style={styles.app}>
      <style>{GLOBAL_CSS}</style>
      <div className="glass-panel rounded-xl p-8 max-w-lg w-full" style={{ borderStyle: 'dashed' }}>
        <div className="flex items-center gap-2 mb-3">
          <AlertCircle size={18} style={{ color: 'var(--accent)' }} />
          <span className="font-display text-lg" style={{ color: 'var(--text)' }}>Falta configurar Supabase</span>
        </div>
        <p className="text-sm mb-3" style={{ color: 'var(--text-dim)', lineHeight: 1.6 }}>
          Creá un archivo <span className="font-mono" style={{ color: 'var(--text)' }}>.env.local</span> en la raíz del proyecto con tus credenciales:
        </p>
        <pre className="rounded-md p-3 text-xs font-mono overflow-x-auto" style={{ background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text)' }}>
{`VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
VITE_SUPABASE_ANON_KEY=TU-ANON-KEY`}
        </pre>
        <p className="text-xs mt-3" style={{ color: 'var(--text-faint)', lineHeight: 1.6 }}>
          Las sacás de tu proyecto en Supabase → Settings → API. Después reiniciá el servidor de desarrollo (Vite lee las variables al arrancar).
        </p>
      </div>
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
    info:    { bg: 'rgba(255,255,255,0.06)', border: 'rgba(255,255,255,0.1)', text: 'var(--text)' },
    error:   { bg: 'rgba(248,113,113,0.12)', border: 'rgba(248,113,113,0.35)', text: 'var(--loss)' }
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

// GLOBAL_CSS is imported from src/lib/styles.js
