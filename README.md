# CampusConnect Pro

Smart Lost and Found System with Supabase and intelligent item matching.

## Current features

- Vite-powered single-page campus dashboard
- Lost and found report creation
- Text search and lost/found filtering
- Token-based intelligent match suggestions
- Student and admin interface foundations
- Responsive design
- Starter Supabase authentication and row-level security schema

## Advanced upgrade included

- A more complete architecture for Supabase-backed operations
- Improved matching with item, description, location, and distinguishing-detail signals
- Secure claim and moderation workflows in the schema
- Image storage references
- Production configuration documentation

## Local setup

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Supabase setup

1. Create a Supabase project.
2. Run `supabase/schema.sql` in the Supabase SQL editor.
3. Create a public Storage bucket named `item-images`.
4. Copy `.env.example` to `.env`.
5. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
6. Restart the development server.

## Scripts

- `npm run dev` - start the local development server
- `npm run build` - create a production build
- `npm run preview` - preview the production build
