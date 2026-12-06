-- Bubob Relay v1 — run once in your Supabase project (SQL Editor).
-- Everything stored here is end-to-end encrypted by Bubob; the anon key can
-- only call these two functions and join broadcast channels.

create table if not exists public.bubob_relay_boxes (
  id text primary key check (char_length(id) = 64),
  box text not null check (char_length(box) <= 262144),
  updated_at timestamptz not null default now()
);

alter table public.bubob_relay_boxes enable row level security;
-- No policies on purpose: nobody can read or list the table directly.

create or replace function public.bubob_put(p_id text, p_box text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.bubob_relay_boxes (id, box, updated_at)
  values (p_id, p_box, now())
  on conflict (id) do update set box = excluded.box, updated_at = now();
$$;

create or replace function public.bubob_get(p_id text)
returns table (box text, updated_at timestamptz)
language sql
security definer
stable
set search_path = public
as $$
  select b.box, b.updated_at from public.bubob_relay_boxes b where b.id = p_id;
$$;

revoke all on function public.bubob_put(text, text) from public;
revoke all on function public.bubob_get(text) from public;
grant execute on function public.bubob_put(text, text) to anon, authenticated;
grant execute on function public.bubob_get(text) to anon, authenticated;

-- Optional: forget boxes nobody updated for 30 days (needs the pg_cron extension).
-- select cron.schedule('bubob-relay-sweep', '0 3 * * *',
--   $$delete from public.bubob_relay_boxes where updated_at < now() - interval '30 days'$$);
