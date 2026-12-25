-- Dados: a empresa, o «Consumidor final», um cliente com NIF, o armazém e três hóspedes em casa (datas de Dezembro de
-- 2026, porque a data da factura é conferida com o relógio verdadeiro: até 60 dias para trás).
update public.companies set name = 'Hotel Teste, Lda', nif = '5000000001', address = 'Luanda';
insert into public.billing_clients (id, company_id, name, nif) values
  ('00000000-0000-0000-0000-0000000000f9', '00000000-0000-0000-0000-00000000c0c0', 'Consumidor final', '999999999'),
  ('00000000-0000-0000-0000-0000000000fa', '00000000-0000-0000-0000-00000000c0c0', 'Empresa Guardada, Lda', '5417000000');
insert into public.warehouses (company_id) values ('00000000-0000-0000-0000-00000000c0c0');
update public.billing_products set company_id = '00000000-0000-0000-0000-00000000c0c0';
insert into public.billing_products (id, company_id, name, price, vat_rate) values ('00000000-0000-0000-0000-0000000000b9', '00000000-0000-0000-0000-00000000c0c0', 'Água 1,5 l', 500, 14);
insert into hotel.hospedes (id, hotel_id, nome) values
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-000000000001', 'Bruno'),
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-000000000001', 'Carla'),
  ('00000000-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-000000000001', 'Dino');
update hotel.reservas set estado = 'saiu' where numero = 1;
select set_config('t.hoje', (now() at time zone 'Africa/Luanda')::date::text, false);
insert into hotel.reservas (id, hotel_id, numero, hospede_id, tipo_id, quarto_id, entrada, saida, estado) values
  ('00000000-0000-0000-0000-000000000e02', '00000000-0000-0000-0000-000000000001', 2, '00000000-0000-0000-0000-0000000000d2',
   '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', hotel._hoje() - 2, hotel._hoje() + 1, 'em_casa'),
  ('00000000-0000-0000-0000-000000000e03', '00000000-0000-0000-0000-000000000001', 3, '00000000-0000-0000-0000-0000000000d3',
   '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c2', hotel._hoje() - 1, hotel._hoje() + 2, 'em_casa'),
  ('00000000-0000-0000-0000-000000000e04', '00000000-0000-0000-0000-000000000001', 4, '00000000-0000-0000-0000-0000000000d4',
   '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000c3', hotel._hoje() - 3, hotel._hoje(), 'em_casa');
update hotel.definicoes set ultimo_numero = 4;
-- Um extra na conta do Bruno e uma caução (FA) de 5 000 Kz da Carla e de 200 000 Kz do Dino, à Empresa Guardada.
insert into hotel.conta_linhas (reserva_id, product_id, descricao, quantidade, preco_unitario, taxa_iva)
values ('00000000-0000-0000-0000-000000000e02', '00000000-0000-0000-0000-0000000000b9', 'Água 1,5 l', 2, 500, 14);
select set_config('t.papel', 'recepcao', false), set_config('t.hotel', '00000000-0000-0000-0000-000000000001', false),
       set_config('t.uid', '00000000-0000-0000-0000-0000000000f1', false);
select hotel._emitir(d, '00000000-0000-0000-0000-000000000e03', 'caucao', 'FA', '00000000-0000-0000-0000-0000000000fa',
         '[{"descricao":"Adiantamento","quantidade":1,"preco":4385.97,"taxa":14}]'::jsonb) from hotel.definicoes d;
select hotel._emitir(d, '00000000-0000-0000-0000-000000000e04', 'caucao', 'FA', '00000000-0000-0000-0000-0000000000fa',
         '[{"descricao":"Adiantamento","quantidade":1,"preco":175438.60,"taxa":14}]'::jsonb) from hotel.definicoes d;
