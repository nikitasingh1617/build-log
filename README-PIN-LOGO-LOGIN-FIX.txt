PIN LOGO + LOCAL LOGIN REDIRECT FIX

Changed files only:
- app/page.tsx
- app/globals.css
- app/components/GlobalBrand.tsx
- lib/supabase/site-url.ts

Logo placement:
- Home: official phoenix mark in the left sidebar brand area.
- Explore, Submit, Auth and Project detail: those pages already have a left-aligned logo in their own headers.
- Messages, Profile and other routes without a local brand header: shared logo appears at the top-left.

Local OAuth redirect fix:
- The site URL helper now prefers localhost when the request is coming from localhost, even if a forwarded production host header is present.
- In Supabase Dashboard > Authentication > URL Configuration, make sure Additional Redirect URLs includes exactly:
  http://localhost:3000/auth/callback
- Keep your production URL and production callback URL there too.
- Keep the GitHub OAuth App callback URL pointing to the Supabase Auth callback URL (the URL shown by Supabase), not to localhost or Vercel.

After copying these files into the project root, restart `npm run dev`.
