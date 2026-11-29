begin;
-- Landing upload rows tick their own feed section (no throttle), so each step reaches the page.
insert into public.landing_apk_releases(id, declared_bytes, storage_path, part_count)
values ('ed000000-0000-4000-8000-000000000001', 10, 'uploads/ed000000-0000-4000-8000-000000000001.apk', 1);
do $$begin
 if not exists(select 1 from picket_private.admin_realtime_ticks where section='landing_releases') then raise exception 'landing upload did not tick the feed'; end if;
end$$;
-- A later statement (next worker step) ticks again despite the earlier one.
update picket_private.admin_realtime_ticks set sent_at=now()-interval '1 millisecond' where section='landing_releases';
do $$declare before timestamptz; after timestamptz;begin
 select sent_at into before from picket_private.admin_realtime_ticks where section='landing_releases';
 update public.landing_apk_releases set notes='x' where id='ed000000-0000-4000-8000-000000000001';
 select sent_at into after from picket_private.admin_realtime_ticks where section='landing_releases';
 if after<=before then raise exception 'landing feed throttled'; end if;
end$$;
-- Permission-only admins (no staff role) may join the feed; ordinary users may not.
insert into auth.users(id,email,email_confirmed_at) values
 ('ed000000-0000-4000-8000-000000000002','landing-publisher@example.test',now()),
 ('ed000000-0000-4000-8000-000000000003','landing-user@example.test',now());
insert into public.user_permissions(user_id,permission,allowed) values('ed000000-0000-4000-8000-000000000002','release.landing.publish',true);
select set_config('request.jwt.claim.sub','ed000000-0000-4000-8000-000000000002',true);
set local role authenticated;
do $$begin if not public.admin_feed_member() then raise exception 'permission-only admin cannot join the feed'; end if; end$$;
reset role;
select set_config('request.jwt.claim.sub','ed000000-0000-4000-8000-000000000003',true);
set local role authenticated;
do $$begin if public.admin_feed_member() then raise exception 'ordinary user joined the admin feed'; end if; end$$;
reset role;
rollback;
