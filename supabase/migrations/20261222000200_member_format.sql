create or replace function qy_network.member_code(p_number bigint) returns text
language sql immutable strict set search_path='' as $$
 select 'qy'||lpad(p_number::text,greatest(4,length(p_number::text)),'0')
$$;
alter table public.qy_members drop constraint qy_members_inviter_code_check;
update public.qy_members set inviter_code=qy_network.member_code(substr(inviter_code,4)::bigint)
 where inviter_code ~ '^QY-[0-9]{6,12}$';
alter table public.qy_members add constraint qy_members_inviter_code_check
 check(inviter_code is null or inviter_code ~ '^qy[0-9]{4,12}$');
update qy_billing.invoice i set member=qy_network.member_code(m.member_no),inviter=m.inviter_code
from public.qy_members m where i.student=m.user_id;
-- Detached backup documents remain unavailable even when an old access token has not expired.
create function qy_billing.active_owner(folder text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u where u.id::text=folder and u.deleted_at is null
 and (u.id=auth.uid() or exists(select 1 from public.qy_admins a where a.user_id=auth.uid())))
$$;
revoke all on function qy_billing.active_owner(text) from public,anon;
grant execute on function qy_billing.active_owner(text) to authenticated;
create policy qy_access_live_documents on storage.objects as restrictive for all to authenticated
using(bucket_id not in ('qy-receipts','qy-identity') or qy_billing.active_owner(split_part(name,'/',1)))
with check(bucket_id not in ('qy-receipts','qy-identity') or qy_billing.active_owner(split_part(name,'/',1)));
