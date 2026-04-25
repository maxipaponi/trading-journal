import React, { useState } from 'react';
import { TrendingUp, Loader2, AlertCircle, Mail, Lock } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { GLOBAL_CSS } from '../lib/styles';

export default function AuthGate({ onAuth }) {
  const [mode, setMode] = useState('login'); // 'login' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [signupDone, setSignupDone] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    if (mode === 'login') {
      const { data, error: err } = await supabase.auth.signInWithPassword({ email, password });
      if (err) {
        setError(err.message === 'Invalid login credentials'
          ? 'Email o contraseña incorrectos.'
          : err.message);
      } else {
        onAuth(data.user);
      }
    } else {
      const { data, error: err } = await supabase.auth.signUp({ email, password });
      if (err) {
        setError(err.message);
      } else if (data.user && !data.session) {
        // Email confirmation required
        setSignupDone(true);
      } else if (data.user) {
        // Auto-confirmed (e.g. email confirmation disabled in Supabase)
        await supabase.rpc('create_default_settings');
        onAuth(data.user);
      }
    }
    setLoading(false);
  };

  const inputStyle = {
    width: '100%',
    background: 'rgba(255,255,255,0.04)',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: 8,
    padding: '10px 12px 10px 36px',
    color: 'var(--text)',
    fontSize: 14,
    outline: 'none',
    fontFamily: "'Manrope', system-ui, sans-serif",
    transition: 'border-color 0.15s',
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: 'var(--bg)',
      color: 'var(--text)',
      fontFamily: "'Manrope', system-ui, -apple-system, sans-serif",
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '1.5rem',
      position: 'relative',
      overflow: 'hidden',
    }}>
      <style>{GLOBAL_CSS}</style>

      {/* Card */}
      <div className="glass-panel" style={{
        width: '100%',
        maxWidth: 400,
        borderRadius: 20,
        padding: '2.5rem 2rem',
        position: 'relative',
        zIndex: 1,
      }}>
        {/* Brand */}
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div className="glass-logo" style={{
            width: 52, height: 52, borderRadius: 14,
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            marginBottom: '1rem',
          }}>
            <TrendingUp size={22} strokeWidth={2} style={{ color: 'var(--accent)' }} />
          </div>
          <h1 className="font-display" style={{
            fontSize: '1.75rem', color: 'var(--text)',
            letterSpacing: '-0.02em', lineHeight: 1, marginBottom: 6,
          }}>
            Trading<span style={{ color: 'var(--accent)', marginLeft: '0.3ch' }}>Journal</span>
          </h1>
          <p style={{ color: 'var(--text-faint)', fontSize: 12, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            {mode === 'login' ? 'Iniciá sesión para continuar' : 'Creá tu cuenta gratuita'}
          </p>
        </div>

        {signupDone ? (
          <div style={{
            background: 'rgba(74,222,128,0.08)',
            border: '1px solid rgba(74,222,128,0.25)',
            borderRadius: 10,
            padding: '1rem 1.25rem',
            textAlign: 'center',
          }}>
            <p style={{ color: 'var(--profit)', fontSize: 14, lineHeight: 1.6 }}>
              ¡Cuenta creada! Revisá tu email para confirmar la dirección y después iniciá sesión.
            </p>
            <button
              onClick={() => { setSignupDone(false); setMode('login'); }}
              style={{ marginTop: 12, color: 'var(--accent)', fontSize: 13, background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
            >
              Ir a iniciar sesión
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Email */}
            <div style={{ position: 'relative' }}>
              <Mail size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-faint)', pointerEvents: 'none' }} />
              <input
                type="email"
                placeholder="Email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
                style={inputStyle}
                autoComplete="email"
              />
            </div>

            {/* Password */}
            <div style={{ position: 'relative' }}>
              <Lock size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-faint)', pointerEvents: 'none' }} />
              <input
                type="password"
                placeholder="Contraseña"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                minLength={6}
                style={inputStyle}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
            </div>

            {/* Error */}
            {error && (
              <div style={{
                display: 'flex', alignItems: 'flex-start', gap: 8,
                background: 'rgba(248,113,113,0.08)',
                border: '1px solid rgba(248,113,113,0.25)',
                borderRadius: 8, padding: '8px 12px',
              }}>
                <AlertCircle size={14} style={{ color: 'var(--loss)', flexShrink: 0, marginTop: 1 }} />
                <span style={{ color: 'var(--loss)', fontSize: 13 }}>{error}</span>
              </div>
            )}

            {/* Submit */}
            <button
              type="submit"
              disabled={loading}
              style={{
                marginTop: 4,
                padding: '11px 0',
                borderRadius: 10,
                background: loading ? 'rgba(212,175,55,0.5)' : 'var(--accent)',
                color: '#0a0a0c',
                fontWeight: 600,
                fontSize: 14,
                border: 'none',
                cursor: loading ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                fontFamily: "'Manrope', system-ui, sans-serif",
                transition: 'opacity 0.15s',
              }}
            >
              {loading && <Loader2 size={14} className="animate-spin" style={{ animation: 'spin 1s linear infinite' }} />}
              {mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}
            </button>
          </form>
        )}

        {/* Mode toggle */}
        {!signupDone && (
          <p style={{ textAlign: 'center', marginTop: '1.5rem', fontSize: 13, color: 'var(--text-dim)' }}>
            {mode === 'login' ? '¿No tenés cuenta? ' : '¿Ya tenés cuenta? '}
            <button
              onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(''); }}
              style={{ color: 'var(--accent)', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, fontSize: 13 }}
            >
              {mode === 'login' ? 'Registrate' : 'Iniciá sesión'}
            </button>
          </p>
        )}
      </div>

      {/* Spinner keyframe (inline fallback) */}
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
