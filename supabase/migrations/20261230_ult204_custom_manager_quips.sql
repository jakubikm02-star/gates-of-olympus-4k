-- Ovládač 1.4.1 · Úprava iba hlášok vlastného manažéra.
-- Mechanika, šance, Versus, ostatné texty, dizajn a stav ostávajú nezmenené.

create or replace function public.park_admin_mgr_quips(p_token text, p_id text, p_quips jsonb, p_prev jsonb default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $fn$
declare deny jsonb := park_admin.check_token(p_token);
  cur public.mgr_custom;
  q jsonb;
begin
  if deny is not null then return deny; end if;
  if p_id is null or p_id !~ '^cm[a-z0-9]{8,16}$' then raise exception 'bad id'; end if;
  if p_quips is null or jsonb_typeof(p_quips) <> 'array' or jsonb_array_length(p_quips) > 8 then raise exception 'bad quips'; end if;
  if exists (select 1 from jsonb_array_elements(p_quips) e where jsonb_typeof(e) <> 'string') then raise exception 'bad quips'; end if;
  select coalesce(jsonb_agg(s order by i), '[]'::jsonb) into q
  from (select park_admin.mgr_txt(jsonb_build_object('quip', e), 'quip', 90) s, i
        from jsonb_array_elements_text(p_quips) with ordinality x(e, i)) y
  where s <> '';

  select * into cur from public.mgr_custom where id = p_id for update;
  if not found then raise exception 'missing'; end if;
  if p_prev is not null and coalesce(cur.data -> 'quips', '[]'::jsonb) <> p_prev then raise exception 'quips_conflict'; end if;

  update public.mgr_custom
     set data = jsonb_set(data, '{quips}', q, true), updated_at = now()
   where id = p_id;
  perform park_admin.log('mgr_quips', cur.data ->> 'name');
  return park_admin.mgr_all();
end $fn$;

revoke all on function public.park_admin_mgr_quips(text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.park_admin_mgr_quips(text, text, jsonb, jsonb) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
