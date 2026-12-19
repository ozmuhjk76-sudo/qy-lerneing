-- Remove only redundant indexes introduced with the operations migration.
drop index public.qy_file_lesson, public.qy_lesson_section, public.qy_section_course;
alter table qy_release_1219.policies enable row level security;
alter table qy_release_1219.routines enable row level security;
alter table qy_release_1219.grants_snapshot enable row level security;

-- Partner-only accounts cannot create an education profile, placement or enrollment.
do $policies$
declare tab text;
begin
 foreach tab in array array['qy_members','qy_profiles','qy_identity_requests','qy_course_requests','qy_notification_delivery','qy_notification_claims'] loop
  execute format('create policy qy_student_session on public.%I as restrictive for insert to authenticated with check (coalesce((select auth.jwt())->''app_metadata''->>''qy_partner_only'',''false'') <> ''true'')',tab);
 end loop;
end $policies$;
create policy qy_learner_upload on storage.objects as restrictive for insert to authenticated with check (
  bucket_id not in ('qy-identity','qy-receipts') or coalesce((select auth.jwt())->'app_metadata'->>'qy_partner_only','false')<>'true'
);
