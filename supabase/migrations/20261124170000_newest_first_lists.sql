-- Show the listed admin histories and feeds newest first, selecting recent rows before limits.
-- Preserve announcement display priority and all existing function behavior except ordering.
-- CREATE OR REPLACE retains existing function ownership, grants, and revokes.

create or replace function public.payment_orders(
 p_id uuid default null,
 p_status text default null,
 p_before timestamptz default null,
 p_before_id uuid default null,
 p_page integer default null,
 p_page_size integer default 50,
 p_search text default null,
 p_from date default null,
 p_to date default null
) returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare v_search text:=lower(trim(coalesce(p_search,'')));
 v_page_size integer:=coalesce(p_page_size,50);
begin
 perform picket_private.permission_require('payments.read');
 if (p_page is not null and (p_page<0 or p_page>10000)) or v_page_size<1 or v_page_size>100 or length(v_search)>160 or (p_from is not null and p_to is not null and p_to<p_from) then
  raise exception 'Invalid payment filters' using errcode='22023';
 end if;
 return jsonb_build_object(
  'orders',coalesce((select jsonb_agg(x) from(
   select o.id,o.user_id,o.order_code,o.sku,o.amount,o.currency,o.status,o.created_at,o.expires_at
   from public.billing_orders o
   where(p_id is null or o.id=p_id)
    and(p_status is null or o.status=p_status)
    and(p_page is not null or p_before is null or o.created_at<p_before or(o.created_at=p_before and p_before_id is not null and o.id<p_before_id))
    and(v_search='' or o.id::text=v_search or strpos(o.order_code::text,v_search)>0 or strpos(lower(coalesce(o.user_id::text,'')),v_search)>0)
    and(p_from is null or o.created_at>=(p_from::timestamp at time zone 'Asia/Ho_Chi_Minh'))
    and(p_to is null or o.created_at<((p_to+1)::timestamp at time zone 'Asia/Ho_Chi_Minh'))
   order by o.created_at desc,o.id desc
   limit v_page_size offset case when p_page is null then 0 else p_page*v_page_size end
  )x),'[]'::jsonb),
  'total',(select count(*) from public.billing_orders o
   where(p_id is null or o.id=p_id)
    and(p_status is null or o.status=p_status)
    and(v_search='' or o.id::text=v_search or strpos(o.order_code::text,v_search)>0 or strpos(lower(coalesce(o.user_id::text,'')),v_search)>0)
    and(p_from is null or o.created_at>=(p_from::timestamp at time zone 'Asia/Ho_Chi_Minh'))
    and(p_to is null or o.created_at<((p_to+1)::timestamp at time zone 'Asia/Ho_Chi_Minh'))),
  'events',case when p_id is null then '[]'::jsonb else coalesce((select jsonb_agg(x order by x.id desc) from(
   select e.id,e.event_type,e.details,e.created_at from public.payment_events e where e.order_id=p_id order by e.id desc limit 200
  )x),'[]'::jsonb) end,
  'page',coalesce(p_page,0),
  'pageSize',v_page_size
 );
end
$$;

create or replace function public.revenue_entries(p_filters jsonb default '{}')
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
 v_page integer:=coalesce(nullif(p_filters->>'page','')::integer,0);
 v_limit integer:=least(coalesce(nullif(p_filters->>'limit','')::integer,50),1000);
 v_page_mode boolean:=p_filters ? 'page';
begin
 perform picket_private.permission_require('revenue.read');
 if p_filters is null or jsonb_typeof(p_filters)<>'object' or v_page<0 or v_page>10000 or v_limit<1 then
  raise exception 'Invalid revenue page' using errcode='22023';
 end if;
 return jsonb_build_object(
  'entries',coalesce((select jsonb_agg(x order by x.id desc) from(
   select l.id,l.source,l.kind,l.status,l.external_ref,l.user_id,l.sku,l.tier,l.currency,l.amount_original,l.amount_vnd,l.is_test,l.occurred_at,l.recorded_at,l.payment_order_id,l.evidence,l.note,
    o.order_code,(select count(*) from public.revenue_ledger_history h where h.ledger_id=l.id) as revisions
   from public.revenue_ledger l left join public.billing_orders o on o.id=l.payment_order_id
   where(p_filters->>'source' is null or l.source=p_filters->>'source')
    and(p_filters->>'status' is null or l.status=p_filters->>'status')
    and(p_filters->>'kind' is null or l.kind=p_filters->>'kind')
    and(p_filters->>'ref' is null or l.external_ref=p_filters->>'ref' or o.order_code::text=p_filters->>'ref')
    and(p_filters->>'userId' is null or l.user_id=(p_filters->>'userId')::uuid)
    and(p_filters->>'from' is null or l.occurred_at>=(p_filters->>'from')::timestamptz)
    and(p_filters->>'to' is null or l.occurred_at<(p_filters->>'to')::timestamptz)
    and(v_page_mode or p_filters->>'beforeId' is null or l.id<(p_filters->>'beforeId')::bigint)
   order by l.id desc
   limit case when v_page_mode then 25 else v_limit end
   offset case when v_page_mode then v_page*25 else 0 end
  )x),'[]'::jsonb),
  'total',(select count(*) from public.revenue_ledger l left join public.billing_orders o on o.id=l.payment_order_id
   where(p_filters->>'source' is null or l.source=p_filters->>'source')
    and(p_filters->>'status' is null or l.status=p_filters->>'status')
    and(p_filters->>'kind' is null or l.kind=p_filters->>'kind')
    and(p_filters->>'ref' is null or l.external_ref=p_filters->>'ref' or o.order_code::text=p_filters->>'ref')
    and(p_filters->>'userId' is null or l.user_id=(p_filters->>'userId')::uuid)
    and(p_filters->>'from' is null or l.occurred_at>=(p_filters->>'from')::timestamptz)
    and(p_filters->>'to' is null or l.occurred_at<(p_filters->>'to')::timestamptz)),
  'history',case when p_filters->>'id' is null then '[]'::jsonb else coalesce((select jsonb_agg(h order by h.id desc) from public.revenue_ledger_history h where h.ledger_id=(p_filters->>'id')::bigint),'[]'::jsonb) end
 );
end
$$;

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
   'paidUsers',(select count(distinct user_id) from public.play_purchases where active and expires_at>now()and verified_at>now()-interval '24 hours'and is_test=false),
   'testUsers',(select count(distinct user_id)from public.play_purchases where active and expires_at>now()and verified_at>now()-interval '24 hours'and is_test=true),
   'unknownPurchaseUsers',(select count(distinct user_id)from public.play_purchases where active and expires_at>now()and verified_at>now()-interval '24 hours'and is_test is null),
   'openTickets',(select count(*) from public.admin_tickets where status in ('open','in_progress')),
   'openIncidents',(select count(*) from public.admin_records where kind='incident' and status in ('open','investigating')),
   'dailyUsers',coalesce((select jsonb_agg(x) from(select d.day::date as day,coalesce(g.value,0)as value from generate_series((v_since at time zone 'Asia/Ho_Chi_Minh')::date,(now()at time zone 'Asia/Ho_Chi_Minh')::date,interval '1 day')d(day)left join(select(u.created_at at time zone 'Asia/Ho_Chi_Minh')::date as day,count(*)as value from auth.users u where u.created_at>=v_since and not exists(select 1 from public.staff_members s where s.user_id=u.id)group by 1)g on g.day=d.day::date order by d.day)x),'[]'::jsonb)) into v_result;
 elsif p_section in ('users','user') then
  if coalesce(p_filters->>'sort','newest')not in('newest','oldest','email')then raise exception 'Invalid sort'using errcode='22023';end if;
  select jsonb_build_object('total',count(*),'rows',coalesce(jsonb_agg(x order by case when p_filters->>'sort'='oldest'then x.created_at end asc,case when p_filters->>'sort'='email'then lower(x.email)end asc,case when coalesce(p_filters->>'sort','newest')='newest'then x.created_at end desc,x.id),'[]'::jsonb)) into v_result
  from (select u.id,u.email,u.phone,u.created_at,u.phone_confirmed_at,u.email_confirmed_at,u.last_sign_in_at,u.banned_until,s.role,(select tier from public.payment_entitlement_grants pe where pe.user_id=u.id and pe.starts_at<=now() and pe.expires_at>now() and pe.revoked_at is null order by case tier when 'pro' then 2 else 1 end desc limit 1) as payos_tier,
   (select a.last_seen_at from public.admin_user_activity a where a.user_id=u.id)as last_activity_at,
   (select a.version from public.admin_user_activity a where a.user_id=u.id)as app_version,
   coalesce((select pp.tier from public.play_purchases pp where pp.user_id=u.id and pp.active and pp.expires_at>now()and pp.verified_at>now()-interval '24 hours' order by case pp.tier when 'pro' then 2 else 1 end desc limit 1),'free') as play_tier,
   (select jsonb_build_object('tier',pg.tier,'expires_at',pg.expires_at) from public.plan_grants pg where pg.user_id=u.id and pg.expires_at>now()) as grant
   from auth.users u left join public.staff_members s on s.user_id=u.id
   where (case when p_filters ?| array['tier','version','createdFrom','createdTo']then picket_private.admin_user_filter(u,p_filters)else true end)and (v_search='' or strpos(lower(coalesce(u.email,'')),v_search)>0 or strpos(coalesce(u.phone,''),v_search)>0 or u.id::text=v_search)
    and (p_filters->>'userId' is null or u.id=(p_filters->>'userId')::uuid)
    and (v_status='' or (v_status='suspended' and u.banned_until>now()) or (v_status='active' and (u.banned_until is null or u.banned_until<=now())))
   order by case when p_filters->>'sort'='oldest'then u.created_at end asc,case when p_filters->>'sort'='email'then lower(u.email)end asc,case when coalesce(p_filters->>'sort','newest')='newest'then u.created_at end desc,u.id limit 25 offset v_page*25) x;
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

create or replace function public.announcements_feed(p_channel text,p_version_code integer default null,p_locale text default 'vi') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_tier text; v_en boolean:=lower(coalesce(p_locale,'vi')) like 'en%';begin
 if p_channel not in('play','apk','web') then raise exception 'Invalid channel' using errcode='22023';end if;
 v_tier:=case when auth.uid() is null then 'guest' else public.current_plan() end;
 return jsonb_build_object(
  'maintenance',coalesce((select jsonb_build_object('active',maintenance,'notice',notice) from public.app_settings where id),jsonb_build_object('active',false,'notice','')),
  'items',coalesce((select jsonb_agg(x order by x.pinned desc,x.severity_rank desc,x.starts_at desc) from(
   select a.id,a.kind,a.severity,case a.severity when 'critical' then 3 when 'warning' then 2 else 1 end as severity_rank,
    case when v_en and a.title_en is not null then a.title_en else a.title_vi end as title,
    case when v_en and a.body_en is not null then a.body_en else a.body_vi end as body,
    case when v_en and a.cta_label_en is not null then a.cta_label_en else a.cta_label_vi end as cta_label,
    a.cta_route,a.cta_url,a.promotion_id,a.starts_at,a.ends_at,a.blocking,a.dismissible,a.notify,a.pinned,a.revision
   from public.app_announcements a
   where a.status='published' and a.starts_at<=now() and(a.ends_at is null or a.ends_at>now())
    and p_channel=any(a.channels) and v_tier=any(a.tiers)
    and(p_version_code is null or ((a.min_version_code is null or p_version_code>=a.min_version_code) and(a.max_version_code is null or p_version_code<=a.max_version_code)))
   order by a.pinned desc, a.starts_at desc
   limit 20)x),'[]'::jsonb));
end$$;
