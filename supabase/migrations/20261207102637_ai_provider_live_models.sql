-- 1. Server-side pages for the "Khoá & model AI" change history, like the
--    verification settings card (?ailog= page, 5 rows by default).
-- 2. Any Gemini model id may be stored. The admin list comes live from
--    Google (API ListModels with the stored key) and the API generates a few
--    tokens with the key and model before every save, so retired models are
--    refused there; the database only checks the id shape.
alter table public.ai_provider_settings drop constraint ai_provider_settings_model_check;
alter table public.ai_provider_settings add constraint ai_provider_settings_model_check
  check (model ~ '^gemini-[a-z0-9][a-z0-9.-]{2,60}$');

drop function public.ai_provider_settings_get();
create function public.ai_provider_settings_get(p_history_page integer default 0, p_page_size integer default 5) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_size integer := least(greatest(coalesce(p_page_size, 5), 1), 50);
  v_page integer := greatest(coalesce(p_history_page, 0), 0);
begin
  perform picket_private.permission_require('ai.keys.manage');
  return jsonb_build_object(
    'settings', (select jsonb_build_object('provider', provider, 'model', model, 'hasKey', secret_id is not null,
        'keyHint', key_hint, 'rotatedAt', rotated_at, 'revision', revision, 'updatedAt', updated_at)
      from public.ai_provider_settings where provider = 'gemini'),
    'historyTotal', (select count(*) from public.ai_provider_settings_audit where provider = 'gemini'),
    'historyPage', v_page,
    'historyPageSize', v_size,
    'history', coalesce((select jsonb_agg(h) from (
      select before_value as "before", after_value as "after", reason, created_at as "createdAt"
      from public.ai_provider_settings_audit where provider = 'gemini'
      order by id desc offset v_page * v_size limit v_size) h), '[]'::jsonb));
end$$;
revoke all on function public.ai_provider_settings_get(integer, integer) from public, anon;
grant execute on function public.ai_provider_settings_get(integer, integer) to authenticated;

create or replace function public.ai_provider_settings_save(p_model text, p_key text, p_revision integer, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare prev public.ai_provider_settings; v public.ai_provider_settings; sid uuid;
begin
  perform picket_private.permission_require('ai.keys.manage', true);
  if p_reason is null or length(trim(p_reason)) not between 5 and 500 then
    raise exception 'Reason required' using errcode = '22023';
  end if;
  if p_model is null or p_model !~ '^gemini-[a-z0-9][a-z0-9.-]{2,60}$' then
    raise exception 'Unsupported model' using errcode = '22023';
  end if;
  if p_key is not null and p_key !~ '^[A-Za-z0-9._-]{30,200}$' then
    raise exception 'Invalid key' using errcode = '22023';
  end if;
  select * into prev from public.ai_provider_settings where provider = 'gemini' for update;
  if prev.revision <> p_revision then raise exception 'Settings changed by someone else' using errcode = 'PT409'; end if;
  if p_key is null and prev.model = p_model then raise exception 'Nothing to change' using errcode = '22023'; end if;
  sid := prev.secret_id;
  if p_key is not null then
    if sid is null then
      sid := vault.create_secret(p_key, 'picket_ai_gemini_key', 'Gemini API key used by Picket workers');
    else
      perform vault.update_secret(sid, p_key);
    end if;
  end if;
  update public.ai_provider_settings
    set model = p_model, secret_id = sid,
        key_hint = case when p_key is null then key_hint else right(p_key, 4) end,
        rotated_by = case when p_key is null then rotated_by else auth.uid() end,
        rotated_at = case when p_key is null then rotated_at else now() end,
        revision = revision + 1, updated_by = auth.uid(), updated_at = now()
    where provider = 'gemini' returning * into v;
  insert into public.ai_provider_settings_audit(provider, actor, before_value, after_value, reason)
    values ('gemini', auth.uid(),
      jsonb_build_object('model', prev.model, 'keyHint', prev.key_hint),
      jsonb_build_object('model', v.model, 'keyHint', v.key_hint, 'keyRotated', p_key is not null),
      trim(p_reason));
  return jsonb_build_object('provider', v.provider, 'model', v.model, 'hasKey', v.secret_id is not null, 'keyHint', v.key_hint,
    'rotatedAt', v.rotated_at, 'revision', v.revision, 'updatedAt', v.updated_at);
end$$;
