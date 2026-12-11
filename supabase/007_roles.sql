-- =====================================================================
-- Examly · 007 · New account types: parent and admin
-- Run this on its own FIRST, then run 008_phase3.sql.
-- (Postgres needs new role names saved before other code can use them.)
-- =====================================================================
alter type user_role add value if not exists 'parent';
alter type user_role add value if not exists 'admin';
