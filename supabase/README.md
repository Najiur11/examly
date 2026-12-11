# Database migrations

Run these files in **Supabase → SQL Editor**, one at a time, in this order:

| File | What it adds |
|---|---|
| `001_mvp_schema.sql` | Core tables (profiles, classes, questions, exams, attempts, answers), RLS and grading functions |
| `002_create_question.sql` | Question creation function |
| `003_student_exam.sql` | Attempt review and attempt event log |
| `004_phase1.sql` | Multi-answer questions, scheduled results publishing, exam duplication, feedback |
| `005_fixes.sql` | Fix for starting attempts |
| `006_phase2.sql` | Practice and adaptive modes, more question types, question images, retakes |
| `007_roles.sql` | New role values. **Run this file on its own** before 008 |
| `008_phase3.sql` | Integrity options (device lock, copy block, webcam), certificates, leaderboard, emails |
| `009_institutes.sql` | Institutes, invite codes, institute admins |
| `010_papers.sql` | Question papers with sections and folders |
| `011_rich_ai.sql` | Rich text for sections and questions, AI keys and settings |
| `012_ai_providers.sql` | Multiple AI providers with fallback |
| `013_demo.sql` | One-click demo accounts and their sample data (optional) |

After all files have run, make yourself super admin:

```sql
update profiles set role = 'admin' where email = 'you@example.com';
```
