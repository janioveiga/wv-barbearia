-- SOMENTE em instância descartável de Postgres sem Supabase
create schema auth;
create table auth.users (id uuid primary key,email text, phone text,email_confirmed_at timestamptz,phone_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$
select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth to authenticated,anon;
alter default privileges in schema public grant all on tables to authenticated,anon;
