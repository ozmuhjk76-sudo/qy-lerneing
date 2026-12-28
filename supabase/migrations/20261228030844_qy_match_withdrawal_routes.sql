-- Validate new payout requests against the same country/provider pairs used at enrollment.
-- enabled controls the visibility of incoming payment instructions only.
create function qy_network.verify_receiving_route() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from qy_billing.route r where r.country=new.country and r.provider=new.method)
 then raise exception using errcode='QY003', message='Invalid receiving country or provider'; end if;
 return new;
end $$;
revoke all on function qy_network.verify_receiving_route() from public,anon,authenticated;
create trigger validate_receiving_route before insert or update of country,method on qy_network.withdrawals
 for each row execute function qy_network.verify_receiving_route();
