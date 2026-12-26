-- pgTAP: `posts.updated_at` a stempel monitora linków (migracja 20261226100000).

BEGIN;
SELECT plan(3);

INSERT INTO public.tenants (id, slug, name) VALUES
  ('b1111111-1111-4111-8111-111111111111', 'updated-at', 'Updated at');
INSERT INTO public.pages (id, tenant_id, slug, title_pl, status) VALUES
  ('b1aaaaaa-0000-4000-8000-0000000000a1', 'b1111111-1111-4111-8111-111111111111',
   'updated-at-blog', 'Analizy', 'published');
INSERT INTO public.posts (id, tenant_id, parent_page_id, slug, title_pl, status, updated_at) VALUES
  ('b1bbbbbb-0000-4000-8000-0000000000b1', 'b1111111-1111-4111-8111-111111111111',
   'b1aaaaaa-0000-4000-8000-0000000000a1', 'updated-at-post', 'Wpis', 'published',
   '2026-01-02T03:04:05Z');

UPDATE public.posts SET outbound_links_checked_at = now()
 WHERE id = 'b1bbbbbb-0000-4000-8000-0000000000b1';
SELECT is(
  (SELECT updated_at FROM public.posts WHERE id = 'b1bbbbbb-0000-4000-8000-0000000000b1'),
  '2026-01-02T03:04:05Z'::timestamptz,
  'sprawdzenie linków nie zmienia daty modyfikacji'
);
SELECT isnt(
  (SELECT outbound_links_checked_at FROM public.posts WHERE id = 'b1bbbbbb-0000-4000-8000-0000000000b1'),
  NULL,
  'stempel sprawdzenia się zapisał'
);

UPDATE public.posts SET title_pl = 'Wpis po zmianie'
 WHERE id = 'b1bbbbbb-0000-4000-8000-0000000000b1';
SELECT is(
  (SELECT updated_at FROM public.posts WHERE id = 'b1bbbbbb-0000-4000-8000-0000000000b1'),
  now(),
  'zmiana treści ustawia datę modyfikacji'
);

SELECT * FROM finish();
ROLLBACK;
