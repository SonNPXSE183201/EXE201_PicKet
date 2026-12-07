-- Newer Google API keys look like `AQ.…` and contain dots; accept them.
-- Same function as 20261207091246 apart from the key pattern.
alter table public.ai_provider_settings drop constraint ai_provider_settings_key_hint_check;
alter table public.ai_provider_settings add constraint ai_provider_settings_key_hint_check
  check (key_hint ~ '^[A-Za-z0-9._-]{4}$');

create or replace function public.ai_provider_settings_save(p_model text, p_key text, p_revision integer, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare prev public.ai_provider_settings; v public.ai_provider_settings; sid uuid;
begin
  perform picket_private.permission_require('ai.keys.manage', true);
  if p_reason is null or length(trim(p_reason)) not between 5 and 500 then
    raise exception 'Reason required' using errcode = '22023';
  end if;
  if p_model is null or p_model not in ('gemini-2.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite') then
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
