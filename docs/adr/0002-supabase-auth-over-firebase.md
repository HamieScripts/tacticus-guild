# Supabase Auth rather than Firebase

Users sign in with Google or Discord through Supabase Auth, only so they can save a Home Guild; all guild data stays publicly readable. Firebase Auth was the initial preference, but our data and row level security already live in Supabase, so Firebase would add a second vendor, server-side code to set a `role` claim on every user, and extra setup for Discord.
