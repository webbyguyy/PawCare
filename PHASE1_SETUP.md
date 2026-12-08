# PawCare Phase 1 setup

## Local frontend

1. Install Node.js with npm available, then run `npm install` and `npm run dev` from the project folder.
2. Keep the project URL and publishable key in the ignored local `.env` file using `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. Add the local origin shown by Vite (normally `http://127.0.0.1:5173`) to Supabase Authentication URL Configuration as an allowed redirect URL. Password recovery returns to the site origin.

The browser uses the publishable key only. The Supabase client keeps its refreshable session in `sessionStorage`, so it survives reloads in the same tab and is cleared when that tab's session ends. No service-role key belongs in this project or in any `VITE_` variable.

## Apply the profile migration

The migration is `supabase/migrations/202611180001_profiles_roles.sql`. Apply it to the Supabase project before using account profiles and roles. It can be run from the Supabase SQL Editor as the project owner, or through the Supabase CLI after linking the project. The project URL and publishable key alone cannot apply database migrations; CLI linking requires an authenticated CLI session and database credentials.

Public registration always creates a `user` profile. After creating and verifying the intended first administrator account, bootstrap that role from the Supabase SQL Editor as the trusted project owner, replacing the placeholder email:

```sql
update public.profiles p
set role = 'administrator'
from auth.users u
where p.id = u.id
  and u.email = 'your-verified-admin-email@example.com'
  and u.email_confirmed_at is not null;
```

After this one-time trusted bootstrap, authenticated administrators can use the guarded `admin_set_pawcare_role` function. Users cannot update their own role through the profile API.
