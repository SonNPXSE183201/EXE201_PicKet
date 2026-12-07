-- Gemini key and model chosen by admins (rotate without SSH or a redeploy).
-- The key lives only in Supabase Vault; this table keeps its Vault id, the last
-- four characters and who rotated it. Browsers never receive the key: admins
-- write it through the Dart API (which checks it with Google first) and only
-- service_role workers read it back through ai_provider_runtime().
-- Vault is referenced inside plpgsql bodies only, so the migration also applies
-- where the extension is missing (PGlite tests stub it).

create table public.ai_provider_settings(
  provider text primary key check (provider in ('gemini')),
  model text not null check (model in ('gemini-2.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite')),
  secret_id uuid,
  key_hint text check (key_hint ~ '^[A-Za-z0-9_-]{4}$'),
  revision integer not null default 1,
  rotated_by uuid references auth.users on delete set null,
  rotated_at timestamptz,
  updated_by uuid references auth.users on delete set null,
  updated_at timestamptz not null default now(),
  check ((secret_id is null) = (key_hint is null))
);
insert into public.ai_provider_settings(provider, model) values ('gemini', 'gemini-3.5-flash-lite');

create table public.ai_provider_settings_audit(
  id bigint generated always as identity primary key,
  provider text not null,
  actor uuid references auth.users on delete set null,
  before_value jsonb not null,
  after_value jsonb not null,
  reason text not null,
  created_at timestamptz not null default now()
);
alter table public.ai_provider_settings enable row level security;
alter table public.ai_provider_settings_audit enable row level security;
revoke all on public.ai_provider_settings, public.ai_provider_settings_audit from anon, authenticated;

insert into public.permission_catalog values ('ai.keys.manage', 'Quản lý khoá và model AI') on conflict do nothing;

create function public.ai_provider_settings_get() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform picket_private.permission_require('ai.keys.manage');
  return jsonb_build_object(
    'settings', (select jsonb_build_object('provider', provider, 'model', model, 'hasKey', secret_id is not null,
        'keyHint', key_hint, 'rotatedAt', rotated_at, 'revision', revision, 'updatedAt', updated_at)
      from public.ai_provider_settings where provider = 'gemini'),
    'models', '["gemini-2.5-flash-lite","gemini-3.1-flash-lite","gemini-3.5-flash-lite"]'::jsonb,
    'history', coalesce((select jsonb_agg(h) from (
      select before_value as "before", after_value as "after", reason, created_at as "createdAt"
      from public.ai_provider_settings_audit where provider = 'gemini' order by id desc limit 20) h), '[]'::jsonb));
end$$;

-- p_key null keeps the current key (model-only change). MFA is required.
create function public.ai_provider_settings_save(p_model text, p_key text, p_revision integer, p_reason text) returns jsonb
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
  if p_key is not null and p_key !~ '^[A-Za-z0-9_-]{30,200}$' then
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

-- Workers only: the decrypted key and model, or null key when none is stored
-- yet (workers then keep their GEMINI_API_KEY / GEMINI_MODEL environment).
create function public.ai_provider_runtime(p_provider text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.ai_provider_settings; k text;
begin
  select * into s from public.ai_provider_settings where provider = p_provider;
  if not found then raise exception 'Unknown provider' using errcode = '22023'; end if;
  if s.secret_id is not null then
    select decrypted_secret into k from vault.decrypted_secrets where id = s.secret_id;
  end if;
  return jsonb_build_object('model', s.model, 'key', k, 'revision', s.revision);
end$$;

revoke all on function public.ai_provider_settings_get(), public.ai_provider_settings_save(text, text, integer, text),
  public.ai_provider_runtime(text) from public, anon, authenticated;
grant execute on function public.ai_provider_settings_get(), public.ai_provider_settings_save(text, text, integer, text) to authenticated;
grant execute on function public.ai_provider_runtime(text) to service_role;
