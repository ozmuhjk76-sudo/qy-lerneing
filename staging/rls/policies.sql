-- Read-only policy/privilege snapshot; only for the offline fixture.
CREATE POLICY "own_admin" ON "public"."qy_admins" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((user_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY "qy_admin_manage" ON "public"."qy_course_files" AS PERMISSIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM qy_admins a
  WHERE (a.user_id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM qy_admins a
  WHERE (a.user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "qy_student_file_read" ON "public"."qy_course_files" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM qy_course_lessons l
  WHERE (l.id = qy_course_files.lesson_id))));
CREATE POLICY "qy_admin_manage" ON "public"."qy_course_lessons" AS PERMISSIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM qy_admins a
  WHERE (a.user_id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM qy_admins a
  WHERE (a.user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "qy_student_lesson_read" ON "public"."qy_course_lessons" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM qy_course_sections s
  WHERE (s.id = qy_course_lessons.section_id))));
CREATE POLICY "admin_course_read" ON "public"."qy_course_requests" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM qy_admins
  WHERE (qy_admins.user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "admin_course_update" ON "public"."qy_course_requests" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM qy_admins
  WHERE (qy_admins.user_id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM qy_admins
  WHERE (qy_admins.user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "own_course_insert" ON "public"."qy_course_requests" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (((user_id = ( SELECT auth.uid() AS uid)) AND (status = 'pending'::text) AND (EXISTS ( SELECT 1
   FROM qy_identity_requests i
  WHERE (i.user_id = ( SELECT auth.uid() AS uid))))));
CREATE POLICY "own_course_read" ON "public"."qy_course_requests" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((user_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY "qy_admin_manage" ON "public"."qy_course_sections" AS PERMISSIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM qy_admins a
  WHERE (a.user_id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM qy_admins a
  WHERE (a.user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "qy_student_section_read" ON "public"."qy_course_sections" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM qy_courses c
  WHERE (c.id = qy_course_sections.course_id))));
CREATE POLICY "qy_admin_manage" ON "public"."qy_courses" AS PERMISSIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM qy_admins a
  WHERE (a.user_id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM qy_admins a
  WHERE (a.user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "qy_student_course_read" ON "public"."qy_courses" AS PERMISSIVE FOR SELECT TO "authenticated" USING (((is_published = true) AND (EXISTS ( SELECT 1
   FROM qy_course_requests r
  WHERE ((r.user_id = ( SELECT auth.uid() AS uid)) AND (r.status = 'approved'::text) AND (r.course = qy_courses.title) AND (r.specialty = qy_courses.specialty))))));
CREATE POLICY "admin_documents_read" ON "storage"."objects" AS PERMISSIVE FOR SELECT TO "authenticated" USING (((bucket_id = ANY (ARRAY['qy-identity'::text, 'qy-receipts'::text])) AND (EXISTS ( SELECT 1
   FROM qy_admins
  WHERE (qy_admins.user_id = ( SELECT auth.uid() AS uid))))));
CREATE POLICY "own_receipt_insert" ON "storage"."objects" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (((bucket_id = 'qy-receipts'::text) AND (name = ((( SELECT auth.uid() AS uid))::text || '/receipt.jpg'::text))));
CREATE POLICY "own_receipt_read" ON "storage"."objects" AS PERMISSIVE FOR SELECT TO "authenticated" USING (((bucket_id = 'qy-receipts'::text) AND (name = ((( SELECT auth.uid() AS uid))::text || '/receipt.jpg'::text))));
CREATE POLICY "qy_content_admin_manage" ON "storage"."objects" AS PERMISSIVE FOR ALL TO "authenticated" USING (((bucket_id = 'qy-course-content'::text) AND (EXISTS ( SELECT 1
   FROM qy_admins a
  WHERE (a.user_id = ( SELECT auth.uid() AS uid)))))) WITH CHECK (((bucket_id = 'qy-course-content'::text) AND (EXISTS ( SELECT 1
   FROM qy_admins a
  WHERE (a.user_id = ( SELECT auth.uid() AS uid))))));
CREATE POLICY "qy_content_student_read" ON "storage"."objects" AS PERMISSIVE FOR SELECT TO "authenticated" USING (((bucket_id = 'qy-course-content'::text) AND (EXISTS ( SELECT 1
   FROM qy_course_files f
  WHERE (f.object_key = objects.name)))));
CREATE POLICY "qy_identity_own_read" ON "storage"."objects" AS PERMISSIVE FOR SELECT TO "authenticated" USING (((bucket_id = 'qy-identity'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));
CREATE POLICY "qy_identity_upload" ON "storage"."objects" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (((bucket_id = 'qy-identity'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (name = ANY (ARRAY[((( SELECT auth.uid() AS uid))::text || '/id.jpg'::text), ((( SELECT auth.uid() AS uid))::text || '/selfie.jpg'::text)]))));
GRANT SELECT ON "public"."qy_admins" TO "authenticated";
GRANT DELETE ON "public"."qy_course_files" TO "anon";
GRANT INSERT ON "public"."qy_course_files" TO "anon";
GRANT SELECT ON "public"."qy_course_files" TO "anon";
GRANT UPDATE ON "public"."qy_course_files" TO "anon";
GRANT DELETE ON "public"."qy_course_files" TO "authenticated";
GRANT INSERT ON "public"."qy_course_files" TO "authenticated";
GRANT SELECT ON "public"."qy_course_files" TO "authenticated";
GRANT UPDATE ON "public"."qy_course_files" TO "authenticated";
GRANT DELETE ON "public"."qy_course_lessons" TO "anon";
GRANT INSERT ON "public"."qy_course_lessons" TO "anon";
GRANT SELECT ON "public"."qy_course_lessons" TO "anon";
GRANT UPDATE ON "public"."qy_course_lessons" TO "anon";
GRANT DELETE ON "public"."qy_course_lessons" TO "authenticated";
GRANT INSERT ON "public"."qy_course_lessons" TO "authenticated";
GRANT SELECT ON "public"."qy_course_lessons" TO "authenticated";
GRANT UPDATE ON "public"."qy_course_lessons" TO "authenticated";
GRANT SELECT ON "public"."qy_course_requests" TO "authenticated";
GRANT DELETE ON "public"."qy_course_sections" TO "anon";
GRANT INSERT ON "public"."qy_course_sections" TO "anon";
GRANT SELECT ON "public"."qy_course_sections" TO "anon";
GRANT UPDATE ON "public"."qy_course_sections" TO "anon";
GRANT DELETE ON "public"."qy_course_sections" TO "authenticated";
GRANT INSERT ON "public"."qy_course_sections" TO "authenticated";
GRANT SELECT ON "public"."qy_course_sections" TO "authenticated";
GRANT UPDATE ON "public"."qy_course_sections" TO "authenticated";
GRANT DELETE ON "public"."qy_courses" TO "anon";
GRANT INSERT ON "public"."qy_courses" TO "anon";
GRANT SELECT ON "public"."qy_courses" TO "anon";
GRANT UPDATE ON "public"."qy_courses" TO "anon";
GRANT DELETE ON "public"."qy_courses" TO "authenticated";
GRANT INSERT ON "public"."qy_courses" TO "authenticated";
GRANT SELECT ON "public"."qy_courses" TO "authenticated";
GRANT UPDATE ON "public"."qy_courses" TO "authenticated";
GRANT DELETE ON "storage"."objects" TO "anon";
GRANT INSERT ON "storage"."objects" TO "anon";
GRANT SELECT ON "storage"."objects" TO "anon";
GRANT UPDATE ON "storage"."objects" TO "anon";
GRANT DELETE ON "storage"."objects" TO "authenticated";
GRANT INSERT ON "storage"."objects" TO "authenticated";
GRANT SELECT ON "storage"."objects" TO "authenticated";
GRANT UPDATE ON "storage"."objects" TO "authenticated";
