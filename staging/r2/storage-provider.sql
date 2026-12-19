-- Stage on a disposable environment before applying to production.
-- Existing files remain Supabase-backed; do not bulk convert existing rows.
alter table public.qy_course_files
  add column if not exists storage_provider text not null default 'supabase';
alter table public.qy_course_files
  add constraint qy_course_files_allowed_storage_provider
  check (storage_provider in ('supabase', 'r2'));
alter table public.qy_course_files
  add constraint qy_course_files_r2_key_prefix
  check (storage_provider <> 'r2' or (
    char_length(object_key) <= 1024
    and object_key ~ '^courses/[A-Za-z0-9][A-Za-z0-9._/-]*$'
    and object_key !~ '(^|/)[.]{1,2}(/|$)'
    and object_key not like '%//%'
    and right(object_key, 1) <> '/'
  ));
