-- Semente para a prova no navegador (base «provas_hotel» montada por appbossao/supabase/tests/hotel/correr.sh).
-- Duas empresas: «Endiama Teste, EP» perto do limite e «Unitel Teste, SA» acima dele, com hóspedes em casa, uma factura
-- a crédito por pagar e uma reserva por chegar. As datas são as de hoje (psql -v hoje=AAAA-MM-DD).
\set ON_ERROR_STOP 1
select set_config('t.uid', '00000000-0000-0000-0000-0000000000f2', false), set_config('t.gere', '00000000-0000-0000-0000-0000000000f2', false),
       set_config('t.hoje', :'hoje', false), set_config('t.hora', '10:00', false);
insert into public.billing_clients (id, company_id, name, nif) values
  ('00000000-0000-0000-0000-00000000cb01', '00000000-0000-0000-0000-0000000000e0', 'Endiama Teste, EP', '5410000011'),
  ('00000000-0000-0000-0000-00000000cb02', '00000000-0000-0000-0000-0000000000e0', 'Unitel Teste, SA', '5410000022');
insert into hotel.quartos (id, company_id, hotel_id, tipo_id, nome, ordem) values
  ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-0000000000e0', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', '201', 11),
  ('00000000-0000-0000-0000-000000000202', '00000000-0000-0000-0000-0000000000e0', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', '202', 12),
  ('00000000-0000-0000-0000-000000000203', '00000000-0000-0000-0000-0000000000e0', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', '203', 13),
  ('00000000-0000-0000-0000-000000000204', '00000000-0000-0000-0000-0000000000e0', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', '204', 14);
create temp table r (nome text, id uuid);
-- As reservas fazem-se «há 4 dias», antes de todas as entradas.
select set_config('t.hoje', (:'hoje'::date - 4)::text, false);
insert into r select 'Manuel Ventura', (hotel.reserva_guardar(jsonb_build_object('nome', 'Manuel Ventura', 'telefone', '+244 923 111 222', 'tipo_id', '00000000-0000-0000-0000-0000000000a1',
  'quarto_id', '00000000-0000-0000-0000-000000000201', 'entrada', (:'hoje'::date - 2)::text, 'saida', (:'hoje'::date + 3)::text)) ->> 'id')::uuid;
insert into r select 'Teresa Lopes', (hotel.reserva_guardar(jsonb_build_object('nome', 'Teresa Lopes', 'telefone', '+244 923 333 444', 'tipo_id', '00000000-0000-0000-0000-0000000000a1',
  'quarto_id', '00000000-0000-0000-0000-000000000202', 'entrada', (:'hoje'::date - 1)::text, 'saida', (:'hoje'::date + 1)::text)) ->> 'id')::uuid;
insert into r select 'Paulo Neto', (hotel.reserva_guardar(jsonb_build_object('nome', 'Paulo Neto', 'telefone', '+244 923 555 666', 'tipo_id', '00000000-0000-0000-0000-0000000000a1',
  'quarto_id', '00000000-0000-0000-0000-000000000203', 'entrada', (:'hoje'::date - 4)::text, 'saida', (:'hoje'::date - 1)::text)) ->> 'id')::uuid;
insert into r select 'Joana Mateus', (hotel.reserva_guardar(jsonb_build_object('nome', 'Joana Mateus', 'telefone', '+244 923 777 888', 'tipo_id', '00000000-0000-0000-0000-0000000000a1',
  'quarto_id', '00000000-0000-0000-0000-000000000204', 'entrada', (:'hoje'::date + 5)::text, 'saida', (:'hoje'::date + 8)::text)) ->> 'id')::uuid;
-- O Paulo esteve cá antes e saiu a crédito para a Unitel (factura por pagar).
select set_config('t.hoje', (:'hoje'::date - 4)::text, false);
select hotel.reserva_empresa_definir((select id from r where nome = 'Paulo Neto'), '00000000-0000-0000-0000-00000000cb02');
select hotel.checkin((select id from r where nome = 'Paulo Neto'), '{"documento_tipo":"bi","documento":"009","nacionalidade":"Angolana","mesmo_por_limpar":true}');
select set_config('t.hoje', (:'hoje'::date - 2)::text, false);
select hotel.reserva_empresa_definir((select id from r where nome = 'Manuel Ventura'), '00000000-0000-0000-0000-00000000cb01');
select hotel.checkin((select id from r where nome = 'Manuel Ventura'), '{"documento_tipo":"bi","documento":"010","nacionalidade":"Angolana","mesmo_por_limpar":true}');
select set_config('t.hoje', (:'hoje'::date - 1)::text, false);
select hotel.checkout((select id from r where nome = 'Paulo Neto'), '{"a_credito":true,"cliente_id":"00000000-0000-0000-0000-00000000cb02"}');
select hotel.reserva_empresa_definir((select id from r where nome = 'Teresa Lopes'), '00000000-0000-0000-0000-00000000cb02');
select hotel.checkin((select id from r where nome = 'Teresa Lopes'), '{"documento_tipo":"bi","documento":"011","nacionalidade":"Angolana","mesmo_por_limpar":true}');
select set_config('t.hoje', :'hoje', false);
select hotel.reserva_empresa_definir((select id from r where nome = 'Joana Mateus'), '00000000-0000-0000-0000-00000000cb01');
select hotel.empresa_limite('00000000-0000-0000-0000-00000000cb01', 70000);
select hotel.empresa_limite('00000000-0000-0000-0000-00000000cb02', 40000);
select e ->> 'nome', e ->> 'total', e ->> 'limite', e ->> 'estado' from jsonb_array_elements(hotel.empresas()) e;
