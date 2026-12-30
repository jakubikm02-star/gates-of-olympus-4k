-- VERSUS tokeny podľa spadnutých Predpisov (ULT-207).
-- Každý spadnutý Predpis = nezávislý hod 50 %, teda priemerne 1 token na 2 Predpisy.
-- Najviac 20 hodov na volanie (väčší drop klient rozdelí), ochranný strop 500 hodov za hodinu.
-- Zostatky a cena vstupu sa nemenia.

create or replace function public.versus_token_roll(p_id text, p_source text, p_rolls int default 1)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  w public.versus_wallets%rowtype;
  chance double precision;
  per_hour int;
  used int;
  k int;
  won int := 0;
begin
  if p_source in ('ticket', 'katv', 'zasah', 'zvratene') then
    -- Starý klient: pôvodné zdroje už tokeny nedávajú.
    return public.versus_wallet_json(public.versus_wallet_lock(p_id)) || jsonb_build_object('got', 0);
  end if;
  select c, l into chance, per_hour from (values
    ('predpis', 0.50::double precision, 500)
  ) t(s, c, l) where s = p_source;
  if chance is null then raise exception 'bad source'; end if;
  w := public.versus_wallet_lock(p_id);
  select coalesce(sum(rolls), 0) into used from public.versus_token_rolls
    where player_id = p_id and source = p_source and created_at > now() - interval '1 hour';
  k := least(20, greatest(0, coalesce(p_rolls, 1)), greatest(0, per_hour - used));
  if k > 0 and w.tokens < 10 then
    for i in 1..k loop
      if random() < chance then won := won + 1; end if;
    end loop;
    won := least(won, 10 - w.tokens);
    insert into public.versus_token_rolls (player_id, source, rolls, got) values (p_id, p_source, k, won);
    if won > 0 then
      update public.versus_wallets set tokens = tokens + won, updated_at = now() where player_id = p_id returning * into w;
    end if;
    delete from public.versus_token_rolls where player_id = p_id and created_at < now() - interval '7 days';
  end if;
  return public.versus_wallet_json(w) || jsonb_build_object('got', won);
end;
$$;

revoke all on function public.versus_token_roll(text, text, int) from public;
grant execute on function public.versus_token_roll(text, text, int) to anon, authenticated;
