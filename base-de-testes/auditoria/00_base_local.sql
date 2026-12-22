-- Réplica mínima do esquema hotel da produção (colunas lidas da produção a 22/12/2026) para provar a migração
-- 20270530090000_hotel_alterar_repor_fecho.sql num Postgres local. _exige lê o papel e o hotel de t.papel / t.hotel,
-- _hoje de t.hoje. As funções _livres, _conferir, _caucoes, _dinheiro e _reserva_json são cópias das da produção.
create extension if not exists pgcrypto;
create schema if not exists auth; create schema hotel;
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('t.uid', true),'')::uuid $$;
create table hotel.definicoes (id uuid primary key default gen_random_uuid(), company_id uuid default gen_random_uuid(), establishment_id uuid, nome text, ultimo_numero bigint default 0);
create table hotel.tipos (id uuid primary key default gen_random_uuid(), company_id uuid, hotel_id uuid, product_id uuid, nome text, descricao text, capacidade integer default 2, visivel_online boolean default true, activo boolean default true, ordem integer default 0, usa_quartos_de uuid, limite_noite integer);
create table hotel.quartos (id uuid primary key default gen_random_uuid(), company_id uuid, hotel_id uuid, tipo_id uuid, nome text, piso text, nota text, limpeza text default 'limpo', limpeza_em timestamptz, limpeza_por uuid, activo boolean default true, ordem integer default 0, montado_como uuid);
create table hotel.hospedes (id uuid primary key default gen_random_uuid(), company_id uuid, hotel_id uuid, nome text, telefone text, email text);
create table hotel.reservas (id uuid primary key default gen_random_uuid(), company_id uuid, hotel_id uuid, numero bigint, hospede_id uuid, tipo_id uuid, quarto_id uuid, entrada date, saida date, adultos integer default 1, criancas integer default 0, preco_noite numeric, estado text default 'confirmada', origem text default 'balcao', nota text, motivo text, criado_por uuid, criado_em timestamptz default now(), confirmado_por uuid, confirmado_em timestamptz, actualizado_em timestamptz default now(), preco_liquido numeric, taxa_iva numeric, codigo_isencao text, checkin_em timestamptz, checkin_por uuid, checkout_em timestamptz, checkout_por uuid);
create table hotel.fechos (id uuid primary key default gen_random_uuid(), company_id uuid, hotel_id uuid, dia date, resumo jsonb, nota text, fechado_por uuid, fechado_em timestamptz default now());
create table hotel.documentos (id uuid primary key default gen_random_uuid(), company_id uuid, hotel_id uuid, reserva_id uuid, invoice_id uuid, papel text, tipo text, numero text, total numeric, forma text, criado_por uuid, criado_em timestamptz default now());
create table public.billing_products (id uuid primary key default gen_random_uuid(), company_id uuid, name text, price numeric default 0, vat_rate numeric default 14, promo_price numeric, promo_until date);
create table public.invoices (id uuid primary key default gen_random_uuid(), company_id uuid, client_id uuid, document_type text, invoice_number int, full_number text, issue_date date, status text, total numeric, credit_note_ref uuid);
create function public.product_current_price(p numeric, pp numeric, pu date) returns numeric language sql as $$ select coalesce(case when pp is not null and (pu is null or pu >= current_date) then pp end, p) $$;
create function hotel._hoje() returns date language sql stable as $$ select coalesce(nullif(current_setting('t.hoje', true),'')::date, current_date) $$;
create function hotel._exige(variadic p text[]) returns hotel.definicoes language plpgsql as $$
declare d hotel.definicoes; begin
  if not (current_setting('t.papel') = any(p)) then raise exception 'Sem permissão para esta operação.'; end if;
  select * into d from hotel.definicoes where id = current_setting('t.hotel')::uuid; return d; end $$;
create function hotel._so_activo(uuid) returns void language sql as $$ select $$;
create function hotel._trancar(uuid) returns void language sql as $$ select $$;
create function hotel._iva(p_base numeric, p_taxa numeric) returns numeric language sql immutable as $$
  select ceil(round(round(coalesce(p_base, 0) * 100) * coalesce(p_taxa, 0) * 100) / 10000) / 100; $$;
create function hotel._preco_final(p_preco numeric, p_taxa numeric) returns numeric language sql immutable as $$
  select round(coalesce(p_preco, 0), 2) + hotel._iva(round(coalesce(p_preco, 0), 2), p_taxa); $$;

create function hotel._caucoes(p_reserva uuid)
 returns table(invoice_id uuid, numero text, data date, total numeric, disponivel numeric, cliente uuid) language sql stable as $$
  select i.id, i.full_number, i.issue_date, i.total,
         round(i.total - coalesce((select sum(n.total) from public.invoices n
                                    where n.credit_note_ref = i.id and n.document_type = 'NC' and n.status = 'issued'), 0), 2),
         i.client_id
    from hotel.documentos d join public.invoices i on i.id = d.invoice_id
   where d.reserva_id = p_reserva and d.papel = 'caucao' and i.status = 'issued'
   order by i.issue_date, i.invoice_number; $$;

create function hotel._dinheiro(p_hotel uuid, p_dia date) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'numerario', coalesce(sum(d.total) filter (where d.forma = 'numerario' and d.papel <> 'devolucao'), 0),
    'multicaixa', coalesce(sum(d.total) filter (where d.forma = 'multicaixa' and d.papel <> 'devolucao'), 0),
    'transferencia', coalesce(sum(d.total) filter (where d.forma = 'transferencia' and d.papel <> 'devolucao'), 0),
    'devolvido', coalesce(sum(d.total) filter (where d.papel = 'devolucao'), 0),
    'facturado', coalesce(sum(d.total) filter (where d.papel = 'factura'), 0),
    'a_credito', coalesce(sum(d.total) filter (where d.papel = 'factura' and d.tipo = 'FT'), 0))
  from hotel.documentos d
  where d.hotel_id = p_hotel and (d.criado_em at time zone 'Africa/Luanda')::date = p_dia
    and (d.papel in ('factura', 'devolucao') or (d.papel in ('recibo', 'recibo_caucao') and d.forma is not null)); $$;

create function hotel._reserva_json(r hotel.reservas) returns jsonb language sql stable as $$
  select jsonb_build_object('id', r.id, 'numero', r.numero, 'estado', r.estado, 'entrada', r.entrada, 'saida', r.saida,
    'tipo_id', r.tipo_id, 'quarto_id', r.quarto_id, 'quarto', q.nome, 'motivo', r.motivo)
  from hotel.tipos t, hotel.hospedes h left join hotel.quartos q on q.id = r.quarto_id
  where t.id = r.tipo_id and h.id = r.hospede_id; $$;

create function hotel._livres(p_hotel uuid, p_tipo uuid, p_entrada date, p_saida date, p_excepto uuid default null::uuid)
 returns integer language sql stable as $$
  select coalesce(min(least(
           (select count(*) from hotel.quartos q
             where q.hotel_id = p_hotel and q.tipo_id = k.grupo and q.activo and q.limpeza <> 'fora_servico')
         - (select count(*) from hotel.reservas r
              left join hotel.quartos q on q.id = r.quarto_id
              left join hotel.tipos rt on rt.id = r.tipo_id
             where r.hotel_id = p_hotel and r.estado in ('confirmada', 'em_casa')
               and r.id is distinct from p_excepto
               and r.entrada <= n.noite and n.noite < r.saida
               and coalesce(q.tipo_id, rt.usa_quartos_de, r.tipo_id) = k.grupo),
           case when k.limite is null then 2147483647
                else k.limite - (select count(*) from hotel.reservas r left join hotel.quartos q on q.id = r.quarto_id
                                  where r.hotel_id = p_hotel and r.estado in ('confirmada', 'em_casa')
                                    and r.id is distinct from p_excepto
                                    and r.entrada <= n.noite and n.noite < r.saida
                                    and r.tipo_id = p_tipo and (r.quarto_id is null or q.tipo_id = k.grupo)) end))::int, 0)
    from (select g::date as noite from generate_series(p_entrada, p_saida - 1, interval '1 day') g) n,
         (select coalesce(t.usa_quartos_de, t.id) as grupo, case when t.usa_quartos_de is not null then t.limite_noite end as limite
            from hotel.tipos t where t.id = p_tipo and t.hotel_id = p_hotel) k; $$;

create function hotel._conferir(p_def hotel.definicoes, p_tipo uuid, p_quarto uuid, p_entrada date, p_saida date, p_adultos integer, p_criancas integer, p_excepto uuid)
 returns void language plpgsql as $$
declare v_tipo hotel.tipos; v_quarto hotel.quartos; v_conta uuid;
begin
  if p_entrada is null or p_saida is null or p_saida <= p_entrada then raise exception 'A saída tem de ser depois da entrada.'; end if;
  if p_saida - p_entrada > 90 then raise exception 'Uma reserva vai até 90 noites.'; end if;
  select * into v_tipo from hotel.tipos t where t.id = p_tipo and t.hotel_id = p_def.id;
  if v_tipo.id is null then raise exception 'Escolha o tipo de quarto.'; end if;
  if coalesce(p_adultos, 0) < 1 then raise exception 'Indique pelo menos um adulto.'; end if;
  if p_adultos + coalesce(p_criancas, 0) > v_tipo.capacidade then raise exception 'O tipo «%» leva até % pessoas.', v_tipo.nome, v_tipo.capacidade; end if;
  v_conta := p_tipo;
  if p_quarto is not null then
    select * into v_quarto from hotel.quartos q where q.id = p_quarto and q.hotel_id = p_def.id;
    if v_quarto.id is null then raise exception 'Quarto não encontrado.'; end if;
    if not v_quarto.activo or v_quarto.limpeza = 'fora_servico' then raise exception 'O quarto % não está disponível (desligado ou fora de serviço).', v_quarto.nome; end if;
    if v_quarto.tipo_id is distinct from coalesce(v_tipo.usa_quartos_de, v_tipo.id) then v_conta := v_quarto.tipo_id; end if;
  end if;
  if hotel._livres(p_def.id, v_conta, p_entrada, p_saida, p_excepto) < 1 then
    raise exception 'Não há quartos «%» livres em todas essas noites.', (select t.nome from hotel.tipos t where t.id = v_conta);
  end if;
end $$;

-- A regra de sempre: o mesmo quarto nunca em duas reservas nas mesmas noites (gatilho _reservas_sem_choque).
create function hotel._reservas_sem_choque() returns trigger language plpgsql as $$
declare v_outra hotel.reservas;
begin
  if new.quarto_id is not null and new.estado in ('confirmada', 'em_casa') then
    select * into v_outra from hotel.reservas r where r.quarto_id = new.quarto_id and r.id <> new.id
       and r.estado in ('confirmada', 'em_casa') and r.entrada < new.saida and new.entrada < r.saida limit 1;
    if v_outra.id is not null then raise exception 'O quarto já está reservado (reserva n.º %).', v_outra.numero using errcode = '23P01'; end if;
  end if;
  return new;
end $$;
create trigger reservas_sem_choque before insert or update on hotel.reservas for each row execute function hotel._reservas_sem_choque();

-- A disponibilidade de antes (duas datas), para provar que a migração a substitui.
create function hotel.disponibilidade(p_entrada date, p_saida date) returns jsonb language sql as $$ select '[]'::jsonb $$;
do $$ begin create role authenticated; create role anon; create role service_role; exception when duplicate_object then null; end $$;
