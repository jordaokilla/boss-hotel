-- Semente da prova no navegador da multa por cancelamento (provas_navegador.mjs), sobre a base «provas_hotel» montada
-- pelo appbossao (supabase/tests/hotel/correr.sh, com a migração 20270760090000_hotel_multa_cancelamento.sql).
-- As datas contam a partir de hoje: a «Carla» chega amanhã (já fora do prazo de 48 horas), a «Bela» daqui a 10 dias.
\set ON_ERROR_STOP 1
truncate hotel.documentos, hotel.reservas, hotel.hospedes, hotel.quartos, hotel.tipos, hotel.equipa, hotel.definicoes,
  public.invoice_items, public.document_payments, public.invoice_audit_log, public.invoices, public.billing_clients,
  public.billing_products, public.profiles, public.companies cascade;
insert into public.companies values ('00000000-0000-0000-0000-0000000000e0', 'Hotel de prova, Lda', '5000000001', 'Luanda');
insert into public.profiles (id, company_id, full_name) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000e0', 'Rosa Recepção'),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000e0', 'Gil Gerente');
insert into public.billing_clients (company_id, name, nif) values ('00000000-0000-0000-0000-0000000000e0', 'Consumidor final', '999999999');
insert into public.billing_products (id, company_id, name, price, vat_rate) values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000e0', 'Duplo', 10000, 14);
insert into hotel.definicoes (id, company_id, nome, codigo_publico, reservas_online) values
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000e0', 'Hotel de prova', 'teste-hotel', true);
insert into hotel.equipa (company_id, user_id, papel) values ('00000000-0000-0000-0000-0000000000e0', '00000000-0000-0000-0000-0000000000f1', 'recepcao');
insert into hotel.tipos (id, company_id, hotel_id, product_id, nome) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e0', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'Duplo');
insert into hotel.quartos (company_id, hotel_id, tipo_id, nome, ordem)
select '00000000-0000-0000-0000-0000000000e0', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', n::text, n from generate_series(101, 106) n;
create or replace function hotel._hoje() returns date language sql stable as $$ select (now() at time zone 'Africa/Luanda')::date $$;
create or replace function hotel._agora() returns timestamptz language sql stable as $$ select now() $$;
select set_config('t.uid', '00000000-0000-0000-0000-0000000000f2', false), set_config('t.gere', '00000000-0000-0000-0000-0000000000f2', false);
select hotel.cancelamento_regra_guardar(48, 50);
create function pg_temp.reservar(p_nome text, p_de int, p_noites int, p_caucao numeric) returns void language plpgsql as $$
declare v uuid; begin
  v := (hotel.reserva_guardar(jsonb_build_object('nome', p_nome, 'telefone', '+244 923 000 000', 'tipo_id', '00000000-0000-0000-0000-0000000000a1',
        'entrada', hotel._hoje() + p_de, 'saida', hotel._hoje() + p_de + p_noites)) ->> 'id')::uuid;
  if p_caucao > 0 then perform hotel.caucao(v, p_caucao, 'numerario'); end if;
end $$;
select pg_temp.reservar('Carla Tardia', 1, 2, 22800);
select pg_temp.reservar('Bela Cedo', 10, 2, 22800);
select pg_temp.reservar('Dina Toda', 1, 1, 11400);
update hotel.reservas set cancelamento_multa = 100 where hospede_id = (select id from hotel.hospedes where nome = 'Dina Toda');
select pg_temp.reservar('Edu Gerente', 1, 2, 22800);
