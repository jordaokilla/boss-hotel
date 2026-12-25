-- Acrescenta à réplica da auditoria e das tarifas o que a migração 20270616090000_hotel_contingencia.sql usa: a
-- facturação do BOSS em ponto pequeno, com cópias da produção (25/12/2026) dos gatilhos que contam para a contingência
-- (enforce_invoice_items_immutability, generate_invoice_hash, mark_invoice_agt_pending e o ramo das séries com dono
-- de assign_invoice_number) e as funções do hotel que o check-out usa (_emitir, _nc_caucao, _linhas, _envio_*).
create schema if not exists extensions;
alter extension pgcrypto set schema extensions;
alter table public.companies add column name text, add column nif text, add column address text;
create table public.establishments (id uuid primary key, company_id uuid, name text, code text, address text, phone text);
create table public.billing_settings (company_id uuid, city text, phone text);
create table public.warehouses (id uuid primary key default gen_random_uuid(), company_id uuid, establishment_id uuid, is_active boolean default true, is_default boolean default true, created_at timestamptz default now());
create table public.billing_clients (id uuid primary key default gen_random_uuid(), company_id uuid, name text, nif text, client_type text, is_active boolean default true, created_at timestamptz default now());
create table public.invoice_series (id uuid primary key default gen_random_uuid(), company_id uuid, establishment_id uuid, document_type text,
  series_code text, series_year int, current_number int default 0, is_active boolean default true, offline_terminal text, description text, agt_series_code text);
drop table public.invoices;
create table public.invoices (id uuid primary key default gen_random_uuid(), company_id uuid, client_id uuid, document_type text, issue_date date, due_date date,
  series_id uuid, invoice_number int, full_number text, subtotal numeric(15,2), total_vat numeric(15,2), total numeric(15,2), retention_rate numeric, global_discount_rate numeric,
  currency text, settlement_amount numeric, is_self_billing boolean, warehouse_id uuid, establishment_id uuid, notes text, system_entry_date timestamptz,
  submission_status text, status text default 'draft', issued_by uuid, hash text, previous_hash text, issued_at timestamptz, credit_note_ref uuid, nc_settlement text,
  payment_method text, public_token uuid default gen_random_uuid());
create table public.invoice_items (id uuid primary key default gen_random_uuid(), invoice_id uuid, company_id uuid, product_id uuid, description text, quantity numeric,
  unit_price numeric, vat_rate numeric, discount_percent numeric, tax_exemption_code text, subtotal numeric, vat_amount numeric, total numeric, sort_order int,
  reference_document_no text, reference_item_line_no int, reference_reason text);
create table public.invoice_audit_log (company_id uuid, invoice_id uuid, user_id uuid, action text, details jsonb);
create table public.document_payments (invoice_id uuid, company_id uuid, line_no int, source_document_no text, source_document_date date, credit_amount numeric, debit_amount numeric, payment_method text, payment_date date);
create function public.regime_sem_iva_codigo(uuid) returns text language sql as $$ select nullif(current_setting('t.regime', true), '') $$;
create function public.company_module_state(uuid, text) returns text language sql as $$ select 'activo' $$;
create function public.get_user_company_id(uuid) returns uuid language sql as $$ select '00000000-0000-0000-0000-00000000c0c0'::uuid $$;

-- Numeração: séries normais pelo contador; séries com dono só com loja.contingencia = 'on' e o número seguinte (produção).
create function public.assign_invoice_number() returns trigger language plpgsql as $$
declare v_series_code text; v_next_num int; sr public.invoice_series;
begin
  IF NEW.series_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.invoice_series s WHERE s.id = NEW.series_id AND s.offline_terminal IS NOT NULL) THEN
    IF coalesce(current_setting('loja.contingencia', true), '') <> 'on' THEN
      RAISE EXCEPTION 'Esta série é só para as facturas emitidas sem internet no BOSS Loja.' USING ERRCODE = '23514';
    END IF;
    SELECT s.series_code, s.current_number INTO v_series_code, v_next_num FROM public.invoice_series s WHERE s.id = NEW.series_id AND s.company_id = NEW.company_id FOR UPDATE;
    IF NEW.invoice_number IS DISTINCT FROM v_next_num + 1 THEN
      RAISE EXCEPTION 'O número % não é o seguinte da série % (o seguinte é %).', NEW.invoice_number, v_series_code, v_next_num + 1 USING ERRCODE = '23514';
    END IF;
    UPDATE public.invoice_series SET current_number = NEW.invoice_number WHERE id = NEW.series_id;
    NEW.full_number := NEW.document_type || ' ' || v_series_code || '/' || NEW.invoice_number;
    RETURN NEW;
  END IF;
  select * into sr from public.invoice_series x where x.company_id = new.company_id and x.document_type = new.document_type and x.offline_terminal is null and x.is_active limit 1;
  if sr.id is null then
    insert into public.invoice_series (company_id, document_type, series_code, series_year) values (new.company_id, new.document_type, '2026', 2026) returning * into sr;
  end if;
  update public.invoice_series set current_number = current_number + 1 where id = sr.id returning current_number into v_next_num;
  new.series_id := sr.id; new.invoice_number := v_next_num; new.full_number := new.document_type || ' ' || sr.series_code || '/' || v_next_num;
  return new;
end $$;
create trigger trg_assign_invoice_number before insert on public.invoices for each row execute function public.assign_invoice_number();

CREATE FUNCTION public.generate_invoice_hash() RETURNS trigger LANGUAGE plpgsql AS $function$
DECLARE prev_hash TEXT; hash_input TEXT;
BEGIN
  IF NEW.status = 'issued' AND (OLD.status IS NULL OR OLD.status = 'draft') THEN
    SELECT hash INTO prev_hash FROM public.invoices WHERE series_id = NEW.series_id AND company_id = NEW.company_id
      AND invoice_number < NEW.invoice_number AND status = 'issued' ORDER BY invoice_number DESC LIMIT 1;
    NEW.previous_hash := COALESCE(prev_hash, '0');
    hash_input := NEW.issue_date::TEXT || ';' || NEW.full_number || ';' || NEW.total::TEXT || ';' || NEW.previous_hash;
    NEW.hash := encode(extensions.digest(hash_input::bytea, 'sha256'), 'hex');
    NEW.issued_at := now();
  END IF;
  RETURN NEW;
END; $function$;
create trigger trg_generate_invoice_hash before update on public.invoices for each row execute function public.generate_invoice_hash();

CREATE FUNCTION public.mark_invoice_agt_pending() RETURNS trigger LANGUAGE plpgsql AS $function$
BEGIN
  IF NEW.status = 'issued' AND (OLD.status IS DISTINCT FROM 'issued') AND NEW.document_type IN ('FT','FR','NC','RC','FA','FG','ND','AF')
     AND NEW.submission_status IS NULL THEN
    NEW.submission_status := 'pending'; NEW.system_entry_date := COALESCE(NEW.system_entry_date, now());
  END IF;
  RETURN NEW;
END; $function$;
create trigger trg_invoice_agt_pending before update on public.invoices for each row execute function public.mark_invoice_agt_pending();

CREATE FUNCTION public.enforce_invoice_items_immutability() RETURNS trigger LANGUAGE plpgsql AS $function$
DECLARE parent_locked boolean;
BEGIN
  SELECT (status = 'issued' OR COALESCE(submission_status, '') IN ('sent','submitted','accepted','pending','contingency') OR issued_at IS NOT NULL)
    INTO parent_locked FROM public.invoices WHERE id = COALESCE(NEW.invoice_id, OLD.invoice_id);
  IF COALESCE(parent_locked, false) THEN
    RAISE EXCEPTION 'Linhas de documento fiscal já emitido não podem ser alteradas.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END; $function$;
create trigger trg_enforce_invoice_items_immutability before insert or delete or update on public.invoice_items for each row execute function public.enforce_invoice_items_immutability();

-- Hotel: o que o check-out usa (cópias da produção, 25/12/2026).
alter table hotel.definicoes add column largura_talao int default 80;
create table hotel.envios (id uuid primary key, company_id uuid, hotel_id uuid, user_id uuid, aparelho uuid,
  accao text not null check (accao in ('limpeza_marcar', 'limpeza_verificar', 'reserva', 'checkin')), feita_em timestamptz not null,
  recebido_em timestamptz not null default now(), estado text not null check (estado in ('feito', 'ultrapassado', 'quarto_mudado', 'sem_lugar', 'recusado')),
  mensagem text, quarto_id uuid, reserva_id uuid, pedido jsonb, visto_em timestamptz, visto_por uuid);
create index envios_avisos_idx on hotel.envios (hotel_id) where visto_em is null and estado in ('quarto_mudado', 'sem_lugar', 'recusado');
create function hotel._feita_em(p timestamptz) returns timestamptz language sql as $$ select least(coalesce(p, now()), now()) $$;
create function hotel._forma_codigo(p_forma text) returns text language sql immutable as $$
  select case p_forma when 'numerario' then 'NU' when 'multicaixa' then 'MB' when 'transferencia' then 'TB' end $$;
create function hotel._envio_json(e hotel.envios) returns jsonb language sql stable as $$
  select jsonb_build_object('envio', e.id, 'accao', e.accao, 'estado', e.estado, 'mensagem', e.mensagem,
    'feita_em', e.feita_em, 'recebido_em', e.recebido_em, 'quarto_id', e.quarto_id, 'reserva_id', e.reserva_id, 'repetido', false) $$;
create function hotel._envio_recebido(p_envio uuid, p_hotel uuid) returns hotel.envios language plpgsql stable as $$
declare e hotel.envios; begin
  if p_envio is null then raise exception 'Falta o número do envio.'; end if;
  select * into e from hotel.envios x where x.id = p_envio;
  if e.id is not null and e.hotel_id <> p_hotel then raise exception 'Este envio não é deste hotel.'; end if;
  return e; end $$;
create function hotel._envio_guardar(p_def hotel.definicoes, p_envio uuid, p_accao text, p_feita_em timestamptz, p_aparelho uuid, p_estado text, p_mensagem text, p_quarto uuid, p_reserva uuid, p_pedido jsonb)
 returns hotel.envios language plpgsql as $$
declare e hotel.envios; begin
  insert into hotel.envios (id, company_id, hotel_id, user_id, aparelho, accao, feita_em, estado, mensagem, quarto_id, reserva_id, pedido)
  values (p_envio, p_def.company_id, p_def.id, (select auth.uid()), p_aparelho, p_accao, hotel._feita_em(p_feita_em), p_estado, left(p_mensagem, 600), p_quarto, p_reserva, p_pedido)
  returning * into e; return e; end $$;
create function hotel._armazem(p_def hotel.definicoes) returns uuid language sql stable as $$
  select w.id from public.warehouses w where w.company_id = p_def.company_id limit 1 $$;
create function hotel._cliente(p_emp uuid, p_cliente uuid) returns public.billing_clients language plpgsql stable as $$
declare v public.billing_clients; begin
  if p_cliente is not null then select * into v from public.billing_clients c where c.id = p_cliente and c.company_id = p_emp;
    if v.id is null then raise exception 'Cliente não encontrado.'; end if; return v; end if;
  select * into v from public.billing_clients c where c.company_id = p_emp and lower(btrim(c.name)) = 'consumidor final' limit 1;
  if v.id is null then raise exception 'A empresa não tem o cliente «Consumidor final» no BOSS.'; end if; return v; end $$;

CREATE FUNCTION hotel._emitir(p_def hotel.definicoes, p_reserva uuid, p_papel text, p_tipo text, p_cliente uuid, p_linhas jsonb, p_extra jsonb DEFAULT '{}'::jsonb)
 RETURNS public.invoices LANGUAGE plpgsql AS $function$
declare v_uid uuid := (select auth.uid()); v_hoje date := hotel._hoje(); v_inv public.invoices; v_sub numeric; v_iva numeric;
begin
  select coalesce(sum(x.sub), 0), coalesce(sum(hotel._iva(x.sub, x.taxa)), 0) into v_sub, v_iva
    from (select round((e ->> 'quantidade')::numeric * (e ->> 'preco')::numeric, 2) as sub, coalesce((e ->> 'taxa')::numeric, 0) as taxa
            from jsonb_array_elements(p_linhas) e) x;
  if p_tipo <> 'RC' and v_sub + v_iva <= 0 then raise exception 'O documento não tem valor.'; end if;
  insert into public.invoices (company_id, client_id, document_type, issue_date, due_date, invoice_number, full_number,
    subtotal, total_vat, total, retention_rate, global_discount_rate, currency, settlement_amount, is_self_billing,
    warehouse_id, notes, credit_note_ref, nc_settlement)
  values (p_def.company_id, p_cliente, p_tipo, v_hoje, coalesce((p_extra ->> 'vencimento')::date, v_hoje), 0, '',
    v_sub, v_iva, v_sub + v_iva, 0, 0, 'AOA', 0, false,
    case when p_tipo in ('FT', 'FR') then hotel._armazem(p_def) end,
    nullif(p_extra ->> 'notas', ''), nullif(p_extra ->> 'origem', '')::uuid, nullif(p_extra ->> 'liquidacao', ''))
  returning * into v_inv;
  insert into public.invoice_items (invoice_id, company_id, product_id, description, quantity, unit_price, vat_rate,
    discount_percent, tax_exemption_code, subtotal, vat_amount, total, sort_order, reference_document_no, reference_item_line_no, reference_reason)
  select v_inv.id, p_def.company_id, nullif(e ->> 'product_id', '')::uuid, e ->> 'descricao', (e ->> 'quantidade')::numeric,
         (e ->> 'preco')::numeric, coalesce((e ->> 'taxa')::numeric, 0), 0, nullif(e ->> 'isencao', ''),
         round((e ->> 'quantidade')::numeric * (e ->> 'preco')::numeric, 2),
         hotel._iva(round((e ->> 'quantidade')::numeric * (e ->> 'preco')::numeric, 2), coalesce((e ->> 'taxa')::numeric, 0)),
         round((e ->> 'quantidade')::numeric * (e ->> 'preco')::numeric, 2)
           + hotel._iva(round((e ->> 'quantidade')::numeric * (e ->> 'preco')::numeric, 2), coalesce((e ->> 'taxa')::numeric, 0)),
         (o - 1)::int, nullif(e ->> 'ref_doc', ''), nullif(e ->> 'ref_linha', '')::int, nullif(e ->> 'ref_motivo', '')
    from jsonb_array_elements(p_linhas) with ordinality as l(e, o);
  insert into public.invoice_audit_log (company_id, invoice_id, user_id, action, details)
  values (p_def.company_id, v_inv.id, v_uid, 'created', jsonb_build_object('document_type', p_tipo, 'source', 'hotel', 'reserva_id', p_reserva));
  update public.invoices set status = 'issued', issued_by = v_uid where id = v_inv.id returning * into v_inv;
  insert into hotel.documentos (company_id, hotel_id, reserva_id, invoice_id, papel, tipo, numero, total, forma, criado_por)
  values (p_def.company_id, p_def.id, p_reserva, v_inv.id, p_papel, p_tipo, v_inv.full_number, v_inv.total, nullif(p_extra ->> 'forma', ''), v_uid);
  return v_inv;
end $function$;

CREATE FUNCTION hotel._nc_caucao(p_def hotel.definicoes, p_reserva uuid, p_fa uuid, p_valor numeric, p_liquidacao text, p_motivo text)
 RETURNS public.invoices LANGUAGE plpgsql AS $function$
declare v_fa public.invoices; v_linha public.invoice_items; v_disp numeric; v_unit numeric;
begin
  select * into v_fa from public.invoices where id = p_fa;
  select * into v_linha from public.invoice_items where invoice_id = p_fa order by sort_order limit 1;
  select c.disponivel into v_disp from hotel._caucoes(p_reserva) c where c.invoice_id = p_fa;
  if abs(p_valor - v_fa.total) < 0.005 and abs(v_disp - v_fa.total) < 0.005 then v_unit := v_linha.unit_price;
  else v_unit := hotel._unitario(least(p_valor, v_disp), v_linha.vat_rate); end if;
  if v_unit <= 0 then return null; end if;
  return hotel._emitir(p_def, p_reserva, case when p_liquidacao = 'refund' then 'devolucao' else 'nota_credito' end, 'NC', v_fa.client_id,
    jsonb_build_array(jsonb_build_object('product_id', v_linha.product_id, 'descricao', v_linha.description, 'quantidade', 1,
      'preco', v_unit, 'taxa', v_linha.vat_rate, 'isencao', v_linha.tax_exemption_code, 'ref_doc', v_fa.full_number, 'ref_linha', 1, 'ref_motivo', p_motivo)),
    jsonb_build_object('origem', v_fa.id, 'liquidacao', p_liquidacao, 'notas', 'Motivo NC: ' || p_motivo, 'forma', case when p_liquidacao = 'refund' then 'numerario' end));
end $function$;
