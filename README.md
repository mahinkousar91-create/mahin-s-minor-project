# EcoSort AI – Smart Waste Management

React + Vite frontend, Supabase (Auth, Postgres, Storage, Edge Functions) backend, Google Gemini for AI.

| Feature | How it works |
|---|---|
| **AI Waste Scanner** | Image → Edge Function `scan-waste` → Gemini Vision → structured JSON (category, confidence, identification, reasoning, disposal, recycling) |
| **Eco Assistant** | Chat → Edge Function `eco-chat` → Gemini (last 10 messages sent as history) |
| **Citizen reports** | Form + photo → private Storage bucket `waste-images` + table `waste_reports` |
| **Report tracking** | Each browser gets a private *anonymous* Supabase session; Row Level Security lets it read only its own reports. Status updates arrive via Realtime, on tab focus, and a 60 s refresh |
| **Officer portal** | Email/password login → role checked against `profiles` → view all reports, signed image links, update status |

## 1. Run locally
```bash
npm install
cp .env.example .env      # then fill in the two values
npm run dev
```
`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are in Supabase → Project Settings → API. (The anon key is public by design; security comes from Row Level Security.)

## 2. Set up Supabase (one time)
1. **Enable anonymous sign-ins**: Authentication → Sign In / Providers → *Allow anonymous sign-ins*.
2. Open **SQL Editor**, paste all of `supabase/schema.sql`, and run it. It is safe to re-run. It creates the tables, RLS policies, the private 5 MB image-only bucket and Realtime. ⚠️ It *replaces* any existing policies on `profiles`, `waste_reports` and on the `waste-images` bucket.
3. **Create an officer**: Authentication → Users → *Add user* (tick *Auto Confirm*), then run the `insert into public.profiles …` snippet at the bottom of `schema.sql` with that email.

## 3. Deploy the AI functions
Get a free key at <https://aistudio.google.com/apikey>, then:
```bash
npm i -g supabase            # or: npx supabase ...
supabase login
supabase link --project-ref YOUR-PROJECT-REF
supabase secrets set GEMINI_API_KEY=your_key_here
supabase functions deploy eco-chat
supabase functions deploy scan-waste
```
The key exists only as a Supabase secret – it is never in the frontend or repository.
Optional secrets if Google renames/retires a model: `GEMINI_MODEL` (default `gemini-2.5-flash`) and `GEMINI_FALLBACK_MODEL` (default `gemini-2.5-flash-lite`).

**Function API** (both require the caller's Supabase JWT, which the app sends automatically):
- `eco-chat`: `{ message, history?: [{role:"user"|"assistant", text}] }` → `{ reply }`
- `scan-waste`: `{ image: <base64>, mimeType }` → `{ category, confidence, identification, reasoning, disposal_instructions, recycling_guidance }`
- Errors: `{ error: "readable message", code }` with status 400/413/422/429/500/502/503.

## 4. Deploy the website (Vercel or Netlify)
Build command `npm run build`, output directory `dist`. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables, then redeploy.

## Quotas & limits (please read)
- Gemini's **free tier is rate- and quota-limited** and the limits/models change over time. It is fine for a demo and a handful of users, **not** for unlimited public use. When the limit is hit, users see a clear "usage limit reached" message – the app never fakes an answer.
- The Edge Functions retry 503 errors, and fall back to a second model on quota/availability errors. Free-tier prompts may be used by Google to improve its products; do not upload personal images.
- Supabase's free plan also has usage limits and pauses inactive projects after about a week.

## Security notes
- No secret keys in the frontend. RLS is the real access control; the UI only reflects it.
- Citizens can insert/read only their own reports and images (folder = their user id). Only officers can read all reports and change **only** the `status` column.
- Images are validated by type and size (≤ 5 MB) in the browser, in the Edge Function (including magic-byte check) and by the Storage bucket itself.
- Citizen history is tied to the browser's anonymous session: clearing site data or switching device hides old reports. Email login for citizens would be the next upgrade.

## Still sample content
Recycling centres, partners, rewards, points and sustainability figures are illustrative placeholders (labelled as such in the UI). They have no database tables yet.

## Project structure
```
App.jsx                  citizen app (scanner, reports, tracking, chat, guide…)
MunicipalDashboard.jsx   officer login + report management
api.js                   validation, UUIDs, Edge Function helper
supabaseClient.js        citizen + officer Supabase clients
supabase/schema.sql      tables, RLS, storage
supabase/config.toml     function settings (JWT verification on)
supabase/functions/      eco-chat, scan-waste, _shared (Gemini client, CORS)
```
