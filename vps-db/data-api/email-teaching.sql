BEGIN;
CREATE TABLE IF NOT EXISTS public.email_teaching (LIKE public.email_universities INCLUDING DEFAULTS INCLUDING IDENTITY INCLUDING INDEXES);
INSERT INTO public.email_lists(list_key, mailbox, label, table_name, done_table, pos, steps, col_map)
SELECT 'teaching', 'maria', 'Teaching', 'email_teaching', NULL, 3, 4, col_map
FROM public.email_lists WHERE list_key = 'universities' AND mailbox = 'maria'
ON CONFLICT (list_key) DO NOTHING;
COMMIT;
