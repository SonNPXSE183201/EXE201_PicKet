-- Telegram owner alerts (admin-worker): new rows of the revenue ledger and a daily
-- total in Vietnam time. Read-only, service role only; no user id or email leaves
-- the database, only the PayOS order code an admin can look up in the portal.

create function public.telegram_revenue_feed(p_after bigint default null, p_limit integer default 20)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_limit integer:=least(greatest(coalesce(p_limit,20),1),50); v_rows jsonb; v_cursor bigint;
begin
 -- First run: start after the newest row so old revenue is never replayed.
 if p_after is null then
  return jsonb_build_object('cursor',coalesce((select max(id) from public.revenue_ledger),0),'rows','[]'::jsonb);
 end if;
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',x.id,'source',x.source,'kind',x.kind,'status',x.status,'externalRef',x.external_ref,
   'sku',x.sku,'tier',x.tier,'months',x.months,'currency',x.currency,'amountOriginal',x.amount_original,
   'amountVnd',x.amount_vnd,'isTest',x.is_test,'occurredAt',x.occurred_at,'orderCode',x.order_code) order by x.id),'[]'::jsonb),
  max(x.id)
 into v_rows,v_cursor
 from (select l.id,l.source,l.kind,l.status,l.external_ref,l.sku,l.tier,c.months,l.currency,l.amount_original,
         l.amount_vnd,l.is_test,l.occurred_at,o.order_code
       from public.revenue_ledger l
       left join public.billing_orders o on o.id=l.payment_order_id
       left join public.billing_catalog c on c.sku=coalesce(l.sku,o.sku)
       where l.id>p_after order by l.id limit v_limit) x;
 return jsonb_build_object('cursor',coalesce(v_cursor,p_after),'rows',v_rows);
end$$;

-- Totals for one Vietnam calendar day. Test purchases and reversed rows never count;
-- rows without a VND amount yet (foreign-currency Play estimates) are reported as unpriced.
create function public.telegram_daily_revenue(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 v_tz constant text:='Asia/Ho_Chi_Minh';
 v_from timestamptz:=(p_day::timestamp) at time zone v_tz;
 v_to timestamptz:=((p_day+1)::timestamp) at time zone v_tz;
 v_month timestamptz:=(date_trunc('month',p_day::timestamp)) at time zone v_tz;
 v_prev timestamptz:=((p_day-1)::timestamp) at time zone v_tz;
 v_sources jsonb;
begin
 select coalesce(jsonb_object_agg(s.code,jsonb_build_object(
   'charges',(select count(*) from public.revenue_ledger l where l.source=s.code and l.kind='charge' and not l.is_test and l.status<>'reversed' and l.occurred_at>=v_from and l.occurred_at<v_to),
   'estimated',(select count(*) from public.revenue_ledger l where l.source=s.code and l.kind='charge' and not l.is_test and l.status='estimated' and l.occurred_at>=v_from and l.occurred_at<v_to),
   'netVnd',(select coalesce(sum(l.amount_vnd),0) from public.revenue_ledger l where l.source=s.code and not l.is_test and l.status<>'reversed' and l.occurred_at>=v_from and l.occurred_at<v_to))),'{}'::jsonb)
 into v_sources from public.revenue_sources s;
 return jsonb_build_object(
  'day',p_day,'timezone',v_tz,'sources',v_sources,
  'charges',(select count(*) from public.revenue_ledger l where l.kind='charge' and not l.is_test and l.status<>'reversed' and l.occurred_at>=v_from and l.occurred_at<v_to),
  'refunds',(select count(*) from public.revenue_ledger l where l.kind in('refund','chargeback') and not l.is_test and l.status<>'reversed' and l.occurred_at>=v_from and l.occurred_at<v_to),
  'refundVnd',(select coalesce(-sum(l.amount_vnd),0) from public.revenue_ledger l where l.kind in('refund','chargeback') and not l.is_test and l.status<>'reversed' and l.occurred_at>=v_from and l.occurred_at<v_to),
  'unpriced',(select count(*) from public.revenue_ledger l where l.amount_vnd is null and not l.is_test and l.status<>'reversed' and l.occurred_at>=v_from and l.occurred_at<v_to),
  'tests',(select count(*) from public.revenue_ledger l where l.is_test and l.occurred_at>=v_from and l.occurred_at<v_to),
  'tiers',jsonb_build_object(
    'plus',(select count(*) from public.revenue_ledger l where l.kind='charge' and l.tier='plus' and not l.is_test and l.status<>'reversed' and l.occurred_at>=v_from and l.occurred_at<v_to),
    'pro',(select count(*) from public.revenue_ledger l where l.kind='charge' and l.tier='pro' and not l.is_test and l.status<>'reversed' and l.occurred_at>=v_from and l.occurred_at<v_to)),
  'netVnd',(select coalesce(sum(l.amount_vnd),0) from public.revenue_ledger l where not l.is_test and l.status<>'reversed' and l.occurred_at>=v_from and l.occurred_at<v_to),
  'previousNetVnd',(select coalesce(sum(l.amount_vnd),0) from public.revenue_ledger l where not l.is_test and l.status<>'reversed' and l.occurred_at>=v_prev and l.occurred_at<v_from),
  'monthNetVnd',(select coalesce(sum(l.amount_vnd),0) from public.revenue_ledger l where not l.is_test and l.status<>'reversed' and l.occurred_at>=v_month and l.occurred_at<v_to));
end$$;

revoke all on function public.telegram_revenue_feed(bigint,integer) from public,anon,authenticated;
revoke all on function public.telegram_daily_revenue(date) from public,anon,authenticated;
grant execute on function public.telegram_revenue_feed(bigint,integer) to service_role;
grant execute on function public.telegram_daily_revenue(date) to service_role;
