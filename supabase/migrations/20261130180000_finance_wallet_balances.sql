-- Wallet balances summed in Postgres: screens no longer download the whole
-- transaction history just to add it up. Same rule as the web/mobile
-- walletBalances(): income and refunds add to the source wallet, every other
-- kind subtracts from it, and a transfer adds to its destination wallet.
-- security invoker: the caller's own RLS policies scope every row.
create or replace function public.finance_wallet_balances()
returns table (wallet_id uuid, balance bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with moves as (
    select t.wallet_id as id,
           case when t.kind in ('income', 'refund') then t.amount else -t.amount end as delta
    from public.transactions t
    where t.user_id = auth.uid() and t.deleted_at is null
    union all
    select t.destination_wallet_id, t.amount
    from public.transactions t
    where t.user_id = auth.uid() and t.deleted_at is null and t.kind = 'transfer'
  )
  select w.id, (w.opening_balance + coalesce(sum(m.delta), 0))::bigint
  from public.wallets w
  left join moves m on m.id = w.id
  where w.user_id = auth.uid() and w.archived_at is null
  group by w.id, w.opening_balance
$$;

revoke all on function public.finance_wallet_balances() from public, anon;
grant execute on function public.finance_wallet_balances() to authenticated;
