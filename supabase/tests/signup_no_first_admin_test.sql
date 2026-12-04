-- Regression: public signup in an EMPTY default tenant cannot grant admin.
-- Only local/CI fixture databases may run this file; everything rolls back.
BEGIN;
SELECT plan(10);

UPDATE public.tenants SET is_default = false WHERE is_default;
INSERT INTO public.tenants (id, slug, name, is_default)
VALUES ('5f040000-0000-0000-0000-000000000001',
        'signup-no-first-admin-test', 'Signup security test', true);

SELECT is((SELECT count(*)::int FROM public.profiles
  WHERE tenant_id = '5f040000-0000-0000-0000-000000000001'), 0,
  'fixture default tenant has no profiles');

SAVEPOINT plain_signup;
INSERT INTO auth.users (id, email) VALUES
  ('5f040000-0000-0000-0000-000000000002', 'first-plain@signup.test');
SELECT is((SELECT array_agg(role ORDER BY role) FROM public.user_roles
  WHERE user_id = '5f040000-0000-0000-0000-000000000002'),
  ARRAY['user']::public.app_role[], 'first public account receives only user');
SELECT is((SELECT tenant_id FROM public.profiles
  WHERE id = '5f040000-0000-0000-0000-000000000002'),
  '5f040000-0000-0000-0000-000000000001'::uuid,
  'first public account stays in the default tenant');
ROLLBACK TO SAVEPOINT plain_signup;

SAVEPOINT spoof_signup;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('5f040000-0000-0000-0000-000000000003', 'first-spoof@signup.test',
   '{"signup_type":"staff","role":"admin","tenant_slug":"signup-attacker"}');
SELECT is((SELECT array_agg(role ORDER BY role) FROM public.user_roles
  WHERE user_id = '5f040000-0000-0000-0000-000000000003'),
  ARRAY['user']::public.app_role[], 'first account cannot spoof staff or admin');
SELECT is((SELECT count(*)::int FROM public.tenants
  WHERE slug LIKE 'signup-attacker%'), 0,
  'untrusted staff metadata creates no tenant');
ROLLBACK TO SAVEPOINT spoof_signup;

SAVEPOINT reader_signup;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('5f040000-0000-0000-0000-000000000004', 'first-reader@signup.test',
   '{"signup_type":"reader","first_name":"Test","last_name":"Reader","phone":"123456789","job_title":"Analyst"}');
SELECT is((SELECT array_agg(role ORDER BY role) FROM public.user_roles
  WHERE user_id = '5f040000-0000-0000-0000-000000000004'),
  ARRAY['user']::public.app_role[], 'explicit first reader remains user');
SELECT is((SELECT phone FROM public.profiles
  WHERE id = '5f040000-0000-0000-0000-000000000004'), '123456789',
  'profile fields still persist during registration');
ROLLBACK TO SAVEPOINT reader_signup;

INSERT INTO auth.users (id, email, raw_app_meta_data) VALUES
  ('5f040000-0000-0000-0000-000000000005', 'provisioned@signup.test',
   '{"signup_type":"staff","tenant_slug":"signup-trusted-staff","tenant_name":"Trusted staff"}');
SELECT is((SELECT array_agg(role ORDER BY role) FROM public.user_roles
  WHERE user_id = '5f040000-0000-0000-0000-000000000005'),
  ARRAY['admin']::public.app_role[], 'trusted staff provisioning remains admin');
SELECT is((SELECT tenant_id FROM public.profiles
  WHERE id = '5f040000-0000-0000-0000-000000000005'),
  (SELECT id FROM public.tenants WHERE slug = 'signup-trusted-staff'),
  'trusted administrator belongs to the provisioned tenant');
SELECT ok(NOT has_function_privilege('anon', 'public.handle_new_user()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE'),
  'signup trigger cannot be called directly by public users');

SELECT * FROM finish();
ROLLBACK;