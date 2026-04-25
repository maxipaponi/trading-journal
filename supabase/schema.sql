-- =============================================================
-- Trading Journal — Supabase Schema
-- Ejecutar en el SQL Editor de Supabase (Settings → SQL Editor)
-- =============================================================

-- -------------------------------------------------------
-- 1. TABLA: trades
-- -------------------------------------------------------
create table if not exists public.trades (
  id            text        primary key,          -- mismo uid() que usaba localStorage
  user_id       uuid        not null references auth.users(id) on delete cascade,
  open_date     timestamptz,
  close_date    timestamptz,
  pair          text        not null default '',
  type          text        not null default 'buy'
                            check (type in ('buy', 'sell')),
  lots          numeric(12,4) not null default 0,
  pnl           numeric(12,2) not null default 0,
  account_value numeric(12,2) not null default 10000,
  tz            numeric(4,1) not null default 0,  -- offset en horas, ej. -3, 3, 8
  notes         text        not null default '',
  created_at    timestamptz not null default now()
);

-- índices para las queries más comunes
create index if not exists trades_user_id_idx        on public.trades (user_id);
create index if not exists trades_open_date_idx      on public.trades (user_id, open_date desc);
create index if not exists trades_close_date_idx     on public.trades (user_id, close_date desc);

-- -------------------------------------------------------
-- 2. TABLA: settings
-- -------------------------------------------------------
create table if not exists public.settings (
  user_id           uuid        primary key references auth.users(id) on delete cascade,
  currency          text        not null default 'USD',
  default_timezone  numeric(4,1) not null default 0,
  updated_at        timestamptz not null default now()
);

-- -------------------------------------------------------
-- 3. ROW LEVEL SECURITY
-- -------------------------------------------------------
alter table public.trades   enable row level security;
alter table public.settings enable row level security;

-- trades: cada user solo ve / modifica sus propios registros
create policy "trades: own rows"
  on public.trades
  for all
  using  (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- settings: cada user solo ve / modifica sus propias settings
create policy "settings: own row"
  on public.settings
  for all
  using  (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- -------------------------------------------------------
-- 4. TRIGGER: actualiza updated_at en settings automáticamente
-- -------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace trigger settings_updated_at
  before update on public.settings
  for each row
  execute function public.set_updated_at();

-- -------------------------------------------------------
-- 5. FUNCIÓN HELPER: upsert de settings al registrarse
--    Se llama desde el cliente justo después del signup.
-- -------------------------------------------------------
create or replace function public.create_default_settings()
returns void
language plpgsql
security definer          -- corre con permisos del owner, no del usuario
set search_path = public
as $$
begin
  insert into public.settings (user_id, currency, default_timezone)
  values (auth.uid(), 'USD', 0)
  on conflict (user_id) do nothing;
end;
$$;
