begin;
do $$declare m jsonb;begin
 -- Testing tracks: "1.4.2 (41)"; production: "41 (1.4.2)" (code first) must not become 0.0.0.
 m:=public.release_readback('[{"channel":"play_alpha","versionCode":41,"status":"completed","name":"1.4.2 (41)"},
   {"channel":"play_production","versionCode":41,"status":"completed","name":"41 (1.4.2)"},
   {"channel":"play_production","versionCode":38,"status":"completed","name":"38 (1.3.3)"},
   {"channel":"play_internal","versionCode":37,"status":"completed","name":"1.3.2"}]','play_api');
 if (select version_name from public.app_releases where channel='play_production' and version_code=41)<>'1.4.2' then raise exception 'code-first name not parsed';end if;
 if (select version_name from public.app_releases where channel='play_production' and version_code=38)<>'1.3.3' then raise exception 'older production name not parsed';end if;
 -- No x.y.z in the name: reuse the name known for that versionCode on another track.
 m:=public.release_readback('[{"channel":"play_production","versionCode":37,"status":"completed","name":"37"}]','play_api');
 if (select version_name from public.app_releases where channel='play_production' and version_code=37)<>'1.3.2' then raise exception 'fallback name not used';end if;
 -- An explicit versionName from the worker wins.
 m:=public.release_readback('[{"channel":"play_beta","versionCode":36,"status":"completed","name":"weird","versionName":"1.3.1"}]','play_api');
 if (select version_name from public.app_releases where channel='play_beta' and version_code=36)<>'1.3.1' then raise exception 'versionName ignored';end if;
 -- A row already stored as 0.0.0 is repaired by the next readback.
 update public.app_releases set version_name='0.0.0' where channel='play_production' and version_code=41;
 m:=public.release_readback('[{"channel":"play_production","versionCode":41,"status":"completed","name":"41 (1.4.2)"}]','play_api');
 if (m->>'updated')::int<>1 or (select version_name from public.app_releases where channel='play_production' and version_code=41)<>'1.4.2' then raise exception '0.0.0 row not repaired: %',m;end if;
 -- A good name is never overwritten by a worse one.
 m:=public.release_readback('[{"channel":"play_production","versionCode":41,"status":"halted","name":"41"}]','play_api');
 if (select version_name from public.app_releases where channel='play_production' and version_code=41)<>'1.4.2' then raise exception 'good name overwritten';end if;
end$$;
rollback;
