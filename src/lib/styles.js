export const GLOBAL_CSS = `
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
