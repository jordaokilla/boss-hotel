create schema auth; create schema hotel;
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('t.uid', true),'')::uuid $$;
create table public.billing_products (id uuid primary key default gen_random_uuid(), company_id uuid, name text, price numeric, promo_price numeric, promo_until date, vat_rate numeric default 0, tax_exemption_code text, image_url text, is_active boolean default true);
create function public.product_current_price(p numeric, pp numeric, pu date) returns numeric language sql as $$ select coalesce(case when pp is not null and (pu is null or pu >= current_date) then pp end, p) $$;
create table hotel.definicoes (id uuid primary key default gen_random_uuid(), company_id uuid default gen_random_uuid(), codigo text);
create table hotel.tipos (id uuid primary key default gen_random_uuid(), company_id uuid, hotel_id uuid references hotel.definicoes, product_id uuid, nome text, descricao text, capacidade int default 2, visivel_online boolean default true, activo boolean default true, ordem int default 0);
create table hotel.quartos (id uuid primary key default gen_random_uuid(), company_id uuid, hotel_id uuid, tipo_id uuid references hotel.tipos, nome text, piso text, nota text, limpeza text default 'limpo', limpeza_em timestamptz, limpeza_por uuid, activo boolean default true, ordem int default 0, unique (hotel_id, nome));
create table hotel.hospedes (id uuid primary key default gen_random_uuid(), nome text);
create table hotel.reservas (id uuid primary key default gen_random_uuid(), company_id uuid, hotel_id uuid, numero bigint, hospede_id uuid references hotel.hospedes, tipo_id uuid references hotel.tipos, quarto_id uuid references hotel.quartos, entrada date, saida date, adultos int default 1, criancas int default 0, estado text, criado_em timestamptz default clock_timestamp(), actualizado_em timestamptz);
create function hotel._hoje() returns date language sql as $$ select coalesce(nullif(current_setting('t.hoje', true),'')::date, current_date) $$;
create function hotel._exige(variadic p text[]) returns hotel.definicoes language plpgsql as $$
declare d hotel.definicoes; begin
  if not (current_setting('t.papel') = any(p)) then raise exception 'Sem permissão.'; end if;
  select * into d from hotel.definicoes where id = current_setting('t.hotel')::uuid; return d; end $$;
create function hotel._papel() returns text language sql as $$ select current_setting('t.papel') $$;
create function hotel._trancar(uuid) returns void language sql as $$ select $$;
create function hotel._preco_final(n numeric, t numeric) returns numeric language sql as $$ select round(n * (1 + coalesce(t,0)/100), 2) $$;
create function hotel._hotel_publico(c text) returns hotel.definicoes language sql as $$ select * from hotel.definicoes where codigo = c $$;
create function hotel._ip() returns text language sql as $$ select null::text $$;
create function hotel._limite(text, int, int) returns boolean language sql as $$ select true $$;
create function hotel.tipos() returns jsonb language plpgsql as $$
declare v_def hotel.definicoes := hotel._exige('gerente','recepcao','limpeza');
begin return coalesce((select jsonb_agg(hotel._tipo(t, true) order by t.ordem, t.nome) from hotel.tipos t where t.hotel_id = v_def.id), '[]'); end $$;
set check_function_bodies = off;
create function hotel.limpeza_quartos() returns jsonb language sql as $$ select hotel.limpeza_lista() $$;
