do $$ begin create role authenticated; exception when others then null; end $$;
do $$ begin create role anon; exception when others then null; end $$;
do $$ begin create role service_role; exception when others then null; end $$;
create table if not exists public.companies (id uuid primary key);
create table if not exists public.profiles (id uuid primary key, full_name text);
