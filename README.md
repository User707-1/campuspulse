# CampusPulse — Ready-to-Deploy Vercel Package

## Files Included
- `index.html` — Complete CampusPulse web app (Attendance & Safe Bunk Tracker, CGPA Planner, ATS Resume Roaster, Notes-to-Quiz Studio, and CampusAI connected to `/api/chat`).
- `api/chat.js` — Vercel Serverless Function that securely calls Gemini 2.5 Flash using your hidden `GEMINI_API_KEY`.

## Deploy Live in 2 Minutes (Free)
1. Unzip this folder.
2. Create a new repository on [GitHub](https://github.com/new) named `campuspulse`.
3. Upload `index.html` and the `api` folder (containing `chat.js`) to the repo and commit.
4. Go to [Vercel](https://vercel.com) -> **Add New -> Project** -> Import `campuspulse`.
5. Before clicking Deploy, expand **Environment Variables** and add:
   - **Name:** `GEMINI_API_KEY`
   - **Value:** Your API key from [Google AI Studio](https://aistudio.google.com/apikey)
6. Click **Deploy** — your live website will be ready in ~30 seconds!
