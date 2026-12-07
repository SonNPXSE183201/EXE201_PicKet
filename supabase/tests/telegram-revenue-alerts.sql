begin;
-- Telegram owner alerts read the revenue ledger through two service-role RPCs only.
set local role anon;
do $$begin
 begin perform public.telegram_revenue_feed(null, 20); raise exception 'anon feed'; exception when insufficient_privilege then null; end;
 begin perform public.telegram_daily_revenue(current_date); raise exception 'anon daily'; exception when insufficient_privilege then null; end;
end$$;
reset role;
set local role authenticated;
do $$begin
 begin perform public.telegram_revenue_feed(null, 20); raise exception 'member feed'; exception when insufficient_privilege then null; end;
 begin perform public.telegram_daily_revenue(current_date); raise exception 'member daily'; exception when insufficient_privilege then null; end;
end$$;
reset role;

-- 06/12/2026 and 07/12/2026 in Vietnam time (UTC+7). 2026-12-06 17:30 UTC is already 07/12 00:30 in Vietnam.
insert into public.revenue_ledger(source,kind,status,external_ref,sku,tier,currency,amount_original,amount_vnd,is_test,occurred_at) values
 ('payos','charge','confirmed','tg-test-1',null,'plus','VND',39000,39000,false,'2026-12-06 03:00+00'),
 ('payos','charge','confirmed','tg-test-2',null,'pro','VND',99000,99000,false,'2026-12-06 17:30+00'),
 ('google_play','charge','estimated','tg-test-3',null,'plus','VND',39000,39000,false,'2026-12-07 02:00+00'),
 ('google_play','charge','estimated','tg-test-4',null,'plus','USD',1.99,null,false,'2026-12-07 03:00+00'),
 ('google_play','charge','estimated','tg-test-5',null,'pro','VND',99000,99000,true,'2026-12-07 04:00+00'),
 ('payos','refund','confirmed','tg-test-6',null,'pro','VND',-99000,-99000,false,'2026-12-07 05:00+00'),
 ('payos','charge','reversed','tg-test-7',null,'plus','VND',39000,39000,false,'2026-12-07 06:00+00');

set local role service_role;
do $$declare r jsonb; c bigint; first_id bigint;begin
 select min(id) into first_id from public.revenue_ledger where external_ref like 'tg-test-%';
 -- First run starts at the newest row: nothing old is replayed.
 r:=public.telegram_revenue_feed(null, 20);
 if (r->>'cursor')::bigint < first_id+6 or jsonb_array_length(r->'rows')<>0 then raise exception 'first run must only set the cursor: %', r; end if;
 -- Later runs return rows after the cursor in order, capped by the limit.
 r:=public.telegram_revenue_feed(first_id, 2);
 if jsonb_array_length(r->'rows')<>2 or (r->>'cursor')::bigint<>first_id+2 then raise exception 'paged feed: %', r; end if;
 if r->'rows'->0->>'externalRef' is distinct from 'tg-test-2' or r->'rows'->0->>'tier'<>'pro' or (r->'rows'->0->>'amountVnd')::bigint<>99000
  or r->'rows'->0->>'source'<>'payos' or r->'rows'->0->>'kind'<>'charge' or r->'rows'->0 ? 'userId' then raise exception 'feed row shape: %', r->'rows'->0; end if;
 r:=public.telegram_revenue_feed(first_id+6, 500);
 if jsonb_array_length(r->'rows')<>0 or (r->>'cursor')::bigint<>first_id+6 then raise exception 'empty feed keeps the cursor: %', r; end if;

 -- 07/12 (Vietnam): tg-test-2..7. Test and reversed rows do not count; the USD row has no VND amount yet.
 r:=public.telegram_daily_revenue('2026-12-07');
 if (r->>'netVnd')::bigint<>99000+39000-99000 then raise exception 'net: %', r; end if;
 if (r->>'charges')::int<>3 or (r->>'refunds')::int<>1 or (r->>'refundVnd')::bigint<>99000 or (r->>'unpriced')::int<>1 or (r->>'tests')::int<>1 then raise exception 'counts: %', r; end if;
 if (r->'tiers'->>'plus')::int<>2 or (r->'tiers'->>'pro')::int<>1 then raise exception 'tiers: %', r; end if;
 if (r->'sources'->'payos'->>'netVnd')::bigint<>0 or (r->'sources'->'google_play'->>'charges')::int<>2 or (r->'sources'->'google_play'->>'estimated')::int<>2 then raise exception 'sources: %', r; end if;
 if (r->>'previousNetVnd')::bigint<>39000 then raise exception 'previous day: %', r; end if;
 if (r->>'monthNetVnd')::bigint < 39000+39000 then raise exception 'month to date: %', r; end if;
 if r->>'day'<>'2026-12-07' or r->>'timezone'<>'Asia/Ho_Chi_Minh' then raise exception 'labels: %', r; end if;
end$$;
reset role;
rollback;
