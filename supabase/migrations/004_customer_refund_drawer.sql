-- المصاري اللي بترجع للزبون من رصيده بتنقص من الدرج
CREATE OR REPLACE FUNCTION public.drawer_status(p_shop uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Gaza'
AS $function$
declare lc drawer_closes; v_since timestamptz; v_open numeric := 0;
  cs numeric; ts numeric; ds numeric; inv int; dc numeric; ex numeric; sp numeric; rc numeric; dep numeric; crf numeric;
begin
  if not public.is_member(p_shop) then raise exception 'مش مسموح'; end if;
  select * into lc from drawer_closes where shop_id = p_shop order by closed_at desc limit 1;
  if found then v_since := lc.closed_at; v_open := lc.left_amount;
  else v_since := date_trunc('day', now()); end if;
  select coalesce(sum(total - credit_used) filter (where method='cash'),0), coalesce(sum(total - credit_used) filter (where method='transfer'),0), coalesce(sum(total - credit_used) filter (where method='debt'),0), count(*)
    into cs, ts, ds, inv from sales where shop_id = p_shop and voided_at is null and created_at > v_since;
  select coalesce(sum(amount),0) into dc from debt_moves where shop_id = p_shop and kind = 'pay' and coalesce(method,'cash') = 'cash' and created_at > v_since;
  select coalesce(sum(amount),0) into ex from expenses where shop_id = p_shop and method = 'cash' and created_at > v_since;
  select coalesce(sum(amount),0) into sp from supplier_moves where shop_id = p_shop and kind = 'pay' and method = 'cash' and expense_id is null and created_at > v_since;
  select coalesce(sum(r.total - r.to_credit - r.to_exchange),0) into rc from sale_returns r join sales s on s.id = r.sale_id where r.shop_id = p_shop and s.method = 'cash' and r.created_at > v_since;
  select coalesce(sum(amount) filter (where kind = 'add'),0), coalesce(sum(amount) filter (where kind = 'refund'),0) into dep, crf
    from credit_moves where shop_id = p_shop and method = 'cash' and created_at > v_since;
  -- زبون إله رصيد (دفع زيادة أو رجّع بضاعة) ورجّعناله مصاريه كاش: طلعت من الدرج
  crf := crf + (select coalesce(sum(amount),0) from debt_moves where shop_id = p_shop and kind = 'take' and method = 'cash' and sale_id is null and created_at > v_since);
  return jsonb_build_object('since', v_since, 'closed_before', lc.id is not null, 'opening', v_open,
    'cash_sales', cs, 'transfer_sales', ts, 'debt_sales', ds, 'invoices', inv,
    'debt_cash', dc, 'expenses_cash', ex, 'supplier_cash', sp, 'returns_cash', rc,
    'deposits_cash', dep, 'credit_refunds_cash', crf,
    'expected', round(v_open + cs + dc + dep - ex - sp - rc - crf, 2));
end $function$;
