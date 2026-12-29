-- ULT-184 · Jeden malý riadok s verziami admin nastavení. Hra sa pýta len naň a dáta stiahne,
-- iba keď sa verzia danej časti zmenila. Spúšťače zachytia aj ručné zmeny v SQL editore.

create table if not exists public.live_rev (
  id int primary key default 1 check (id = 1),
  vol bigint not null default 1,
  fade bigint not null default 1,
  cues bigint not null default 1,
  titles bigint not null default 1,
  names bigint not null default 1,
  cfg bigint not null default 1
);
insert into public.live_rev (id) values (1) on conflict do nothing;
alter table public.live_rev enable row level security;
revoke all on public.live_rev from public, anon, authenticated;
grant select on public.live_rev to anon, authenticated;
grant all on public.live_rev to service_role;
drop policy if exists live_rev_read on public.live_rev;
create policy live_rev_read on public.live_rev for select to anon, authenticated using (true);

create or replace function park_admin.bump() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  execute format('update public.live_rev set %1$I = %1$I + 1 where id = 1', tg_argv[0]);
  return null;
end $$;
revoke all on function park_admin.bump() from public, anon, authenticated;

drop trigger if exists live_rev_bump on public.sfx_volume;
create trigger live_rev_bump after insert or update or delete or truncate on public.sfx_volume
  for each statement execute function park_admin.bump('vol');
drop trigger if exists live_rev_bump on public.sfx_fade;
create trigger live_rev_bump after insert or update or delete or truncate on public.sfx_fade
  for each statement execute function park_admin.bump('fade');
drop trigger if exists live_rev_bump on public.sfx_cue;
create trigger live_rev_bump after insert or update or delete or truncate on public.sfx_cue
  for each statement execute function park_admin.bump('cues');
drop trigger if exists live_rev_bump on public.job_title;
create trigger live_rev_bump after insert or update or delete or truncate on public.job_title
  for each statement execute function park_admin.bump('titles');
drop trigger if exists live_rev_bump on public.ticket_name;
create trigger live_rev_bump after insert or update or delete or truncate on public.ticket_name
  for each statement execute function park_admin.bump('names');
drop trigger if exists live_rev_bump on public.game_config;
create trigger live_rev_bump after insert or update or delete or truncate on public.game_config
  for each statement execute function park_admin.bump('cfg');

notify pgrst, 'reload schema';
