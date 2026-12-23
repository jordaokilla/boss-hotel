-- Acrescenta à réplica da auditoria (../auditoria/00_base_local.sql) o que a migração das tarifas usa: tabelas e
-- colunas lidas da produção a 23/12/2026, o gatilho de preço de antes (cópia da produção) e substitutos simples das
-- funções públicas (_hotel_publico, _limite, _ip, _hospede, _numero, _mensagem).
create table public.companies (id uuid primary key);
create table public.profiles (id uuid primary key, full_name text);
alter table public.billing_products add column image_url text, add column tax_exemption_code text;
alter table hotel.definicoes add column telefone text, add column email_reservas text, add column morada text,
  add column hora_entrada time default '14:00', add column hora_saida time default '12:00', add column codigo_publico text;
create table hotel.conta_linhas (id uuid primary key default gen_random_uuid(), reserva_id uuid, product_id uuid, descricao text,
  quantidade numeric, preco_unitario numeric, taxa_iva numeric, codigo_isencao text, criado_em timestamptz default now(),
  origem text default 'hotel', anulada boolean default false);
create table hotel.mensagens (id uuid primary key default gen_random_uuid(), reserva_id uuid, tipo text, para text,
  tentativas int default 0, enviado_em timestamptz, criado_em timestamptz default now());
create table hotel.aparelho_reservas (hotel_id uuid primary key, aparelho uuid, nome text, definido_em timestamptz);

create function hotel._unitario(p_total numeric, p_taxa numeric) returns numeric language plpgsql immutable as $$
declare u numeric := round(p_total / (1 + coalesce(p_taxa, 0) / 100), 2);
begin
  while u > 0 and u + hotel._iva(u, p_taxa) > p_total loop u := u - 0.01; end loop;
  while (u + 0.01) + hotel._iva(u + 0.01, p_taxa) <= p_total loop u := u + 0.01; end loop;
  return greatest(u, 0);
end $$;
create function hotel._numero(p_hotel uuid) returns bigint language sql as $$
  update hotel.definicoes set ultimo_numero = ultimo_numero + 1 where id = p_hotel returning ultimo_numero $$;
create function hotel._hospede(p_def hotel.definicoes, p_id uuid, p_nome text, p_tel text, p_email text) returns uuid language plpgsql as $$
declare v uuid; begin
  if p_id is not null then return p_id; end if;
  insert into hotel.hospedes (hotel_id, nome, telefone, email) values (p_def.id, p_nome, p_tel, p_email) returning id into v; return v; end $$;
create function hotel._hotel_publico(p_codigo text) returns hotel.definicoes language sql as $$
  select * from hotel.definicoes where codigo_publico = p_codigo $$;
create function hotel._ip() returns text language sql as $$ select null::text $$;
create function hotel._limite(text, int, int) returns boolean language sql as $$ select true $$;
create function hotel._digitos(text) returns text language sql as $$ select regexp_replace($1, '\D', '', 'g') $$;
create function hotel._mensagem(r hotel.reservas, p_tipo text) returns void language sql as $$
  insert into hotel.mensagens (reserva_id, tipo, para) values (r.id, p_tipo, 'x') $$;

-- O gatilho de preço de antes desta migração (cópia da produção).
create function hotel._reservas_preco() returns trigger language plpgsql as $$
declare b record;
begin
  if tg_op = 'INSERT' or new.tipo_id is distinct from old.tipo_id or new.preco_noite is distinct from old.preco_noite
     or new.preco_liquido is null then
    select round(public.product_current_price(p.price, p.promo_price, p.promo_until), 2) as liquido,
           coalesce(p.vat_rate, 0) as taxa, nullif(btrim(coalesce(p.tax_exemption_code, '')), '') as isencao
      into b from hotel.tipos t join public.billing_products p on p.id = t.product_id where t.id = new.tipo_id;
    new.preco_liquido := b.liquido; new.taxa_iva := b.taxa; new.codigo_isencao := b.isencao;
    new.preco_noite := hotel._preco_final(b.liquido, b.taxa);
  end if;
  return new;
end $$;
create trigger reservas_preco before insert or update on hotel.reservas for each row execute function hotel._reservas_preco();

-- Dados de antes da migração: uma reserva antiga a 11 400 Kz a noite (10 000 + IVA 14%), em casa.
insert into public.companies values ('00000000-0000-0000-0000-00000000c0c0');
insert into public.profiles values ('00000000-0000-0000-0000-0000000000f1', 'Rosa Recepção'), ('00000000-0000-0000-0000-0000000000f2', 'Gil Gerente');
update hotel.definicoes set company_id = '00000000-0000-0000-0000-00000000c0c0', codigo_publico = 'teste';
