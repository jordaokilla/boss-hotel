-- Regras de facturação do BOSS para recibos (RC), notas de crédito (NC) sobre facturas de adiantamento (FA)
-- e crédito do cliente. Só para a base de testes (zryznrmlesjlgufqykye); não se aplica em produção.
--
-- As funções e os triggers abaixo foram copiados da produção (dobrnawzvftlquhyonkn), tal como o
-- pg_get_functiondef e o pg_get_triggerdef os devolvem, para que a saída do hóspede (check-out) possa ser
-- provada na base de testes com as mesmas regras de imputação, compensação e controlo de saldo da produção.
--
-- O que este ficheiro acrescenta:
--   * as colunas que estas regras usam e que a base de testes não tinha (invoices, invoice_items, invoice_payments);
--   * as tabelas document_payments (imputações dos recibos) e cash_flow_transactions (fluxo de caixa);
--   * as funções e os triggers das regras de RC, NC e crédito do cliente.
--
-- O que este ficheiro não traz, de propósito:
--   * a numeração, o hash, o envio à AGT e o auto_pay_fatura_recibo da produção. Na base de testes,
--     os triggers trg_teste_emitir e trg_teste_liquidar fazem esse papel e ficam como estão;
--   * os triggers próprios da produção em cash_flow_transactions (estabelecimento, períodos fechados,
--     saldo bancário, conta verificada), que dependem de tabelas que a base de testes não tem.
--
-- Pode correr-se mais de uma vez: as colunas e as tabelas só se criam se faltarem, as funções
-- substituem-se e os triggers apagam-se e voltam a criar-se.

-- 1. Colunas em falta, com os tipos e os valores por omissão da produção ------------------------------------

alter table public.invoices add column if not exists credit_note_ref uuid;
alter table public.invoices add column if not exists nc_settlement text;
alter table public.invoices add column if not exists nc_excess_amount numeric not null default 0;

alter table public.invoice_items add column if not exists reference_document_no text;
alter table public.invoice_items add column if not exists reference_item_line_no integer;
alter table public.invoice_items add column if not exists reference_reason text;

alter table public.invoice_payments add column if not exists reference text;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.invoices'::regclass and conname = 'invoices_credit_note_ref_fkey') then
    alter table public.invoices
      add constraint invoices_credit_note_ref_fkey foreign key (credit_note_ref) references public.invoices(id);
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.invoices'::regclass and conname = 'invoices_nc_settlement_check') then
    alter table public.invoices
      add constraint invoices_nc_settlement_check
      check (((nc_settlement IS NULL) OR ((document_type = 'NC'::text) AND (nc_settlement = ANY (ARRAY['refund'::text, 'credit'::text])))));
  end if;
end $$;

-- 2. Tabelas em falta -----------------------------------------------------------------------------------------

create table if not exists public.document_payments (
  id uuid not null default gen_random_uuid(),
  invoice_id uuid not null,
  company_id uuid not null,
  line_no integer not null,
  source_document_no text not null,
  source_document_date date not null,
  credit_amount numeric not null default 0,
  payment_method text not null,
  payment_date date not null,
  created_at timestamp with time zone not null default now(),
  debit_amount numeric not null default 0,
  constraint document_payments_pkey primary key (id),
  constraint document_payments_invoice_id_line_no_key unique (invoice_id, line_no),
  constraint document_payments_company_id_fkey foreign key (company_id) references public.companies(id) on delete cascade,
  constraint document_payments_invoice_id_fkey foreign key (invoice_id) references public.invoices(id) on delete cascade,
  constraint document_payments_one_side_check
    check (((credit_amount >= (0)::numeric) AND (debit_amount >= (0)::numeric) AND ((credit_amount > (0)::numeric) <> (debit_amount > (0)::numeric))))
);

create index if not exists idx_document_payments_invoice on public.document_payments using btree (invoice_id);

-- Na produção, cash_flow_transactions tem também chaves para bank_accounts, expense_categories, departments,
-- supplier_invoices e supplier_payments. Essas tabelas não existem na base de testes: as colunas ficam,
-- sem chave estrangeira.
create table if not exists public.cash_flow_transactions (
  id uuid not null default gen_random_uuid(),
  company_id uuid not null,
  description text not null,
  category text not null,
  amount numeric not null,
  type text not null,
  transaction_date date not null default CURRENT_DATE,
  notes text,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  department_id uuid,
  category_id uuid,
  bank_account_id uuid,
  receipt_url text,
  income_source_type text,
  billing_product_id uuid,
  billing_client_id uuid,
  supplier_invoice_id uuid,
  invoice_payment_id uuid,
  supplier_payment_id uuid,
  invoice_id uuid,
  establishment_id uuid,
  constraint cash_flow_transactions_pkey primary key (id),
  constraint cash_flow_transactions_type_check check ((type = ANY (ARRAY['income'::text, 'expense'::text]))),
  constraint cash_flow_transactions_company_id_fkey foreign key (company_id) references public.companies(id) on delete cascade,
  constraint cash_flow_transactions_invoice_id_fkey foreign key (invoice_id) references public.invoices(id) on delete set null,
  constraint cash_flow_transactions_invoice_payment_id_fkey foreign key (invoice_payment_id) references public.invoice_payments(id) on delete set null,
  constraint cash_flow_transactions_billing_client_id_fkey foreign key (billing_client_id) references public.billing_clients(id),
  constraint cash_flow_transactions_billing_product_id_fkey foreign key (billing_product_id) references public.billing_products(id),
  constraint cash_flow_transactions_establishment_id_fkey foreign key (establishment_id) references public.establishments(id)
);

create index if not exists idx_cash_flow_invoice on public.cash_flow_transactions using btree (invoice_id);
create index if not exists idx_cash_flow_invoice_payment on public.cash_flow_transactions using btree (invoice_payment_id);
create index if not exists idx_cft_company_date on public.cash_flow_transactions using btree (company_id, transaction_date DESC);

alter table public.document_payments enable row level security;
alter table public.cash_flow_transactions enable row level security;

revoke all on table public.document_payments from anon;
revoke all on table public.cash_flow_transactions from anon;
grant select, insert, update, delete on table public.document_payments to authenticated;
grant select, insert, update, delete on table public.cash_flow_transactions to authenticated;
grant all on table public.document_payments to service_role;
grant all on table public.cash_flow_transactions to service_role;

-- Política da produção para document_payments (a do contabilista externo fica de fora: a função
-- is_external_accountant não existe na base de testes).
drop policy if exists document_payments_all_company on public.document_payments;
create policy document_payments_all_company on public.document_payments
  as permissive for all to authenticated
  using (((company_id = ( SELECT get_user_company_id(( SELECT auth.uid() AS uid)) AS get_user_company_id)) AND (EXISTS ( SELECT 1
   FROM invoices i
  WHERE (i.id = document_payments.invoice_id)))))
  with check (((company_id = ( SELECT get_user_company_id(( SELECT auth.uid() AS uid)) AS get_user_company_id)) AND (EXISTS ( SELECT 1
   FROM invoices i
  WHERE (i.id = document_payments.invoice_id)))));

-- Na produção, as políticas de cash_flow_transactions dependem de can_manage_financeiro e de
-- has_position_menu_access, que a base de testes não tem. Aqui fica só a leitura pela empresa;
-- a escrita faz-se pelos triggers (SECURITY DEFINER).
drop policy if exists cash_flow_transactions_select_teste on public.cash_flow_transactions;
create policy cash_flow_transactions_select_teste on public.cash_flow_transactions
  as permissive for select to authenticated
  using ((company_id = ( SELECT get_user_company_id(( SELECT auth.uid() AS uid)) AS get_user_company_id)));

-- 3. Funções, copiadas da produção sem alterações ---------------------------------------------------------------

CREATE OR REPLACE FUNCTION public._invoice_amount_text(p_value numeric)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT replace(replace(to_char(round(coalesce(p_value, 0), 2), 'FM999,999,999,999,990.00'), ',', ' '), '.', ',') || ' Kz'
$function$
;

CREATE OR REPLACE FUNCTION public._invoice_outstanding(p_invoice_id uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT i.total
         - coalesce((SELECT sum(ip.amount) FROM public.invoice_payments ip WHERE ip.invoice_id = i.id), 0)
         - coalesce((SELECT sum(nc.total) FROM public.invoices nc
                      WHERE nc.credit_note_ref = i.id AND nc.document_type = 'NC' AND nc.status = 'issued'), 0)
  FROM public.invoices i
  WHERE i.id = p_invoice_id
$function$
;

CREATE OR REPLACE FUNCTION public._credit_note_available(p_nc_id uuid, p_include_receipt uuid DEFAULT NULL::uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN nc.document_type = 'NC' AND nc.status = 'issued' AND nc.nc_settlement = 'credit'
              THEN round(nc.nc_excess_amount - coalesce((
                     SELECT sum(dp.debit_amount)
                       FROM public.document_payments dp
                       JOIN public.invoices rc ON rc.id = dp.invoice_id
                      WHERE dp.company_id = nc.company_id
                        AND dp.source_document_no = nc.full_number
                        AND dp.debit_amount > 0
                        AND (rc.status IN ('issued', 'cancelled') OR rc.id = p_include_receipt)), 0), 2)
              ELSE 0 END
    FROM public.invoices nc
   WHERE nc.id = p_nc_id;
$function$
;

CREATE OR REPLACE FUNCTION public.recalc_invoice_settlement(p_invoice_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_total numeric;
  v_paid numeric;
begin
  select total into v_total from public.invoices where id = p_invoice_id;
  if v_total is null then
    return;
  end if;
  select least(v_total,
           coalesce((select sum(amount) from public.invoice_payments where invoice_id = p_invoice_id), 0)
         + coalesce((select sum(total) from public.invoices
                     where credit_note_ref = p_invoice_id and document_type = 'NC' and status = 'issued'), 0))
    into v_paid;
  update public.invoices
     set paid_amount = v_paid,
         payment_status = case when v_paid >= v_total - 0.005 then 'paid' when v_paid > 0 then 'partial' else 'unpaid' end
   where id = p_invoice_id
     and (paid_amount is distinct from v_paid
          or payment_status is distinct from (case when v_paid >= v_total - 0.005 then 'paid' when v_paid > 0 then 'partial' else 'unpaid' end));
end;
$function$
;

CREATE OR REPLACE FUNCTION public.validate_credit_note_ref()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  src RECORD;
  other_nc numeric;
  v_creditable numeric;
  v_open numeric;
BEGIN
  IF NEW.document_type <> 'NC' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = 'issued' AND NEW.status <> 'issued'
     AND OLD.nc_settlement = 'credit'
     AND EXISTS (SELECT 1 FROM public.document_payments dp
                   JOIN public.invoices rc ON rc.id = dp.invoice_id
                  WHERE dp.company_id = OLD.company_id
                    AND dp.source_document_no = OLD.full_number
                    AND dp.debit_amount > 0
                    AND rc.status IN ('issued', 'cancelled')) THEN
    RAISE EXCEPTION 'A nota de crédito % já foi usada como crédito do cliente num recibo e não pode ser anulada.', OLD.full_number
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.status <> 'issued' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD.status = 'issued'
     AND NEW.total IS NOT DISTINCT FROM OLD.total
     AND NEW.credit_note_ref IS NOT DISTINCT FROM OLD.credit_note_ref THEN
    RETURN NEW;
  END IF;

  IF NEW.credit_note_ref IS NULL THEN
    RAISE EXCEPTION 'Nota de Crédito exige fatura de origem (credit_note_ref).' USING ERRCODE = 'check_violation';
  END IF;

  SELECT id, total, company_id, client_id, document_type, status, full_number
    INTO src
    FROM public.invoices
   WHERE id = NEW.credit_note_ref
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fatura de origem da NC não encontrada.' USING ERRCODE = 'check_violation';
  END IF;

  IF src.company_id <> NEW.company_id THEN
    RAISE EXCEPTION 'Fatura de origem pertence a outra empresa.' USING ERRCODE = 'check_violation';
  END IF;

  IF src.status <> 'issued' THEN
    RAISE EXCEPTION 'Fatura de origem tem de estar emitida.' USING ERRCODE = 'check_violation';
  END IF;

  IF src.document_type NOT IN ('FT', 'FR', 'ND', 'FA', 'FG') THEN
    RAISE EXCEPTION 'Só se emite nota de crédito sobre facturas, facturas-recibo e notas de débito.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT coalesce(sum(total), 0) INTO other_nc
    FROM public.invoices
   WHERE credit_note_ref = src.id
     AND document_type = 'NC'
     AND status = 'issued'
     AND id <> NEW.id;

  v_creditable := src.total - other_nc;

  IF v_creditable <= 0.01 THEN
    RAISE EXCEPTION 'A factura % já foi totalmente creditada por outras notas de crédito.', src.full_number
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.total > v_creditable + 0.01 THEN
    RAISE EXCEPTION 'A nota de crédito (%) passa o que ainda se pode creditar da factura % (%).',
      public._invoice_amount_text(NEW.total), src.full_number, public._invoice_amount_text(v_creditable)
      USING ERRCODE = 'check_violation';
  END IF;

  v_open := greatest(public._invoice_outstanding(src.id), 0);
  NEW.nc_excess_amount := greatest(round(NEW.total - v_open, 2), 0);

  IF NEW.nc_excess_amount > 0.01 THEN
    IF NEW.nc_settlement IS NULL THEN
      RAISE EXCEPTION 'A factura % já está paga em %: escolha se a nota de crédito devolve esse valor ao cliente ou o deixa como crédito do cliente.',
        src.full_number, public._invoice_amount_text(NEW.nc_excess_amount)
        USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    NEW.nc_excess_amount := 0;
    NEW.nc_settlement := NULL;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.validate_credit_note_amount()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE original_total numeric; already_credited numeric;
BEGIN
  IF NEW.document_type <> 'NC' OR NEW.credit_note_ref IS NULL THEN RETURN NEW; END IF;
  SELECT total INTO original_total FROM public.invoices WHERE id = NEW.credit_note_ref;
  IF original_total IS NULL THEN RETURN NEW; END IF;
  SELECT COALESCE(SUM(total), 0) INTO already_credited
  FROM public.invoices
  WHERE credit_note_ref = NEW.credit_note_ref
    AND document_type = 'NC' AND id <> NEW.id AND status IN ('issued','draft');
  IF (already_credited + NEW.total) > original_total + 0.01 THEN
    RAISE EXCEPTION 'Nota de crédito excede o valor disponível da fatura original (disponível: %, tentado: %).',
      (original_total - already_credited), NEW.total USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END; $function$
;

CREATE OR REPLACE FUNCTION public.handle_credit_note_issued()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF new.document_type = 'NC' AND new.credit_note_ref IS NOT NULL
     AND (new.status = 'issued' OR (tg_op = 'UPDATE' AND old.status = 'issued'))
     AND (tg_op = 'INSERT' OR old.status IS DISTINCT FROM new.status) THEN
    PERFORM public.recalc_invoice_settlement(new.credit_note_ref);

    IF new.status = 'issued' AND new.nc_settlement = 'refund' AND new.nc_excess_amount > 0
       AND NOT EXISTS (SELECT 1 FROM public.cash_flow_transactions
                        WHERE invoice_id = new.id AND category = 'Devoluções a clientes') THEN
      INSERT INTO public.cash_flow_transactions (company_id, type, category, description, amount, transaction_date, invoice_id, notes)
      VALUES (new.company_id, 'expense', 'Devoluções a clientes',
              'Devolução ao cliente — ' || coalesce(new.full_number, 'Nota de Crédito'),
              new.nc_excess_amount, new.issue_date, new.id,
              'Parte já paga da factura de origem, devolvida ao cliente pela nota de crédito.');
    ELSIF tg_op = 'UPDATE' AND old.status = 'issued' AND new.status <> 'issued' THEN
      DELETE FROM public.cash_flow_transactions
       WHERE invoice_id = new.id AND category = 'Devoluções a clientes';
    END IF;
  END IF;
  RETURN new;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.validate_document_payment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  ft RECORD;
  nc RECORD;
  rc RECORD;
  already_paid numeric;
  v_available numeric;
BEGIN
  IF coalesce(NEW.debit_amount, 0) > 0 THEN
    SELECT id, client_id, status, nc_settlement INTO nc
      FROM public.invoices
     WHERE company_id = NEW.company_id
       AND full_number = NEW.source_document_no
       AND document_type = 'NC'
     LIMIT 1;
    IF nc.id IS NULL OR nc.status <> 'issued' OR nc.nc_settlement IS DISTINCT FROM 'credit' THEN
      RAISE EXCEPTION 'A nota de crédito % não deixou crédito ao cliente.', NEW.source_document_no
        USING ERRCODE = 'check_violation';
    END IF;
    SELECT id, client_id INTO rc FROM public.invoices WHERE id = NEW.invoice_id;
    IF rc.client_id IS DISTINCT FROM nc.client_id THEN
      RAISE EXCEPTION 'A nota de crédito % é de outro cliente.', NEW.source_document_no
        USING ERRCODE = 'check_violation';
    END IF;
    v_available := public._credit_note_available(nc.id, NEW.invoice_id)
                   + CASE WHEN TG_OP = 'UPDATE' THEN coalesce(OLD.debit_amount, 0) ELSE 0 END;
    IF NEW.debit_amount > v_available + 0.01 THEN
      RAISE EXCEPTION 'A nota de crédito % só tem % de crédito por usar.', NEW.source_document_no,
        public._invoice_amount_text(greatest(v_available, 0))
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  SELECT id, total, paid_amount, status
    INTO ft
    FROM public.invoices
   WHERE company_id = NEW.company_id
     AND full_number = NEW.source_document_no
     AND document_type IN ('FT', 'ND', 'FA', 'FG')
     AND status IN ('issued', 'historical');

  IF NOT FOUND THEN
    IF EXISTS (SELECT 1 FROM public.invoices
               WHERE company_id = NEW.company_id AND full_number = NEW.source_document_no
                 AND document_type = 'FR') THEN
      RAISE EXCEPTION 'A factura-recibo % já está paga na emissão; não precisa de recibo.', NEW.source_document_no
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  already_paid := coalesce(ft.paid_amount, 0);

  IF TG_OP = 'UPDATE' THEN
    already_paid := already_paid - coalesce(OLD.credit_amount, 0);
  END IF;

  IF already_paid + NEW.credit_amount > ft.total + 0.01 THEN
    RAISE EXCEPTION 'Pagamento excede o saldo em dívida da fatura % (total: %, já pago: %).', NEW.source_document_no, ft.total, already_paid
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.validate_receipt_payment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_credit numeric;
  v_debit numeric;
BEGIN
  IF NEW.document_type NOT IN ('RC', 'RG') THEN
    RETURN NEW;
  END IF;

  IF NEW.status <> 'issued' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = 'issued' THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(sum(credit_amount), 0), coalesce(sum(debit_amount), 0)
    INTO v_credit, v_debit
    FROM public.document_payments
   WHERE invoice_id = NEW.id;

  IF v_credit <= 0 THEN
    RAISE EXCEPTION 'Recibo não pode ser emitido sem fatura de origem associada.' USING ERRCODE = 'check_violation';
  END IF;

  IF v_debit > v_credit + 0.01 THEN
    RAISE EXCEPTION 'O crédito do cliente usado (%) passa o valor das facturas pagas (%).', v_debit, v_credit
      USING ERRCODE = 'check_violation';
  END IF;

  IF abs((v_credit - v_debit) - NEW.total) > 0.01 THEN
    RAISE EXCEPTION 'Soma das alocações (%) não corresponde ao total do recibo (%).', v_credit - v_debit, NEW.total
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.register_receipt_allocation(p_alloc document_payments)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_source record;
  v_rc record;
  v_outstanding numeric;
  v_debit_total numeric;
  v_before numeric;
  v_comp numeric;
  v_cash numeric;
  v_nc record;
BEGIN
  SELECT full_number, status INTO v_rc FROM public.invoices WHERE id = p_alloc.invoice_id;
  IF v_rc.status IS DISTINCT FROM 'issued' THEN
    RETURN;
  END IF;

  IF coalesce(p_alloc.debit_amount, 0) > 0 THEN
    SELECT id INTO v_nc FROM public.invoices
     WHERE company_id = p_alloc.company_id AND full_number = p_alloc.source_document_no AND document_type = 'NC'
     LIMIT 1;
    PERFORM 1 FROM public.invoices WHERE id = v_nc.id FOR UPDATE;
    IF v_nc.id IS NULL OR public._credit_note_available(v_nc.id) < -0.01 THEN
      RAISE EXCEPTION 'Não é possível emitir o recibo %: o crédito da nota de crédito % já foi usado noutro recibo. O recibo continua em rascunho e nada foi enviado à AGT.',
        coalesce(v_rc.full_number, ''), p_alloc.source_document_no
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN;
  END IF;

  SELECT id, full_number INTO v_source
    FROM public.invoices
   WHERE company_id = p_alloc.company_id AND full_number = p_alloc.source_document_no
     AND document_type IN ('FT', 'ND', 'FA', 'FG')
   LIMIT 1;
  IF v_source.id IS NULL THEN
    RETURN;
  END IF;

  PERFORM 1 FROM public.invoices WHERE id = v_source.id FOR UPDATE;

  IF EXISTS (SELECT 1 FROM public.invoice_payments WHERE invoice_id = v_source.id AND reference = v_rc.full_number) THEN
    RETURN;
  END IF;

  v_outstanding := public._invoice_outstanding(v_source.id);
  IF p_alloc.credit_amount > v_outstanding + 0.01 THEN
    IF v_outstanding <= 0.01 THEN
      RAISE EXCEPTION 'Não é possível emitir o recibo %: a factura % já está paga. O recibo continua em rascunho e nada foi enviado à AGT. Elimine este rascunho ou retire-lhe esta factura.',
        coalesce(v_rc.full_number, ''), v_source.full_number
        USING ERRCODE = 'check_violation';
    END IF;
    RAISE EXCEPTION 'Não é possível emitir o recibo %: imputa % à factura %, mas só falta pagar %. O recibo continua em rascunho e nada foi enviado à AGT. Corrija o valor e emita de novo.',
      coalesce(v_rc.full_number, ''), public._invoice_amount_text(p_alloc.credit_amount),
      v_source.full_number, public._invoice_amount_text(v_outstanding)
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT coalesce(sum(debit_amount), 0) INTO v_debit_total
    FROM public.document_payments WHERE invoice_id = p_alloc.invoice_id;
  SELECT coalesce(sum(credit_amount), 0) INTO v_before
    FROM public.document_payments
   WHERE invoice_id = p_alloc.invoice_id AND credit_amount > 0 AND line_no < p_alloc.line_no;
  v_comp := least(p_alloc.credit_amount, greatest(v_debit_total - v_before, 0));
  v_cash := p_alloc.credit_amount - v_comp;

  IF v_comp > 0.005 THEN
    INSERT INTO public.invoice_payments (company_id, invoice_id, amount, payment_date, payment_method, reference, notes)
    VALUES (p_alloc.company_id, v_source.id, v_comp, p_alloc.payment_date, 'CS', v_rc.full_number,
            'Pago com crédito do cliente (compensação) no Recibo ' || coalesce(v_rc.full_number, ''));
  END IF;

  IF v_cash > 0.005 THEN
    INSERT INTO public.invoice_payments (company_id, invoice_id, amount, payment_date, payment_method, reference, notes)
    VALUES (p_alloc.company_id, v_source.id, v_cash, p_alloc.payment_date,
            coalesce(p_alloc.payment_method, 'Recibo'), v_rc.full_number,
            'Liquidado por Recibo ' || coalesce(v_rc.full_number, ''));
  END IF;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.register_receipt_payments_on_issue()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  a public.document_payments;
begin
  if new.document_type in ('RC', 'RG') and new.status = 'issued' and old.status is distinct from 'issued' then
    for a in select * from public.document_payments where invoice_id = new.id loop
      perform public.register_receipt_allocation(a);
    end loop;
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.sync_document_payment_to_invoice()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.register_receipt_allocation(new);
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.sync_invoice_payment_totals()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_full_number text;
  v_company_id uuid;
  v_document_type text;
BEGIN
  PERFORM public.recalc_invoice_settlement(new.invoice_id);

  IF new.payment_method = 'CS' THEN
    RETURN new;
  END IF;

  SELECT full_number, company_id, document_type INTO v_full_number, v_company_id, v_document_type
    FROM public.invoices WHERE id = new.invoice_id;

  IF v_document_type = 'AF' THEN
    -- Autofacturação: a empresa paga ao fornecedor (despesa, não recebimento).
    INSERT INTO public.cash_flow_transactions (
      company_id, type, category, description, amount, transaction_date, invoice_id, invoice_payment_id
    ) VALUES (
      v_company_id, 'expense', 'Pagamento a Fornecedores', 'Pagamento Autofacturação ' || v_full_number,
      new.amount, new.payment_date, new.invoice_id, new.id
    );
    RETURN new;
  END IF;

  INSERT INTO public.cash_flow_transactions (
    company_id, type, category, description, amount, transaction_date, invoice_id, invoice_payment_id
  ) VALUES (
    v_company_id, 'income', 'Recebimento de Faturas', 'Recebimento Fatura ' || v_full_number,
    new.amount, new.payment_date, new.invoice_id, new.id
  );
  RETURN new;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.guard_invoice_payment_balance()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_inv record;
  v_outstanding numeric;
BEGIN
  SELECT id, full_number, total INTO v_inv
  FROM public.invoices
  WHERE id = NEW.invoice_id
  FOR UPDATE;

  IF NOT FOUND OR v_inv.total IS NULL THEN
    RETURN NEW;
  END IF;

  v_outstanding := public._invoice_outstanding(NEW.invoice_id);

  IF NEW.amount > v_outstanding + 0.01 THEN
    RAISE EXCEPTION 'O pagamento de % passa do que falta pagar da factura % (falta %). A factura pode ter sido paga entretanto por outro recibo ou pagamento. Actualize a página e confirme o valor.',
      public._invoice_amount_text(NEW.amount),
      coalesce(v_inv.full_number, 'em causa'),
      public._invoice_amount_text(greatest(v_outstanding, 0))
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$function$
;

-- 4. Triggers, copiados da produção (pg_get_triggerdef) --------------------------------------------------------

drop trigger if exists validate_credit_note_ref_trg on public.invoices;
CREATE TRIGGER validate_credit_note_ref_trg BEFORE INSERT OR UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION validate_credit_note_ref();

drop trigger if exists trg_validate_credit_note_amount on public.invoices;
CREATE TRIGGER trg_validate_credit_note_amount BEFORE INSERT OR UPDATE OF total ON public.invoices FOR EACH ROW EXECUTE FUNCTION validate_credit_note_amount();

drop trigger if exists trg_handle_credit_note on public.invoices;
CREATE TRIGGER trg_handle_credit_note AFTER INSERT OR UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION handle_credit_note_issued();

drop trigger if exists validate_receipt_payment_trg on public.invoices;
CREATE CONSTRAINT TRIGGER validate_receipt_payment_trg AFTER INSERT OR UPDATE ON public.invoices DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_receipt_payment();

drop trigger if exists trg_register_receipt_payments_on_issue on public.invoices;
CREATE TRIGGER trg_register_receipt_payments_on_issue AFTER UPDATE OF status ON public.invoices FOR EACH ROW EXECUTE FUNCTION register_receipt_payments_on_issue();

drop trigger if exists trg_sync_document_payment on public.document_payments;
CREATE TRIGGER trg_sync_document_payment AFTER INSERT ON public.document_payments FOR EACH ROW EXECUTE FUNCTION sync_document_payment_to_invoice();

drop trigger if exists validate_document_payment_trg on public.document_payments;
CREATE TRIGGER validate_document_payment_trg BEFORE INSERT OR UPDATE ON public.document_payments FOR EACH ROW EXECUTE FUNCTION validate_document_payment();

drop trigger if exists trg_sync_invoice_payment on public.invoice_payments;
CREATE TRIGGER trg_sync_invoice_payment AFTER INSERT ON public.invoice_payments FOR EACH ROW EXECUTE FUNCTION sync_invoice_payment_totals();

drop trigger if exists trg_guard_invoice_payment_balance on public.invoice_payments;
CREATE TRIGGER trg_guard_invoice_payment_balance BEFORE INSERT ON public.invoice_payments FOR EACH ROW EXECUTE FUNCTION guard_invoice_payment_balance();

-- 5. Execução das funções: fora do alcance de public e anon ------------------------------------------------------

revoke execute on function public._invoice_outstanding(uuid) from public, anon;
revoke execute on function public._invoice_amount_text(numeric) from public, anon;
revoke execute on function public._credit_note_available(uuid, uuid) from public, anon;
revoke execute on function public.recalc_invoice_settlement(uuid) from public, anon;
revoke execute on function public.validate_credit_note_ref() from public, anon;
revoke execute on function public.validate_credit_note_amount() from public, anon;
revoke execute on function public.handle_credit_note_issued() from public, anon;
revoke execute on function public.validate_document_payment() from public, anon;
revoke execute on function public.validate_receipt_payment() from public, anon;
revoke execute on function public.register_receipt_allocation(public.document_payments) from public, anon;
revoke execute on function public.register_receipt_payments_on_issue() from public, anon;
revoke execute on function public.sync_document_payment_to_invoice() from public, anon;
revoke execute on function public.sync_invoice_payment_totals() from public, anon;
revoke execute on function public.guard_invoice_payment_balance() from public, anon;
