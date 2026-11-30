-- One rule for "which plan does this account have", whatever channel sold it.
--
-- Google Play rows used to count only when re-verified with Google in the last
-- 24 hours. Only the Play build re-verifies, so a Play subscriber lost the plan
-- after a day in the PayOS APK and on the web, the admin list showed them as
-- Free, and the "paid plan already active" guard let them pay a second time via
-- PayOS. A Play row now counts until the expiry Google gave us: renewals,
-- cancellations and refunds reach play_purchases through the RTDN function
-- (play-notifications) and every in-app verification.
--
-- active_plan_sources lists each live plan with its channel; the admin user
-- list shows the best one (plan) and filters on it. The user list pages by 10.

create or replace view picket_private.active_plan_sources as
 select user_id,tier,'google_play'::text as source,expires_at from public.play_purchases
  where active and expires_at>now() and user_id is not null
 union all
 select user_id,tier,'payos',expires_at from public.payment_entitlement_grants
  where starts_at<=now() and expires_at>now() and revoked_at is null and user_id is not null
 union all
 select user_id,tier,'manual',expires_at from public.plan_grants where expires_at>now();
revoke all on picket_private.active_plan_sources from public,anon,authenticated;

create or replace function public.current_plan() returns text language sql stable security definer set search_path='' as $$
 select coalesce((select tier from(
 select tier from public.play_purchases where user_id=auth.uid() and active and expires_at>now() 
 union all select tier from public.plan_grants where user_id=auth.uid() and expires_at>now()
 union all select tier from public.payment_entitlement_grants where user_id=auth.uid() and starts_at<=now() and expires_at>now() and revoked_at is null
 )p where public.is_account_active() order by case tier when 'pro' then 2 else 1 end desc limit 1),'free')
$$;

create or replace function picket_private.admin_user_filter(p_user auth.users,p_filters jsonb)returns boolean
language plpgsql stable security definer set search_path=''as $$
declare v_tier text;v_effective text;begin
 v_tier:=coalesce(p_filters->>'tier','');
 if v_tier not in('','free','plus','pro')or length(coalesce(p_filters->>'version',''))>40 then raise exception 'Invalid user filter'using errcode='22023';end if;
 if coalesce(p_filters->>'createdFrom','')<>''and p_user.created_at<((p_filters->>'createdFrom')::date::timestamp at time zone 'Asia/Ho_Chi_Minh')then return false;end if;
 if coalesce(p_filters->>'createdTo','')<>''and p_user.created_at>=(((p_filters->>'createdTo')::date+1)::timestamp at time zone 'Asia/Ho_Chi_Minh')then return false;end if;
 if coalesce(p_filters->>'version','')<>''and coalesce((select version from public.admin_user_activity where user_id=p_user.id),'')<>p_filters->>'version'then return false;end if;
 if v_tier<>''then
  select tier into v_effective from picket_private.active_plan_sources where user_id=p_user.id order by case tier when'pro'then 2 else 1 end desc limit 1;
  if coalesce(v_effective,'free')<>v_tier then return false;end if;
 end if;
 return true;
end $$;

create or replace function public.billing_plan_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
begin
 if not (picket_private.has_permission('billing.read') or picket_private.has_permission('revenue.read')) then
  raise exception 'Administrative permission required' using errcode='42501';
 end if;
 return (
  with active as (
   select user_id,tier,'google_play'::text as source from public.play_purchases
    where active and expires_at>now() 
   union all select user_id,tier,'manual' from public.plan_grants where expires_at>now()
   union all select user_id,tier,'payos' from public.payment_entitlement_grants
    where starts_at<=now() and expires_at>now() and revoked_at is null
  ), best as (
   select user_id,case when bool_or(tier='pro') then 'pro' else 'plus' end as tier from active where user_id is not null group by user_id
  )
  select jsonb_build_object(
   'plus',coalesce((select count(*) from best where tier='plus'),0),
   'pro',coalesce((select count(*) from best where tier='pro'),0),
   'bySource',coalesce((select jsonb_agg(x order by x.source,x.tier) from(
     select source,tier,count(distinct user_id) as users from active group by source,tier)x),'[]'::jsonb)
  )
 );
end$$;

create or replace function public.payment_receive(p_data jsonb,p_account text) returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.billing_orders; total bigint; payment_time timestamptz; ref text;begin
 -- Called only by server after cryptographic signature verification.
 select * into o from public.billing_orders where order_code=(p_data->>'orderCode')::bigint for update;
 if not found then return jsonb_build_object('ignored',true);end if;
 ref:=p_data->>'reference';
 if p_data->>'code' is distinct from '00' or p_data->>'currency' is distinct from 'VND' or p_data->>'accountNumber' is distinct from p_account or coalesce(p_account,'')='' or o.payment_link_id is null or p_data->>'paymentLinkId' is distinct from o.payment_link_id or ref is null or length(ref) not between 1 and 200 or p_data->>'amount' is null or (p_data->>'amount')::bigint<=0 then raise exception 'Payment mismatch' using errcode='22023';end if;
 payment_time:=case when p_data->>'transactionDateTime' ~ '(Z|[+-][0-9]{2}:[0-9]{2})$' then (p_data->>'transactionDateTime')::timestamptz else (p_data->>'transactionDateTime')::timestamp at time zone 'Asia/Ho_Chi_Minh' end;
 if payment_time is null then raise exception 'Missing payment time' using errcode='22023';end if;
 if exists(select 1 from public.payment_transactions where reference=ref and(order_id<>o.id or amount<>(p_data->>'amount')::bigint)) then raise exception 'Reference collision' using errcode='23514';end if;
 insert into public.payment_transactions(order_id,reference,amount,currency,paid_at) values(o.id,ref,(p_data->>'amount')::bigint,'VND',payment_time) on conflict(reference) do nothing;
 if not found then return jsonb_build_object('duplicate',true);end if;
 insert into public.payment_events(order_id,event_type,details) values(o.id,'payment_received',jsonb_build_object('reference',ref,'amount',(p_data->>'amount')::bigint,'lateAfterExpiry',payment_time>o.expires_at,'statusBefore',o.status));
 select sum(amount) into total from public.payment_transactions where order_id=o.id;
 -- Money that really arrived for the exact price is honoured even when it
 -- lands just after expiry or a cancel. Partial/excess payments and a second
 -- payment while a plan is already active stay visible for manual review.
 if total=o.amount and o.status in('pending','expired','cancelled') and o.user_id is not null then
  perform pg_advisory_xact_lock(hashtextextended(o.user_id::text,0));
  if exists(select 1 from public.play_purchases where user_id=o.user_id and active and expires_at>now() ) or exists(select 1 from public.plan_grants where user_id=o.user_id and expires_at>now()) or exists(select 1 from public.payment_entitlement_grants where user_id=o.user_id and expires_at>now() and revoked_at is null) then
   update public.billing_orders set status='review' where id=o.id;
  else
   insert into public.payment_entitlement_grants values(o.id,o.user_id,o.tier,now(),now()+make_interval(months=>o.months),null) on conflict(order_id) do nothing;
   update public.billing_orders set status='paid' where id=o.id;
   insert into public.payment_events(order_id,event_type) values(o.id,'entitlement_granted');
  end if;
 elsif o.status<>'paid' or total<>o.amount then update public.billing_orders set status='review' where id=o.id;
 end if;
 return jsonb_build_object('accepted',true);
end$$;

create or replace function picket_private.admin_portal(p_section text,p_filters jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' set work_mem='16MB' as $$
declare v_page integer:=coalesce((p_filters->>'page')::integer,0);
 v_days integer:=coalesce((p_filters->>'days')::integer,30);
 v_since timestamptz; v_result jsonb; v_search text:=lower(trim(coalesce(p_filters->>'search','')));
 v_status text:=coalesce(p_filters->>'status',''); v_kind text;
begin
 perform picket_private.admin_require(p_section);
 if v_page<0 or v_page>10000 or v_days not in (7,30,90) or length(v_search)>160 or jsonb_typeof(p_filters)<>'object' then
  raise exception 'Invalid filters' using errcode='22023'; end if;
 v_since:=(date_trunc('day',now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh')-(v_days-1)*interval '1 day';
 if p_section='overview' then
  select jsonb_build_object('totalUsers',(select count(*) from auth.users u where not exists(select 1 from public.staff_members s where s.user_id=u.id)),
   'newUsers',(select count(*) from auth.users u where u.created_at>=v_since and not exists(select 1 from public.staff_members s where s.user_id=u.id)),
   'newUsersPrevious',(select count(*)from auth.users u where u.created_at>=v_since-v_days*interval '1 day'and u.created_at<now()-v_days*interval '1 day'and not exists(select 1 from public.staff_members s where s.user_id=u.id)),
   'health',coalesce((select jsonb_agg(x)from(select distinct on(component)component,status,checked_at from public.admin_health_samples order by component,checked_at desc,id desc)x),'[]'::jsonb),
   'verifiedUsers',(select count(*) from auth.users u where (email_confirmed_at is not null or phone_confirmed_at is not null) and not exists(select 1 from public.staff_members s where s.user_id=u.id)),
   'paidUsers',(select count(distinct user_id) from public.play_purchases where active and expires_at>now() and is_test=false),
   'testUsers',(select count(distinct user_id)from public.play_purchases where active and expires_at>now() and is_test=true),
   'unknownPurchaseUsers',(select count(distinct user_id)from public.play_purchases where active and expires_at>now() and is_test is null),
   'openTickets',(select count(*) from public.admin_tickets where status in ('open','in_progress')),
   'openIncidents',(select count(*) from public.admin_records where kind='incident' and status in ('open','investigating')),
   'dailyUsers',coalesce((select jsonb_agg(x) from(select d.day::date as day,coalesce(g.value,0)as value from generate_series((v_since at time zone 'Asia/Ho_Chi_Minh')::date,(now()at time zone 'Asia/Ho_Chi_Minh')::date,interval '1 day')d(day)left join(select(u.created_at at time zone 'Asia/Ho_Chi_Minh')::date as day,count(*)as value from auth.users u where u.created_at>=v_since and not exists(select 1 from public.staff_members s where s.user_id=u.id)group by 1)g on g.day=d.day::date order by d.day)x),'[]'::jsonb)) into v_result;
 elsif p_section in ('users','user') then
  if coalesce(p_filters->>'sort','newest')not in('newest','oldest','email')then raise exception 'Invalid sort'using errcode='22023';end if;
  select jsonb_build_object('total',count(*),'rows',coalesce(jsonb_agg(x order by case when p_filters->>'sort'='oldest'then x.created_at end asc,case when p_filters->>'sort'='email'then lower(x.email)end asc,case when coalesce(p_filters->>'sort','newest')='newest'then x.created_at end desc,x.id),'[]'::jsonb)) into v_result
  from (select u.id,u.email,u.phone,u.created_at,u.phone_confirmed_at,u.email_confirmed_at,u.last_sign_in_at,u.banned_until,s.role,(select tier from public.payment_entitlement_grants pe where pe.user_id=u.id and pe.starts_at<=now() and pe.expires_at>now() and pe.revoked_at is null order by case tier when 'pro' then 2 else 1 end desc limit 1) as payos_tier,
   (select a.last_seen_at from public.admin_user_activity a where a.user_id=u.id)as last_activity_at,
   (select a.version from public.admin_user_activity a where a.user_id=u.id)as app_version,
   coalesce((select pp.tier from public.play_purchases pp where pp.user_id=u.id and pp.active and pp.expires_at>now()  order by case pp.tier when 'pro' then 2 else 1 end desc limit 1),'free') as play_tier,
   (select jsonb_build_object('tier',pg.tier,'expires_at',pg.expires_at) from public.plan_grants pg where pg.user_id=u.id and pg.expires_at>now()) as grant,
   (select jsonb_build_object('tier',ps.tier,'source',ps.source,'expires_at',ps.expires_at) from picket_private.active_plan_sources ps where ps.user_id=u.id order by case ps.tier when 'pro' then 2 else 1 end desc,ps.expires_at desc limit 1) as plan
   from auth.users u left join public.staff_members s on s.user_id=u.id
   where (case when p_filters ?| array['tier','version','createdFrom','createdTo']then picket_private.admin_user_filter(u,p_filters)else true end)and (v_search='' or strpos(lower(coalesce(u.email,'')),v_search)>0 or strpos(coalesce(u.phone,''),v_search)>0 or u.id::text=v_search)
    and (p_filters->>'userId' is null or u.id=(p_filters->>'userId')::uuid)
    and (v_status='' or (v_status='suspended' and u.banned_until>now()) or (v_status='active' and (u.banned_until is null or u.banned_until<=now())))
   order by case when p_filters->>'sort'='oldest'then u.created_at end asc,case when p_filters->>'sort'='email'then lower(u.email)end asc,case when coalesce(p_filters->>'sort','newest')='newest'then u.created_at end desc,u.id limit 10 offset v_page*10) x;
  -- Total must describe the full filtered result, not just the current page.
  v_result:=jsonb_set(v_result,'{total}',to_jsonb((select count(*) from auth.users u where (case when p_filters ?| array['tier','version','createdFrom','createdTo']then picket_private.admin_user_filter(u,p_filters)else true end)and
   (v_search='' or strpos(lower(coalesce(u.email,'')),v_search)>0 or strpos(coalesce(u.phone,''),v_search)>0 or u.id::text=v_search)
   and(p_filters->>'userId' is null or u.id=(p_filters->>'userId')::uuid)
   and(v_status='' or(v_status='suspended' and u.banned_until>now())or(v_status='active' and(u.banned_until is null or u.banned_until<=now()))))));
 if p_filters->>'userId'is not null then
   v_result:=v_result||jsonb_build_object(
    'timeline',coalesce((select jsonb_agg(x)from(select action,reason,created_at,details from public.admin_audit where target=p_filters->>'userId'order by created_at desc limit 50)x),'[]'::jsonb),
    'tickets',coalesce((select jsonb_agg(x)from(select id,title,status,priority,updated_at from public.admin_tickets where target_user=(p_filters->>'userId')::uuid order by updated_at desc limit 25)x),'[]'::jsonb),
    'quota',coalesce((select jsonb_agg(x)from(select date_trunc('day',created_at)as day,count(*)as attempts,count(*)filter(where success)as successful from public.ocr_events where user_id=(p_filters->>'userId')::uuid and created_at>=v_since group by 1 order by 1 desc)x),'[]'::jsonb));
 end if;
 elsif p_section in ('acquisition','engagement') then
  select jsonb_build_object('events',coalesce((select jsonb_agg(x) from(select (created_at at time zone 'Asia/Ho_Chi_Minh')::date as day,event,channel,count(*) as events,count(distinct session_id) as sessions,count(distinct user_id) as users from public.app_analytics_events where created_at>=v_since and environment='production'and event in('landing_view','apk_click','app_open','first_open') group by 1,2,3 order by 1 desc, 2, 3)x),'[]'::jsonb),
   'metrics',coalesce((select jsonb_agg(x) from(select source,metric,day,sum(value) as value,source_timezone,max(observed_at) as observed_at from public.admin_daily_metrics where day>=v_since::date and environment='production'and source in('google_play_installs','apk_access') group by source,metric,day,source_timezone order by day desc, source, metric)x),'[]'::jsonb),
   'activity',(select jsonb_build_object('dau',count(*) filter(where last_activity>=now()-interval '1 day'),'wau',count(*) filter(where last_activity>=now()-interval '7 days'),'mau',count(*))from(select last_meaningful_at as last_activity from public.admin_user_activity a where last_meaningful_at>=now()-interval '30 days'and not exists(select 1 from public.staff_members s where s.user_id=a.user_id))a),
   'integrations',coalesce((select jsonb_agg(r order by r.updated_at desc) from public.admin_integration_runs r),'[]'::jsonb),
   'firstObservedAt',(select min(created_at) from public.app_analytics_events where environment='production')) into v_result;
 elsif p_section='billing' then
  select jsonb_build_object('rows',coalesce((select jsonb_agg(x) from(select user_id,product_id,tier,expires_at,active,verified_at,is_test,subscription_state,acknowledgement_state,metadata_verified_at from public.play_purchases order by verified_at desc,user_id limit 25 offset v_page*25)x),'[]'::jsonb),'total',(select count(*) from public.play_purchases),
   'grants',coalesce((select jsonb_agg(x) from(select user_id,tier,expires_at,granted_by from public.plan_grants order by expires_at desc limit 25 offset v_page*25)x),'[]'::jsonb)) into v_result;
 elsif p_section='ocr' then
  select jsonb_build_object('rows',coalesce(jsonb_agg(x),'[]'::jsonb)) into v_result from(select (created_at at time zone 'Asia/Ho_Chi_Minh')::date as day,count(*) as scans,count(*) filter(where success) as successful,round(avg(duration_ms)) as average_ms,percentile_disc(0.95) within group(order by duration_ms) as p95_ms from public.ocr_events where created_at>=v_since group by 1 order by 1 desc)x;
 elsif p_section='audit' then
  select jsonb_build_object('rows',coalesce((select jsonb_agg(x) from(select id,actor,action,target,reason,created_at,request_id,details from public.admin_audit where created_at>=v_since and(v_search='' or strpos(lower(action),v_search)>0 or target=v_search) order by id desc limit 25 offset v_page*25)x),'[]'::jsonb),'total',(select count(*) from public.admin_audit where created_at>=v_since and(v_search='' or strpos(lower(action),v_search)>0 or target=v_search))) into v_result;
 elsif p_section='tickets' then
  select jsonb_build_object('rows',coalesce((select jsonb_agg(x) from(select * from public.admin_tickets where(v_status='' or status=v_status)and(v_search='' or strpos(lower(title),v_search)>0) order by updated_at desc,id limit 25 offset v_page*25)x),'[]'::jsonb),'total',(select count(*) from public.admin_tickets where(v_status='' or status=v_status)and(v_search='' or strpos(lower(title),v_search)>0))) into v_result;
 elsif p_section in ('incidents','releases','content') then
  v_kind:=case p_section when 'incidents' then 'incident' when 'releases' then 'release' else 'content' end;
  select jsonb_build_object('rows',coalesce((select jsonb_agg(x) from(select * from public.admin_records where kind=v_kind and(v_status='' or status=v_status)and(v_search='' or strpos(lower(title),v_search)>0) order by updated_at desc,id limit 25 offset v_page*25)x),'[]'::jsonb),'total',(select count(*) from public.admin_records where kind=v_kind and(v_status='' or status=v_status)and(v_search='' or strpos(lower(title),v_search)>0))) into v_result;
 elsif p_section='health' then
  select jsonb_build_object('rows',coalesce((select jsonb_agg(x) from(select distinct on(component) component,status,latency_ms,message,checked_at from public.admin_health_samples order by component,checked_at desc)x),'[]'::jsonb),'history',coalesce((select jsonb_agg(x) from(select component,status,latency_ms,checked_at from public.admin_health_samples where checked_at>now()-interval '1 day' order by checked_at desc limit 300)x),'[]'::jsonb)) into v_result;
 elsif p_section='integrations' then select jsonb_build_object('rows',coalesce(jsonb_agg(r order by r.updated_at desc),'[]'::jsonb)) into v_result from public.admin_integration_runs r;
 elsif p_section='staff' then select jsonb_build_object('rows',coalesce(jsonb_agg(x),'[]'::jsonb)) into v_result from(select s.user_id,s.role,u.email from public.staff_members s join auth.users u on u.id=s.user_id order by s.role,s.user_id)x;
 elsif p_section='settings' then select jsonb_build_object('settings',to_jsonb(s)) into v_result from public.app_settings s where id;
 elsif p_section='partners' then select jsonb_build_object('rows',coalesce(jsonb_agg(x),'[]'::jsonb)) into v_result from(select id,title,body,url,active,starts_at,ends_at,row_version from public.partner_ads order by created_at desc limit 100)x;
 else raise exception 'Unknown administrative section' using errcode='22023';
 end if;
 if p_section='tickets'then v_result:=v_result||jsonb_build_object('comments',coalesce((select jsonb_agg(c)from(select id,ticket_id,author,body,created_at from public.admin_ticket_comments where ticket_id in(select (value->>'id')::uuid from jsonb_array_elements(v_result->'rows'))order by created_at desc limit 200)c),'[]'::jsonb));end if;
 if p_section='content'then v_result:=v_result||jsonb_build_object('lessons',coalesce((select jsonb_agg(x)from(select lesson_id,content_version,published from public.learning_answer_keys order by lesson_id,content_version)x),'[]'::jsonb));end if;
 if p_section='engagement'then
  v_result:=v_result||jsonb_build_object('versions',coalesce((select jsonb_agg(x)from(select version,count(*)as users from(select version from public.admin_user_activity a where last_seen_at>=v_since and version<>''and not exists(select 1 from public.staff_members s where s.user_id=a.user_id))a group by version)x),'[]'::jsonb),
   'retention',coalesce((select jsonb_agg(x)from(select n as day,count(*)filter(where first_day<=(now()at time zone'Asia/Ho_Chi_Minh')::date-n)as eligible,count(*)filter(where first_day<=(now()at time zone'Asia/Ho_Chi_Minh')::date-n and exists(select 1 from public.app_analytics_events e where e.user_id=c.user_id and e.event='meaningful_action'and e.environment='production'and(e.created_at at time zone'Asia/Ho_Chi_Minh')::date=c.first_day+n))as retained from(values(1),(7),(30))d(n)cross join(select user_id,(first_open_at at time zone'Asia/Ho_Chi_Minh')::date as first_day from public.admin_user_activity a where first_open_at>=v_since and not exists(select 1 from public.staff_members s where s.user_id=a.user_id))c group by n order by n)x),'[]'::jsonb),
   'funnel',jsonb_build_object('registered',(select count(*)from auth.users u where created_at>=v_since and not exists(select 1 from public.staff_members s where s.user_id=u.id)),'verified',(select count(*)from auth.users u where created_at>=v_since and (email_confirmed_at is not null or phone_confirmed_at is not null) and not exists(select 1 from public.staff_members s where s.user_id=u.id)),'observedActive',(select count(*)from public.admin_user_activity a where last_meaningful_at>=v_since and not exists(select 1 from public.staff_members s where s.user_id=a.user_id))));
 end if;
 if p_section in('health','ocr')then v_result:=v_result||jsonb_build_object('diagnostics',coalesce((select jsonb_agg(x)from(select metric,day,value,observed_at from public.admin_daily_metrics where source='backend_diagnostics'and day>=v_since::date order by day desc limit 300)x),'[]'::jsonb));end if;
 if p_section='health'then v_result:=v_result||jsonb_build_object('staleMinutes',(select stale_minutes from public.app_settings where id),
 'vitals',coalesce((select jsonb_agg(m)from(select metric,day,value,source_timezone,observed_at from public.admin_daily_metrics where source='google_play_vitals'and day>=v_since::date order by day desc)m),'[]'::jsonb),
 'queue',coalesce((select jsonb_agg(x)from(select'ocr'as queue,status,count(*)as jobs from public.ocr_fallback_jobs group by status union all select'learning'as queue,status,count(*)as jobs from public.learning_ai_jobs group by status)x),'[]'::jsonb),
 'probeSuccess',coalesce((select jsonb_agg(x)from(select component,count(*)as samples,count(*)filter(where status='ok')as successful from public.admin_health_samples where checked_at>now()-interval '1 day'group by component)x),'[]'::jsonb));end if;
 if p_section='billing'and picket_private.has_permission('billing.financial.read')then v_result:=v_result||jsonb_build_object('financialAccess',true,'sales',coalesce((select jsonb_agg(m)from(select day,metric,dimension as currency,value,observed_at from public.admin_daily_metrics where source='google_play_financial'and day>=v_since::date order by day desc)m),'[]'::jsonb));end if;
 return coalesce(v_result,'{}'::jsonb)||jsonb_build_object('asOf',now(),'days',v_days,'page',v_page,'timezone','Asia/Ho_Chi_Minh');
end $$;
