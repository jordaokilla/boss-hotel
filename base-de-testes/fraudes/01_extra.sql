-- Peças da produção que a base local «ct» (contingencia/repor.sh) ainda não tinha, para provar a migração
-- 20270702090000_hotel_cortar_fraudes.sql. As funções são cópias das da produção a 27/12/2026; _papel lê t.papel.
alter table hotel.conta_linhas add column if not exists company_id uuid, add column if not exists hotel_id uuid,
  add column if not exists criado_por uuid, add column if not exists anulada_por uuid, add column if not exists anulada_em timestamptz,
  add column if not exists motivo text, add column if not exists origem_ref uuid;
update hotel.conta_linhas l set hotel_id = r.hotel_id, company_id = r.company_id from hotel.reservas r where r.id = l.reserva_id;
alter table hotel.reservas add column if not exists preco_combinado_por uuid, add column if not exists preco_combinado_em timestamptz;
alter table hotel.definicoes add column if not exists actualizado_em timestamptz default now();
alter table public.profiles add column if not exists full_name text, add column if not exists company_id uuid;
create table if not exists hotel.equipa (company_id uuid, user_id uuid, papel text, activo boolean default true, criado_em timestamptz default now());
create table if not exists hotel.avisos (id uuid primary key default gen_random_uuid(), company_id uuid, hotel_id uuid, tipo text,
  reserva_id uuid, quarto_id uuid, criado_em timestamptz default now(), tentativas int default 0, enviado_em timestamptz,
  enviados int, erro text, verificacao_id uuid,
  constraint avisos_tipo_check check (tipo = any (array['pedido_online'::text, 'por_limpar'::text, 'horas_antes'::text, 'verificacao'::text])));
create or replace function hotel._papel() returns text language sql stable as $$ select nullif(current_setting('t.papel', true), '') $$;
create or replace function hotel._aviso_mensagem(a hotel.avisos) returns jsonb language sql stable as $$ select null::jsonb $$;
create or replace function public.is_owner_or_manager(u uuid) returns boolean language sql stable as $$
  select coalesce(current_setting('t.dono', true), '') = u::text $$;
create or replace function public.establishment_scope_of(u uuid, e uuid) returns uuid[] language sql stable as $$ select null::uuid[] $$;

create or replace function hotel._hora() returns time language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('t.hora', true), '')::time, (now() at time zone 'Africa/Luanda')::time); $$;
create or replace function hotel._noite_por_acabar(p_def hotel.definicoes, p_noite date) returns boolean language sql stable set search_path = '' as $$
  select coalesce(p_noite >= hotel._hoje() or (p_noite = hotel._hoje() - 1 and hotel._hora() < p_def.hora_saida), false); $$;
create or replace function hotel._noites_saida(r hotel.reservas) returns integer language sql stable set search_path = '' as $$
  select greatest(1, hotel._hoje() - r.entrada); $$;

create or replace function hotel._recibo(p_def hotel.definicoes, p_reserva uuid, p_papel text, p_cliente uuid, p_fonte public.invoices, p_dinheiro numeric, p_forma text, p_creditos jsonb DEFAULT '[]'::jsonb)
 RETURNS public.invoices LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
declare
  v_credito numeric := coalesce((select sum((c ->> 'valor')::numeric) from jsonb_array_elements(p_creditos) c), 0);
  v_pag jsonb;
begin
  v_pag := jsonb_build_array(jsonb_build_object('fonte', p_fonte.full_number, 'data', p_fonte.issue_date,
             'credito', round(p_dinheiro + v_credito, 2), 'debito', 0,
             'metodo', case when p_dinheiro > 0.005 then hotel._forma_codigo(p_forma) else 'CS' end))
        || coalesce((select jsonb_agg(jsonb_build_object('fonte', c ->> 'nc', 'data', c ->> 'data', 'credito', 0,
                                                         'debito', (c ->> 'valor')::numeric, 'metodo', 'CS'))
                       from jsonb_array_elements(p_creditos) c), '[]'::jsonb);
  return hotel._emitir(p_def, p_reserva, p_papel, 'RC', p_cliente,
    jsonb_build_array(jsonb_build_object('descricao', 'Pagamento ref. ' || p_fonte.full_number, 'quantidade', 1,
      'preco', round(p_dinheiro, 2), 'taxa', 0, 'ref_doc', p_fonte.full_number, 'ref_linha', 1, 'ref_motivo', 'Pagamento')),
    jsonb_build_object('pagamentos', v_pag, 'forma', case when p_dinheiro > 0.005 then p_forma end, 'notas', null));
end $function$;

create or replace function hotel.conta(p_reserva uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_def hotel.definicoes := hotel._exige('gerente', 'recepcao'); r hotel.reservas;
begin
  select * into r from hotel.reservas x where x.id = p_reserva and x.hotel_id = v_def.id;
  return jsonb_build_object('id', r.id, 'estado', r.estado, 'linhas', hotel._linhas(r, r.saida - r.entrada));
end $$;

CREATE OR REPLACE FUNCTION hotel.checkout(p_reserva uuid, p jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
declare
  v_def hotel.definicoes := hotel._exige('gerente', 'recepcao');
  r hotel.reservas; v_noites int; v_linhas jsonb; v_total numeric;
  v_forma text := nullif(p ->> 'forma', ''); v_credito boolean := coalesce((p ->> 'a_credito')::boolean, false);
  v_cli public.billing_clients; v_cli_caucao uuid; v_caucao numeric; v_ft public.invoices; v_nc public.invoices; v_falta numeric;
  v_creditos jsonb := '[]'::jsonb; v_usado numeric := 0; v_dinheiro numeric; v_devolver numeric := 0; c record;
begin
  perform hotel._trancar(v_def.id);
  select * into r from hotel.reservas x where x.id = p_reserva and x.hotel_id = v_def.id for update;
  if r.id is null then raise exception 'Reserva não encontrada.'; end if;
  if r.estado <> 'em_casa' then raise exception 'Só se faz o check-out de quem está em casa.'; end if;
  v_noites := hotel._noites_saida(r);
  update hotel.reservas set saida = entrada + v_noites where id = r.id returning * into r;
  v_linhas := hotel._linhas(r, v_noites);
  select coalesce(sum((e ->> 'total')::numeric), 0) into v_total from jsonb_array_elements(v_linhas) e;
  select coalesce(sum(x.disponivel), 0) into v_caucao from hotel._caucoes(r.id) x;
  select x.cliente into v_cli_caucao from hotel._caucoes(r.id) x where x.disponivel > 0 limit 1;
  v_cli := hotel._cliente(v_def.company_id, coalesce(nullif(p ->> 'cliente_id', '')::uuid, v_cli_caucao));
  if v_cli_caucao is not null and v_cli.id <> v_cli_caucao then
    raise exception 'A caução foi facturada a outro cliente. A factura final tem de ser ao mesmo cliente.';
  end if;
  if v_caucao <= 0.005 and not v_credito then
    if hotel._forma_codigo(v_forma) is null then raise exception 'Indique como foi paga a conta.'; end if;
    v_ft := hotel._emitir(v_def, r.id, 'factura', 'FR', v_cli.id, v_linhas, jsonb_build_object('forma', v_forma, 'notas', 'Estadia da reserva n.º ' || r.numero));
    v_dinheiro := v_ft.total;
  else
    v_ft := hotel._emitir(v_def, r.id, 'factura', 'FT', v_cli.id, v_linhas,
              jsonb_build_object('vencimento', case when v_credito then hotel._hoje() + 30 else hotel._hoje() end, 'notas', 'Estadia da reserva n.º ' || r.numero));
    v_falta := v_ft.total;
    for c in select * from hotel._caucoes(r.id) x where x.disponivel > 0.005 loop
      exit when v_falta <= 0.005;
      v_nc := hotel._nc_caucao(v_def, r.id, c.invoice_id, least(c.disponivel, v_falta), 'credit', 'Regularização');
      if v_nc.id is not null then
        v_creditos := v_creditos || jsonb_build_array(jsonb_build_object('nc', v_nc.full_number, 'data', v_nc.issue_date, 'valor', v_nc.total));
        v_usado := v_usado + v_nc.total; v_falta := round(v_falta - v_nc.total, 2);
      end if;
    end loop;
    v_dinheiro := case when v_credito then 0 else greatest(v_falta, 0) end;
    if v_dinheiro > 0.005 and hotel._forma_codigo(v_forma) is null then raise exception 'Indique como foi paga a conta.'; end if;
    if v_dinheiro > 0.005 or v_usado > 0.005 then perform hotel._recibo(v_def, r.id, 'recibo', v_cli.id, v_ft, v_dinheiro, v_forma, v_creditos); end if;
    for c in select * from hotel._caucoes(r.id) x where x.disponivel > 0.005 loop
      v_nc := hotel._nc_caucao(v_def, r.id, c.invoice_id, c.disponivel, 'refund', 'Devolução');
      if v_nc.id is not null then v_devolver := v_devolver + v_nc.total; end if;
    end loop;
  end if;
  update hotel.reservas set estado = 'saiu', checkout_em = now(), checkout_por = (select auth.uid()) where id = r.id;
  update hotel.quartos set limpeza = 'sujo', limpeza_em = now(), limpeza_por = (select auth.uid()) where id = r.quarto_id;
  return hotel.conta(r.id) || jsonb_build_object('resultado', jsonb_build_object(
    'noites', v_noites, 'total', v_ft.total, 'factura', v_ft.full_number, 'tipo', v_ft.document_type,
    'caucao_usada', v_usado, 'pago_agora', coalesce(v_dinheiro, 0), 'a_credito', v_credito,
    'por_pagar', case when v_credito then round(v_ft.total - v_usado, 2) else 0 end, 'devolver', v_devolver));
end $function$;

CREATE OR REPLACE FUNCTION hotel.conta_anular(p_linha uuid, p_motivo text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
declare v_def hotel.definicoes := hotel._exige('gerente'); l hotel.conta_linhas;
begin
  select * into l from hotel.conta_linhas x where x.id = p_linha and x.hotel_id = v_def.id for update;
  if l.id is null then raise exception 'Lançamento não encontrado.'; end if;
  if l.anulada then raise exception 'Este lançamento já está anulado.'; end if;
  if l.origem = 'restaurante' then raise exception 'Esta conta veio do restaurante.'; end if;
  if not exists (select 1 from hotel.reservas r where r.id = l.reserva_id and r.estado = 'em_casa') then raise exception 'A conta desta estadia já está fechada.'; end if;
  if length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Indique o motivo.'; end if;
  update hotel.conta_linhas set anulada = true, anulada_por = (select auth.uid()), anulada_em = now(), motivo = left(btrim(p_motivo), 300) where id = l.id;
  return hotel.conta(l.reserva_id);
end $function$;

CREATE OR REPLACE FUNCTION hotel.estadia_saida(p_reserva uuid, p_saida date)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
declare v_def hotel.definicoes := hotel._exige('gerente', 'recepcao'); r hotel.reservas;
begin
  select * into r from hotel.reservas x where x.id = p_reserva and x.hotel_id = v_def.id for update;
  if r.id is null then raise exception 'Reserva não encontrada.'; end if;
  if r.estado <> 'em_casa' then raise exception 'Só se muda a saída de quem está em casa.'; end if;
  if p_saida is null or p_saida <= hotel._hoje() or p_saida <= r.entrada then raise exception 'A nova saída tem de ser depois de hoje.'; end if;
  update hotel.reservas set saida = p_saida where id = r.id;
  return hotel.conta(r.id);
end $function$;

CREATE OR REPLACE FUNCTION hotel.reserva_cancelar(p_reserva uuid, p_motivo text DEFAULT NULL::text, p_caucao text DEFAULT NULL::text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
declare v_def hotel.definicoes := hotel._exige('gerente', 'recepcao'); v_r hotel.reservas; v_caucao numeric; c record;
begin
  select * into v_r from hotel.reservas r where r.id = p_reserva and r.hotel_id = v_def.id for update;
  if v_r.id is null then raise exception 'Reserva não encontrada.'; end if;
  if v_r.estado not in ('pendente', 'confirmada') then raise exception 'Esta reserva já não se cancela (está %).', replace(v_r.estado, '_', ' '); end if;
  select coalesce(sum(x.disponivel), 0) into v_caucao from hotel._caucoes(v_r.id) x;
  if v_caucao > 0.005 then
    if p_caucao is null or p_caucao not in ('devolver', 'manter') then
      raise exception 'Esta reserva tem % Kz de caução. Diga se a devolve ao hóspede ou se a mantém.', v_caucao using errcode = 'P0003';
    end if;
    if p_caucao = 'devolver' then
      for c in select * from hotel._caucoes(v_r.id) x where x.disponivel > 0.005 loop
        perform hotel._nc_caucao(v_def, v_r.id, c.invoice_id, c.disponivel, 'refund', 'Devolução do adiantamento ' || c.numero);
      end loop;
    end if;
  end if;
  update hotel.reservas set estado = 'cancelada', motivo = left(nullif(btrim(coalesce(p_motivo, '')), ''), 300) where id = v_r.id returning * into v_r;
  return hotel._reserva_json(v_r);
end $function$;
