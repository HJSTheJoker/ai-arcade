-- Allow guest identities that are not tied to auth.users.
alter table public.profiles
  drop constraint if exists profiles_id_fkey;
