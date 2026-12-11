# Security policy

## Reporting a problem

Please **do not open a public issue** for security problems.
Instead, use GitHub's [private vulnerability reporting](https://github.com/Najiur11/examly/security/advisories/new) for this repository.

Include what you found, how to reproduce it and what an attacker could do. You will get a reply as soon as possible.

## What is in scope

- Reading or changing another user's data (Row Level Security bypass)
- Seeing correct answers before results are published
- Exposure of AI provider keys or the Supabase secret key
- Cross-site scripting through questions, papers or comments

## Running your own copy

- Keep `SUPABASE_SECRET_KEY` on the server only and never commit `.env.local`.
- Run every migration in `supabase/`; they create the access policies.
- If a key is ever leaked, rotate it in Supabase or with the AI provider right away.
