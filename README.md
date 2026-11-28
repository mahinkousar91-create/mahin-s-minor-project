# EcoSort AI – Frontend

A React + Vite frontend starter for the EcoSort AI smart waste-management project.

## Run locally
1. Install Node.js (LTS).
2. Extract this ZIP.
3. Open a terminal in this folder.
4. Run:
   ```bash
   npm install
   npm run dev
   ```
5. Open the local URL printed by Vite (usually http://localhost:5173).

## Build for deployment
```bash
npm run build
```
Vite creates the production site in `dist/`.

## Current status
This is a frontend-first preview. It includes navigation and interactive UI flows, but it does **not** yet have a connected database, real authentication, persistent report storage, live map data, live centre listings, or a real AI model. Demo statistics and sample records are labelled as preview content.

## Planned backend
Supabase will provide:
- Authentication and user profiles / roles
- PostgreSQL tables for reports, scans, partners, rewards and centres
- Storage for uploaded images
- Row Level Security policies
- Edge Functions for secure OpenAI Vision and chatbot calls

Never put a Supabase service-role key or OpenAI secret key in browser-side code.
