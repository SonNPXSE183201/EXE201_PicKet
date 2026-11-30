-- Anti-spam for PayOS checkout: every new reservation opens a real PayOS link,
-- so a customer may create at most 5 per rolling hour and 10 per rolling day.
-- Retries with the same idempotency key return the existing order and are not
-- counted. The API maps PAYMENT_RATE_LIMITED to HTTP 429.
create index if not exists billing_orders_user_created_idx on public.billing_orders(user_id,created_at desc);

create or replace function public.payment_reserve(p_sku text,p_key text,p_code text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.billing_catalog; o public.billing_orders; p public.billing_promotions; v_discount bigint:=0;begin
 perform picket_private.account_access();
 if p_key is null or length(p_key) not between 8 and 120 then raise exception 'Invalid idempotency key' using errcode='22023';end if;
 if p_code is not null and upper(p_code) !~ '^[A-Z0-9_-]{3,32}$' then raise exception 'Invalid promotion code' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 select * into o from public.billing_orders where user_id=auth.uid() and idempotency_key=p_key;
 if found then
  if o.sku<>p_sku then raise exception 'Idempotency key reused' using errcode='22023';end if;
 else
  select * into c from public.billing_catalog where sku=p_sku and enabled;
  if not found then raise exception 'Plan unavailable' using errcode='22023';end if;
  if public.current_plan()<>'free' then raise exception 'Paid plan already active' using errcode='23514';end if;
  if (select count(*) from public.billing_orders where user_id=auth.uid() and created_at>now()-interval '1 hour')>=5
   or (select count(*) from public.billing_orders where user_id=auth.uid() and created_at>now()-interval '1 day')>=10 then
   raise exception 'PAYMENT_RATE_LIMITED' using errcode='P0001';
  end if;
  with closed as (
   update public.billing_orders set status='cancelled'
   where user_id=auth.uid() and status='pending' and payment_link_id is null returning id)
  insert into public.payment_events(order_id,event_type) select id,'superseded' from closed;
  -- Serialise slot accounting per promotion so a capped offer never oversells.
  p:=picket_private.promotion_for(p_sku,auth.uid(),p_code);
  if p.id is not null then
   perform pg_advisory_xact_lock(hashtextextended(p.id::text,1));
   p:=picket_private.promotion_for(p_sku,auth.uid(),p_code);
  end if;
  if p_code is not null and p.id is null then raise exception 'Promotion unavailable' using errcode='23514';end if;
  if p.id is not null then v_discount:=(c.amount*p.discount_percent)/100; end if;
  insert into public.billing_orders(user_id,sku,tier,months,amount,list_amount,discount_amount,promotion_id,idempotency_key)
  values(auth.uid(),c.sku,c.tier,c.months,c.amount-v_discount,c.amount,v_discount,p.id,p_key) returning * into o;
  insert into public.payment_events(order_id,event_type,details) values(o.id,'created',
   case when p.id is null then '{}'::jsonb else jsonb_build_object('promotion',p.id,'percent',p.discount_percent,'listAmount',c.amount) end);
  if p.id is not null then insert into public.promotion_redemptions(order_id,promotion_id,user_id,state) values(o.id,p.id,auth.uid(),'reserved'); end if;
 end if;
 return to_jsonb(o)||jsonb_build_object('supersede',coalesce((
  select jsonb_agg(jsonb_build_object('id',id,'order_code',order_code,'amount',amount,'payment_link_id',payment_link_id) order by created_at)
  from public.billing_orders where user_id=auth.uid() and status='pending' and payment_link_id is not null and id<>o.id),'[]'::jsonb));
end$$;
revoke all on function public.payment_reserve(text,text,text) from public,anon;
grant execute on function public.payment_reserve(text,text,text) to authenticated;
