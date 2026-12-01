# EcoSort AI

React + Vite waste management prototype with Supabase reports, private image storage, municipal officer role-based dashboard, and Supabase Edge Functions for AI waste classification and Eco Assistant.

## Frontend setup

1. Copy `.env.example` to `.env` for local development and fill in the Supabase Project URL and publishable/anon key.
2. Run `npm install`.
3. Run `npm run dev`.
4. Build check: `npm run build`.

On Vercel, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under Project Settings > Environment Variables, then redeploy.

## Supabase setup

1. Run `supabase/setup.sql` in Supabase SQL Editor.
2. Create a Municipal Officer in Authentication > Users. Copy its Auth UID and run the final profile INSERT statement documented at the bottom of `supabase/setup.sql` after replacing the placeholder.
3. Add `OPENAI_API_KEY` under Supabase Project Settings > Edge Functions > Secrets (or Function Secrets).
4. Deploy both functions from the project root with Supabase CLI:

```bash
supabase functions deploy classify-waste
supabase functions deploy eco-assistant
```

If deploying through CLI for the first time, link the project with `supabase link --project-ref YOUR_PROJECT_REF` and log in using `supabase login`.

## Features and limitations

- Citizen waste reports are inserted into `waste_reports`; uploaded images are stored in the private `waste-images` bucket.
- Municipal officers can view reports, open private images through short-lived signed URLs, and update report status.
- AI Scanner and Eco Assistant require a valid OpenAI API key stored only as a Supabase Edge Function secret.
- Recycling centre and partner listings, rewards, and some overview cards remain illustrative content. They are not represented as verified live services or real transactions.
- Citizen-facing report history is currently session-local; public users cannot read all reports. Officer access is restricted by RLS.
