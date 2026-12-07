# CampusConnect Pro

A campus lost-and-found application with Supabase authentication, reports, image uploads, smart match suggestions, and live report updates.

## Run locally

```bash
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:3000`. Without Supabase environment variables, the app explicitly runs in **demo mode**; reports are saved only in the current browser and there is no real account or cross-device sync.

## Enable real accounts and live data

1. Create a Supabase project.
2. In the Supabase SQL editor, run `supabase/schema.sql`.
3. Copy `.env.example` to `.env` and set your project URL and **publishable/anon key**:

   ```env
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-public-anon-key
   ```

4. Restart the Vite server and create an account from the app.
5. Confirm the email if email confirmation is enabled in Supabase Auth.

The schema creates a private profile per account, public item reports, a public-read `item-images` bucket with authenticated uploads restricted to each user's folder, basic claim tables and RLS, and Realtime publication for item changes. Configure email templates and allowed redirect URLs in Supabase Auth before deployment.

### Granting an administrator

Admin status is never inferred from an email address. Grant it intentionally from the Supabase SQL editor using a trusted operator account:

```sql
update public.profiles set role = 'admin' where email = 'admin@your-campus.edu';
```

The browser cannot self-assign this role. RLS policies enforce authorization even if a client bypasses the UI.

## Live behavior and limitations

- Reports are read from Supabase and subscribed through Postgres Changes; new and updated reports appear for connected users without reloading.
- The current smart matcher is a local text-similarity suggestion, not AI or proof of ownership.
- The claims table and policies are ready for a dedicated claim-request UI; claims are not yet submitted from this interface.
- Admin moderation buttons update report status only for an authorized admin.
- Photos are publicly viewable. Do not upload sensitive images, IDs, financial information, or private proof of ownership.
- Demo mode is for local evaluation only and must not be used as an authentication substitute.

## Commands

- `npm run dev` — local development server
- `npm run build` — production build
- `npm run preview` — preview production assets
