-- Optional mailbox for the budget app. Safe to run in a project you already use:
-- it adds one table and two functions and touches nothing else.
-- Everything stored is encrypted on your phones first. The household code never reaches Supabase.
create table if not exists public.budget_mailbox (
  room text not null check (length(room) = 64),
  device text not null check (length(device) between 8 and 64),
  payload text not null check (length(payload) < 4000000),
  updated_at timestamptz not null default now(),
  primary key (room, device)
);
alter table public.budget_mailbox enable row level security;
revoke all on public.budget_mailbox from anon, authenticated;

create or replace function public.budget_push(p_room text, p_device text, p_payload text)
returns void language sql security definer set search_path = '' as $$
  insert into public.budget_mailbox (room, device, payload, updated_at)
  values (p_room, p_device, p_payload, clock_timestamp())
  on conflict (room, device) do update set payload = excluded.payload, updated_at = excluded.updated_at;
$$;

create or replace function public.budget_pull(p_room text, p_device text, p_seen jsonb default '{}')
returns table (device text, payload text, updated_at text)
language sql stable security definer set search_path = '' as $$
  select m.device, m.payload, m.updated_at::text from public.budget_mailbox m
  where m.room = p_room and m.device <> p_device
    and (p_seen ->> m.device is null or m.updated_at::text <> p_seen ->> m.device);
$$;

revoke all on function public.budget_push(text, text, text) from public;
revoke all on function public.budget_pull(text, text, jsonb) from public;
grant execute on function public.budget_push(text, text, text) to anon, authenticated;
grant execute on function public.budget_pull(text, text, jsonb) to anon, authenticated;
