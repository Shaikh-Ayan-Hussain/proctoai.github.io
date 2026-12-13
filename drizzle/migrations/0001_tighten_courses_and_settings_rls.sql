DROP POLICY IF EXISTS "courses read" ON public.courses;
CREATE POLICY "courses read" ON public.courses
  FOR SELECT
  TO authenticated
  USING (
    teacher_id = auth.uid()
    OR public.is_enrolled(id)
    OR public.has_role(auth.uid(), 'admin')
  );

DROP POLICY IF EXISTS "settings read" ON public.system_settings;
CREATE POLICY "settings read" ON public.system_settings
  FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR setting_key = 'camera_policy'
  );