# Contributing to Examly

Thanks for wanting to help. Bug reports, translations and small fixes are all welcome.

## Getting set up

1. Fork the repo and clone your fork.
2. Follow **Getting started** in the [README](README.md) to run Examly with your own Supabase project.
3. Create a branch: `git checkout -b fix/short-description`.

## Before you open a pull request

```bash
npm run lint
npm run typecheck
npm run build
```

All three must pass; GitHub Actions runs them on every pull request.

## Guidelines

- **Keep it simple.** Examly is used by teachers and students, not developers. Prefer plain words in the interface.
- **Translate new text.** Wrap every user-facing string in `t("...")` (server: `await getT()`, client: `useT()`), then add the same key to `lib/i18n/bn.ts`, `zh.ts`, `es.ts` and `ar.ts`. English text is the key.
- **Right-to-left.** Use logical Tailwind classes (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`) instead of left/right ones.
- **Database changes** go in a new numbered file in `supabase/` that is safe to run twice, with Row Level Security for every new table.
- **Never commit secrets.** `.env.local` is ignored; use `.env.example` for new variable names.

## Adding a language

1. Add a line to `LANGS` in `lib/i18n.ts`.
2. Copy `lib/i18n/es.ts` to a new file, translate the values, and import it in `lib/i18n-server.ts`.
3. Check the screens in that language, including long words on small phones.
