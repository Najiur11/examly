<div align="center">

<img src="docs/banner.png" alt="Examly: online exams that grade themselves" width="100%" />

<h1>Examly</h1>

<p><b>An open-source online exam platform for schools, colleges, coaching centres and teachers.</b><br/>
Build question papers, run timed exams, grade them automatically and follow every student's progress, in five languages.</p>

[![CI](https://github.com/Najiur11/examly/actions/workflows/ci.yml/badge.svg)](https://github.com/Najiur11/examly/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20RLS-3FCF8E?logo=supabase&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)
![Languages](https://img.shields.io/badge/languages-EN%20%C2%B7%20BN%20%C2%B7%20ZH%20%C2%B7%20ES%20%C2%B7%20AR-3346e0)
![License](https://img.shields.io/badge/license-MIT-blue)

[Live demo](#-live-demo) · [Features](#-features) · [Screenshots](#-screenshots) · [Languages](#-five-languages) · [Getting started](#-getting-started) · [Architecture](#-architecture)

</div>

---

## ✨ Highlights

- 📝 **Question papers the way schools write them**: sections, creative questions (সৃজনশীল) with parts, MCQ, short answers, matching, ordering, coding and more.
- ⏱️ **Calm exam screen** with a live timer, answers saved on every click (even offline) and automatic submission when time runs out.
- ✅ **Instant grading** with negative marking, plus manual marking for written answers.
- 📊 **Results that teach**: score distribution, question analysis (difficulty, discrimination, most-picked wrong option) and fair-play flags.
- 🤖 **AI question writer**: turn a topic, notes or a whole PDF question paper into editable questions, with automatic fallback across free AI providers.
- 🌍 **Five languages**, including full right-to-left Arabic.
- 🏫 **Institutes** with their own name and logo, teacher approval and student codes.
- 🔐 **Secure by design**: Row Level Security on every table, and correct answers never reach the browser.

## 🚀 Live demo

> **👉 [examly-sigma.vercel.app](https://examly-sigma.vercel.app)**

On the home page or the login page, press **Teacher**, **Student** or **Parent** under *Try the live demo*. No sign-up is needed, and the sample data resets every few hours.

## 📸 Screenshots

<table>
  <tr>
    <td width="50%"><b>Home page</b><br/><img src="docs/screenshots/landing.png" alt="Home page" /></td>
    <td width="50%"><b>Teacher dashboard</b><br/><img src="docs/screenshots/teacher-dashboard.png" alt="Teacher dashboard" /></td>
  </tr>
  <tr>
    <td><b>Question paper builder</b> (creative + MCQ, with the institute’s logo)<br/><img src="docs/screenshots/paper-builder.png" alt="Question paper builder" /></td>
    <td><b>Student taking an exam</b><br/><img src="docs/screenshots/exam.png" alt="Exam screen" /></td>
  </tr>
  <tr>
    <td><b>Results</b> with score distribution and fair-play flags<br/><img src="docs/screenshots/report.png" alt="Results" /></td>
    <td><b>Question analysis</b><br/><img src="docs/screenshots/analysis.png" alt="Question analysis" /></td>
  </tr>
</table>

### 📱 On a phone

<img src="docs/screenshots/mobile.png" alt="Examly on mobile" width="100%" />

## 🌍 Five languages

English · বাংলা · 中文 · Español · العربية

Every screen, button, message and error is translated, and dates and numbers follow the language. Arabic switches the whole layout to right-to-left.

<img src="docs/screenshots/languages.png" alt="Examly in Bangla, Chinese, Spanish and Arabic" width="100%" />

<sub>Screenshots use sample data. The colleges and logos shown are made up for the demo.</sub>

## 🧩 Features

<details open>
<summary><b>For teachers</b></summary>

- **Classes** with short join codes.
- **Question bank** with folders, topics, difficulty levels and reuse across exams.
- **Many question types**: MCQ (single and multiple answers), true/false, fill in the blanks, short answer, essay, file upload, matching, ordering, creative questions with a shared stimulus, and coding questions with hidden test cases.
- **Question paper builder** with sections, instructions, drag-and-drop ordering and ready-made paper templates.
- **Rich editor** (TipTap) for tables, images, colours and math (KaTeX).
- **Bulk import** from Excel, CSV, Word or pasted text.
- **AI assistant**: draft questions from a topic, notes or a PDF, read a whole printed paper, and suggest marks for written answers. Everything is reviewed before saving.
- **Exam settings**: time window, time limit, negative marking, shuffling, a random subset per student, practice and adaptive modes.
- **Results & reports**: auto-grading, manual marking, charts, question analysis, Excel export, printable report and student review requests.
- **REST API** with personal API keys (`/api/v1/...`).
</details>

<details>
<summary><b>For students</b></summary>

- Join a class or an institute with a code, see upcoming exams and get reminders.
- **Exam screen** with a live countdown, answers saved on every click (offline too) and automatic submission.
- Review answers with explanations once results are published.
- **Progress page** with charts, weak topics, badges and a verifiable **certificate** (QR code).
</details>

<details>
<summary><b>For parents</b></summary>

- Link a child with their parent code and follow their exams and published results.
</details>

<details>
<summary><b>For institutes</b></summary>

- A workspace with the institute’s own name and logo (shown on dashboards and question papers).
- Separate teacher and student codes; teachers need admin approval.
- Admin pages for people, classes, exams and settings.
</details>

<details>
<summary><b>Platform</b></summary>

- **Roles**: super admin, institute admin, teacher, student and parent.
- **Five languages** with right-to-left support.
- **One-click demo** accounts with sample data.
- Email + password and **Google sign-in**.
- In-app and browser **notifications**, and email (Resend).
- **Fair play**: one device per attempt, copy blocking, full-screen and tab tracking, optional webcam snapshots.
- **Accessibility**: keyboard shortcuts, larger text sizes, light/dark theme.
- **Installable PWA** with an offline page.
- Super admin pages for users, institutes, classes, activity log and AI provider keys.
</details>

## 🏗️ Architecture

```mermaid
flowchart LR
  B["Browser<br/>React 19 client components"] -->|Server Actions| N["Next.js 16 server<br/>Server Components · i18n · AI"]
  N -->|supabase-js + user session| DB[("Supabase Postgres<br/>Row Level Security<br/>security-definer grading")]
  N -->|service key, server only| K[("AI keys · demo reset")]
  N --> AI["AI providers<br/>Gemini · Groq · OpenRouter · xAI · Mistral…"]
  N --> E["Resend email"]
  DB --> S["Supabase Storage<br/>images · logos · uploads"]
```

- **Row Level Security everywhere.** Every table has policies, so a user can only read or change their own data (or their institute's).
- **Answers never reach the browser.** Correct answers stay in the database; attempts are graded by `security definer` Postgres functions.
- **Server-only secrets.** AI keys live in a table only the service role can read. Teachers use AI without ever seeing a key.
- **Sanitised rich text.** Editor HTML is cleaned on the server before it is saved or shown.
- **Hashed API keys.** Personal API keys are shown once and stored as hashes.
- **Safe demo.** Demo accounts sign in with a one-time server token, can’t use AI or send email, and their data is rebuilt by a database function every few hours.

### Translations
English text is the translation key. `lib/i18n.ts` holds the language list; the dictionaries in `lib/i18n/` are loaded on the server only, so each visitor downloads just their own language. Missing translations fall back to English. Adding a language means one dictionary file and one line in `LANGS`.

### Project structure

```
app/            Routes: teacher, student, parent, institute, admin, exam, api/v1
components/     UI components, grouped by role
lib/            Data access, grading helpers, AI, demo, parsing
lib/i18n/       Translations (Bangla, Chinese, Spanish, Arabic)
utils/supabase/ Supabase clients for server, browser and the proxy
supabase/       SQL migrations, run in order (see supabase/README.md)
public/         PWA icons, service worker, offline page
docs/           Screenshots and images for this README
```

## 🛠️ Tech stack

| Area | Tools |
|---|---|
| Framework | Next.js 16 (App Router, Server Components, Server Actions), React 19, TypeScript |
| Styling | Tailwind CSS 4 |
| Database & auth | Supabase (Postgres, Row Level Security, Storage, Auth with Google OAuth) |
| Editor | TipTap 3, KaTeX, sanitize-html |
| Files | read-excel-file, write-excel-file, mammoth (Word), pdf.js |
| AI | Google Gemini and OpenAI-compatible providers with automatic fallback |
| Email | Resend |
| CI | GitHub Actions (lint, typecheck, build) |

## 🏁 Getting started

### 1. Requirements
- Node.js 20 or newer
- A free [Supabase](https://supabase.com) project

### 2. Install

```bash
git clone https://github.com/Najiur11/examly.git
cd examly
npm install
cp .env.example .env.local
```

Fill in `.env.local`:

| Variable | Where to find it | Required |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API | Yes |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project Settings → API Keys (publishable) | Yes |
| `SUPABASE_SECRET_KEY` | Supabase → Project Settings → API Keys (secret). Server only, never commit it | For AI and demo |
| `RESEND_API_KEY` | [resend.com](https://resend.com) → API Keys | For emails |
| `EMAIL_FROM` | A sender address verified in Resend | For emails |
| `NEXT_PUBLIC_SITE_URL` | The public URL, e.g. `http://localhost:3000` | Yes |
| `DEMO_MODE` | `1` shows the one-click demo buttons | No |

### 3. Set up the database
Open **Supabase → SQL Editor** and run the files in `supabase/` in number order (`001` to `013`). Run `007_roles.sql` **on its own**. See [`supabase/README.md`](supabase/README.md).

### 4. Run

```bash
npm run dev
```

Open http://localhost:3000 and create an account.

### 5. Make yourself super admin

```sql
update profiles set role = 'admin' where email = 'you@example.com';
```

Sign in again to see the admin pages. For AI features, open **Admin → AI settings** and add a key from any supported provider (Gemini has a free tier).

### Deploy

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FNajiur11%2Fexamly&env=NEXT_PUBLIC_SUPABASE_URL,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,SUPABASE_SECRET_KEY,NEXT_PUBLIC_SITE_URL,DEMO_MODE)

Add the same environment variables in Vercel, then add your Vercel URL under **Supabase → Authentication → URL Configuration**.

## 📜 Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run start` | Run the production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript check |

## 🗺️ Roadmap

- [x] Question papers, exams, auto-grading and analysis
- [x] Institutes, parents and certificates
- [x] AI question writer with multiple providers
- [x] Five languages with right-to-left support
- [x] One-click demo
- [ ] Live proctoring dashboard for teachers
- [ ] More languages (Hindi, Urdu, French)
- [ ] Mobile app wrapper

## 🤝 Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first. To report a security problem, see [SECURITY.md](SECURITY.md).

## 📄 License

[MIT](LICENSE) © Najiur11
