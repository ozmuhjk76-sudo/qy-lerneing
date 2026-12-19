-- Each registered learner can hold one position. A paid student can opt in separately.
create schema qy_network;
revoke all on schema qy_network from public, anon, authenticated;

create table qy_network.branches (
  sponsor_id uuid not null references public.qy_members(user_id) on delete cascade,
  side text not null check (side in ('right','left')),
  invite_id uuid not null default gen_random_uuid() unique,
  student_id uuid unique references auth.users(id) on delete set null,
  primary key (sponsor_id, side),
  check (student_id is distinct from sponsor_id)
);

create table qy_network.level_entries (
  owner_id uuid not null references auth.users(id) on delete cascade,
  level_no integer not null check (level_no > 0),
  revision integer not null check (revision > 0),
  amount_yer integer not null check (amount_yer = case when revision % 2 = 1 then 14000 else -14000 end),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (owner_id,level_no,revision)
);
create index qy_level_history on qy_network.level_entries (owner_id,recorded_at desc);
alter table qy_network.branches enable row level security;
alter table qy_network.level_entries enable row level security;

create function qy_network.lock_writes() returns trigger
language plpgsql set search_path='' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(746321,19);
  return null;
end $$;
create trigger qy_serialize_course before insert or delete or update of status on public.qy_course_requests
for each statement execute function qy_network.lock_writes();
create trigger qy_serialize_partnership before insert or delete on public.qy_partner_credentials
for each statement execute function qy_network.lock_writes();

create function qy_network.is_approved(p_user uuid) returns boolean
language sql stable set search_path='' as $$
  select exists(select 1 from public.qy_course_requests where user_id=p_user and status='approved')
$$;

create function qy_network.is_partner(p_user uuid) returns boolean
language sql stable set search_path='' as $$
  select qy_network.is_approved(p_user)
     and exists(select 1 from public.qy_partner_credentials where user_id=p_user)
$$;

create function qy_network.member_code(p_number bigint) returns text
language sql immutable strict set search_path='' as $$
  select 'QY-' || lpad(p_number::text,greatest(6,length(p_number::text)),'0')
$$;

-- Follow only continuous paths of approved purchases. A deeper sale cannot fill a gap.
create function qy_network.paid_tree(p_root uuid)
returns table (student uuid, first_side text, depth integer)
language sql stable set search_path='' as $$
  with recursive tree(student,first_side,depth) as (
    select b.student_id,b.side,1 from qy_network.branches b
    where b.sponsor_id=p_root and qy_network.is_approved(b.student_id)
    union all
    select b.student_id,t.first_side,t.depth+1
    from tree t join qy_network.branches b on b.sponsor_id=t.student
    where qy_network.is_approved(b.student_id)
  ) select * from tree
$$;

create function qy_network.sync_up(p_start uuid) returns void
language plpgsql set search_path='' as $$
declare owner_uid uuid; complete integer;
begin
  for owner_uid in
    with recursive parents(uid) as (
      select p_start union all
      select b.sponsor_id from parents a join qy_network.branches b on b.student_id=a.uid
    ) select uid from parents
  loop
    complete := 0;
    if qy_network.is_partner(owner_uid) then
      select coalesce(max(l.depth),0) into complete from (
        select t.depth from qy_network.paid_tree(owner_uid) t
        group by t.depth having count(*)=power(2::numeric,least(t.depth,63)) and t.depth<63
      ) l;
    end if;
    with previous as (
      select level_no,max(revision) as rev from qy_network.level_entries
      where owner_id=owner_uid group by level_no
    ), levels as (
      select generate_series(1,complete) as n union select level_no from previous
    )
    insert into qy_network.level_entries(owner_id,level_no,revision,amount_yer)
    select owner_uid,lv.n,coalesce(pr.rev,0)+1,case when lv.n<=complete then 14000 else -14000 end
    from levels lv left join previous pr on pr.level_no=lv.n
    where (lv.n<=complete) <> (coalesce(pr.rev,0)%2=1)
    order by lv.n;
  end loop;
end $$;

create function qy_network.on_course_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' then
    if (old.status='approved')=(new.status='approved') then return null; end if;
  elsif tg_op='INSERT' then
    if new.status<>'approved' then return null; end if;
  elsif old.status<>'approved' then return null;
  end if;
  perform qy_network.sync_up(case when tg_op='DELETE' then old.user_id else new.user_id end);
  return null;
end $$;
create trigger qy_refresh_paid_levels after insert or delete or update of status on public.qy_course_requests
for each row execute function qy_network.on_course_change();

create function qy_network.on_partner_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' then
    insert into qy_network.branches(sponsor_id,side) values(new.user_id,'right'),(new.user_id,'left')
      on conflict (sponsor_id,side) do nothing;
    perform qy_network.sync_up(new.user_id);
  else
    perform qy_network.sync_up(old.user_id);
  end if;
  return null;
end $$;
create trigger qy_setup_partner after insert or delete on public.qy_partner_credentials
for each row execute function qy_network.on_partner_change();

create function qy_network.on_branch_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.student_id is not null then
    perform pg_catalog.pg_advisory_xact_lock(746321,19);
    perform qy_network.sync_up(old.sponsor_id);
  end if;
  return null;
end $$;
create trigger qy_refresh_released_branch after delete or update of student_id on qy_network.branches
for each row execute function qy_network.on_branch_change();

-- At creation time the new student's identity cannot already be an ancestor.
-- An expired link fails before an account is issued. Ordinary signup is unaffected.
create function qy_network.on_signup() returns trigger
language plpgsql security definer set search_path='' as $$
declare ticket text := nullif(new.raw_user_meta_data->>'qy_invite','');
begin
  if ticket is null or coalesce(new.raw_app_meta_data->>'qy_partner_only','')='true' then return null; end if;
  if ticket !~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' then
    raise exception 'QY invitation is unavailable';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(746321,19);
  update qy_network.branches b set student_id=new.id
  where b.invite_id=ticket::uuid and b.student_id is null and qy_network.is_partner(b.sponsor_id);
  if not found then raise exception 'QY invitation is unavailable'; end if;
  return null;
end $$;
create trigger qy_reserve_invited_place after insert on auth.users
for each row execute function qy_network.on_signup();

insert into qy_network.branches(sponsor_id,side)
select c.user_id,s.side from public.qy_partner_credentials c
cross join (values('left'),('right')) s(side);

-- Only the edge function can call these RPCs. Student and partner sessions have no table access.
create function public.qy_branch_invite(p_ticket uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('member',qy_network.member_code(m.member_no),'side',b.side)
  from qy_network.branches b join public.qy_members m on m.user_id=b.sponsor_id
  where b.invite_id=p_ticket and b.student_id is null and qy_network.is_partner(b.sponsor_id)
$$;

create function public.qy_renew_branch(p_owner uuid,p_ticket uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(746321,19);
  if not qy_network.is_partner(p_owner) then return false; end if;
  update qy_network.branches b set student_id=null,invite_id=gen_random_uuid()
  where b.sponsor_id=p_owner and b.invite_id=p_ticket and not exists(
    select 1 from public.qy_course_requests r where r.user_id=b.student_id and r.status in ('approved','pending')
  );
  return found;
end $$;

create function public.qy_network_office(p_owner uuid,p_focus bigint,p_page integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  target uuid := p_owner; target_code text; target_owner uuid;
  complete integer; balance bigint; events bigint; progress jsonb; slots jsonb; history jsonb;
begin
  if not qy_network.is_partner(p_owner) then return null; end if;
  if p_focus is not null then
    select user_id into target from public.qy_members where member_no=p_focus;
    if target is null then return null; end if;
    if target<>p_owner and not exists(
      with recursive parents(uid) as (
        select target union all
        select b.sponsor_id from parents p join qy_network.branches b on b.student_id=p.uid
      ) select 1 from parents where uid=p_owner
    ) then return null; end if;
  end if;
  select qy_network.member_code(m.member_no) into target_code from public.qy_members m where m.user_id=target;
  select sponsor_id into target_owner from qy_network.branches where student_id=target and target<>p_owner;

  select coalesce(sum(amount_yer),0),count(*) into balance,events
  from qy_network.level_entries where owner_id=p_owner;
  complete := (balance/14000)::integer;
  select jsonb_build_object(
    'right',count(*) filter(where first_side='right'),'left',count(*) filter(where first_side='left'),
    'nextRight',count(*) filter(where first_side='right' and depth<=complete+1),
    'nextLeft',count(*) filter(where first_side='left' and depth<=complete+1),
    'target',power(2::numeric,complete+1)-1
  ) into progress from qy_network.paid_tree(p_owner);

  select jsonb_object_agg(s.side,jsonb_build_object(
    'code',qy_network.member_code(m.member_no),'state',case when b.student_id is null then 'open' else coalesce(r.status,'registered') end,
    'partner',coalesce(qy_network.is_partner(b.student_id),false),
    'ticket',case when target=p_owner and (b.student_id is null or r.status is null or r.status='rejected') then b.invite_id end,
    'expandable',exists(select 1 from qy_network.branches child where child.sponsor_id=b.student_id and child.student_id is not null)
  )) into slots
  from (values('right'),('left')) s(side) left join qy_network.branches b on b.sponsor_id=target and b.side=s.side
  left join public.qy_members m on m.user_id=b.student_id left join public.qy_course_requests r on r.user_id=b.student_id;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.at desc,x.level desc,x.revision desc),'[]') into history from (
    select level_no as level,revision,amount_yer as amount,recorded_at as at from qy_network.level_entries where owner_id=p_owner
    order by recorded_at desc,level_no desc,revision desc limit 10 offset (least(greatest(coalesce(p_page,0),0),10000)*10)
  ) x;
  return jsonb_build_object('focus',target_code,'own',target=p_owner,'parent',
    (select qy_network.member_code(member_no) from public.qy_members where user_id=target_owner),
    'branches',slots,'level',complete,'earned',balance,'eventCount',events,'history',history,'progress',progress);
end $$;

revoke all on all functions in schema qy_network from public,anon,authenticated;
revoke all on function public.qy_branch_invite(uuid),public.qy_renew_branch(uuid,uuid),public.qy_network_office(uuid,bigint,integer) from public,anon,authenticated;
grant execute on function public.qy_branch_invite(uuid),public.qy_renew_branch(uuid,uuid),public.qy_network_office(uuid,bigint,integer) to service_role;

create function public.qy_network_admin(p_admin uuid,p_page integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare entries jsonb;
begin
  if not exists(select 1 from public.qy_admins where user_id=p_admin) then return null; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.at desc,x.code,x.level desc),'[]') into entries from (
    select qy_network.member_code(m.member_no) as code,e.level_no as level,e.amount_yer as amount,e.recorded_at as at
    from qy_network.level_entries e join public.qy_members m on m.user_id=e.owner_id
    order by e.recorded_at desc,m.member_no,e.level_no desc limit 10 offset (least(greatest(coalesce(p_page,0),0),10000)*10)
  ) x;
  return jsonb_build_object('partners',(select count(*) from public.qy_partner_credentials),
    'sales',(select count(*) from qy_network.branches b where qy_network.is_approved(b.student_id)),
    'earned',(select coalesce(sum(amount_yer),0) from qy_network.level_entries),
    'eventCount',(select count(*) from qy_network.level_entries),'history',entries);
end $$;
revoke all on function public.qy_network_admin(uuid,integer) from public,anon,authenticated;
grant execute on function public.qy_network_admin(uuid,integer) to service_role;
