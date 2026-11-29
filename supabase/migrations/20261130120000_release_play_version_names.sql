-- Play readback stored "0.0.0" for Google Play · Production. Root cause: the version name was taken
-- only from the START of the Play release name (`^(\d+\.\d+\.\d+)`), but production releases are
-- named "41 (1.4.2)" (code first) while the testing tracks use "1.4.2 (41)". The x.y.z is now taken
-- from anywhere in the name (or from `versionName` sent by the admin worker); when a name has no
-- x.y.z at all, the name already known for the same versionCode on another channel is reused.
-- A conflicting readback also repairs a previously stored "0.0.0". Existing rows are corrected below.

create or replace function picket_private.release_version_name(p_row jsonb) returns text
language sql stable set search_path = '' as $$
  select coalesce(
    case when coalesce(p_row->>'versionName', '') ~ '^\d{1,4}\.\d{1,4}\.\d{1,4}$' then p_row->>'versionName' end,
    substring(coalesce(p_row->>'name', '') from '(\d{1,4}\.\d{1,4}\.\d{1,4})'),
    (select a.version_name from public.app_releases a
      where a.version_code = case when (p_row->>'versionCode') ~ '^\d{1,10}$' then (p_row->>'versionCode')::int end
        and a.version_name <> '0.0.0'
      order by a.updated_at desc limit 1),
    '0.0.0')
$$;
revoke all on function picket_private.release_version_name(jsonb) from public, anon, authenticated;

-- Same as 20261114090000 except the Play branch: robust version name and repair of "0.0.0".
create or replace function public.release_readback(p_rows jsonb,p_source text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb; v public.app_releases; n int:=0; mismatches jsonb:='[]'; v_code int;begin
 if p_source not in('play_api','landing_probe') or jsonb_typeof(p_rows)<>'array' then raise exception 'Invalid readback' using errcode='22023';end if;
 for r in select * from jsonb_array_elements(p_rows) loop
  if p_source='play_api' then
   if (r->>'channel') not in('play_internal','play_alpha','play_beta','play_production') then raise exception 'Invalid track' using errcode='22023';end if;
   insert into public.app_releases as a(channel,version_name,version_code,status,rollout_percent,released_at,verified_at,verified_by,evidence)
   values(r->>'channel',picket_private.release_version_name(r),(r->>'versionCode')::int,
    case r->>'status' when 'completed' then 'live' when 'inProgress' then 'live' when 'halted' then 'halted' else 'draft' end,
    case when r->>'userFraction' is null then 100 else round((r->>'userFraction')::numeric*100,2) end,now(),now(),'play_api',
    jsonb_build_object('playStatus',r->>'status','name',r->>'name'))
   on conflict(channel,version_code) do update set status=excluded.status,rollout_percent=excluded.rollout_percent,verified_at=now(),verified_by='play_api',
    version_name=case when a.version_name='0.0.0' then excluded.version_name else a.version_name end,
    evidence=a.evidence||excluded.evidence,updated_at=now()
   where a.status is distinct from excluded.status or a.rollout_percent is distinct from excluded.rollout_percent or a.verified_at<now()-interval '1 hour'
     or (a.version_name='0.0.0' and excluded.version_name<>'0.0.0')
   returning * into v;
   if v.id is not null then
    insert into public.release_audit(release_id,source,after_value,reason) values(v.id,p_source,to_jsonb(v),'Play readback');
    n:=n+1; v:=null;
   end if;
  else
   select * into v from public.app_releases where channel='landing' and status='live';
   v_code:=case when (r->>'versionCode') ~ '^\d{1,10}$' then (r->>'versionCode')::int end;
   if v.id is not null and v.version_code=v_code and v.sha256 is not distinct from r->>'sha256' and v.bytes is not distinct from (r->>'bytes')::bigint then
    update public.app_releases set verified_at=now(),verified_by='landing_probe' where id=v.id; n:=n+1;
   elsif v_code is not null and (v.id is null or v_code>v.version_code)
     and coalesce(r->>'version','') ~ '^\d+\.\d+\.\d+$'
     and coalesce(r->>'sha256','') ~ '^[a-f0-9]{64}$'
     and coalesce(r->>'bytes','') ~ '^\d{1,12}$'
     and coalesce(r->>'filename','') ~ '^[a-z0-9][a-z0-9.-]*\.apk$' and r->>'filename' !~ '\.\.'
     and coalesce(r->>'abi','') in('arm64-v8a','universal')
     and coalesce(r->>'minSdk','') ~ '^\d{2}$'
     and coalesce(r->>'packageName','com.picket.mobile')='com.picket.mobile' then
    insert into public.app_releases as a(channel,version_name,version_code,status,rollout_percent,sha256,bytes,filename,abi,min_sdk,
      min_supported_code,released_at,verified_at,verified_by,evidence)
    values('landing',r->>'version',v_code,'live',100,r->>'sha256',(r->>'bytes')::bigint,r->>'filename',r->>'abi',(r->>'minSdk')::int,
      case when (r->>'minSupportedVersionCode') ~ '^\d{1,10}$' and (r->>'minSupportedVersionCode')::int<=v_code then (r->>'minSupportedVersionCode')::int end,
      coalesce((r->>'publishedAt')::date::timestamptz,now()),now(),'landing_probe',jsonb_build_object('source','release.json'))
    on conflict(channel,version_code) do update set status='live',version_name=excluded.version_name,sha256=excluded.sha256,bytes=excluded.bytes,
      filename=excluded.filename,abi=excluded.abi,min_sdk=excluded.min_sdk,verified_at=now(),verified_by='landing_probe',
      evidence=a.evidence||excluded.evidence,revision=a.revision+1,updated_at=now()
    returning * into v;
    insert into public.release_audit(release_id,source,after_value,reason) values(v.id,p_source,to_jsonb(v),'Landing readback: new build published');
    n:=n+1;
   else
    mismatches:=mismatches||jsonb_build_array(jsonb_build_object('expected',jsonb_build_object('versionCode',v.version_code,'sha256',v.sha256),'observed',r));
   end if;
  end if;
 end loop;
 return jsonb_build_object('updated',n,'mismatches',mismatches);
end$$;
revoke all on function public.release_readback(jsonb,text) from public,anon,authenticated;
grant execute on function public.release_readback(jsonb,text) to service_role;

-- Repair rows already stored as "0.0.0": from the Play name kept in evidence, else from the same
-- versionCode on another channel. Rows that cannot be derived stay as they are (and are audited).
do $$
declare r public.app_releases; v_name text;
begin
  for r in select * from public.app_releases where version_name = '0.0.0' loop
    v_name := picket_private.release_version_name(jsonb_build_object('name', r.evidence->>'name', 'versionCode', r.version_code));
    if v_name <> '0.0.0' then
      update public.app_releases set version_name = v_name, revision = revision + 1, updated_at = now() where id = r.id;
      insert into public.release_audit(release_id, source, before_value, after_value, reason)
      values (r.id, 'migration', jsonb_build_object('versionName', r.version_name), jsonb_build_object('versionName', v_name),
        'Sửa tên phiên bản 0.0.0 từ tên bản phát hành Play');
    end if;
  end loop;
end$$;
