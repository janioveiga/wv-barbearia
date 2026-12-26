-- SOMENTE em instância descartável de Postgres sem Supabase
create schema auth;
create table auth.users (id uuid primary key,email text, phone text,email_confirmed_at timestamptz,phone_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$
select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth to authenticated,anon;
alter default privileges in schema public grant all on tables to authenticated,anon;
-- Apenas simulação local dos níveis de sessão do Supabase Auth.
create table auth.mfa_factors(user_id uuid references auth.users(id),status text not null);
create function auth.jwt() returns jsonb language sql stable as $$
 select nullif(current_setting('request.jwt.claims',true),'')::jsonb
$$;
