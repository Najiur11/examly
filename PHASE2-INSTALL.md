# Examly · ধাপ ২ বসানোর নিয়ম

## ১. ফাইল বসান
ZIP-এর সব ফাইল `D:\Examly`-তে extract করুন, "Replace" দিন।

## ২. নতুন প্যাকেজ ইনস্টল করুন (জরুরি)
`npm run dev` চলতে থাকলে টার্মিনালে Ctrl + C দিয়ে বন্ধ করুন, তারপর:
```
npm install
npm run dev
```
নতুন প্যাকেজ: katex (গাণিতিক সূত্র), read-excel-file (Excel), mammoth (Word)।

## ৩. ডেটাবেস আপডেট করুন (জরুরি)
Supabase → SQL Editor → New query → `supabase/006_phase2.sql`-এর পুরো লেখা বসিয়ে Run।
"destructive operation" সতর্কবার্তা এলে "Run this query" দিন। এতে কোনো ডেটা মুছবে না।
এটা ছবি আর ফাইল রাখার জায়গাও (Storage bucket) নিজে থেকে বানিয়ে দেবে।

## ৪. ঠিক থাকলে GitHub-এ দিন
```
git add .
git commit -m "Phase 2: question types, import, marking, analysis, practice, adaptive, progress"
git push
```
