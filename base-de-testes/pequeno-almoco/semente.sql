-- Semente da prova no navegador do pequeno-almoço: uma empresa nova («Hotel Kianda») com hotel e restaurante, numa cópia
-- da base das provas do appbossao (supabase/tests/hotel/correr.sh monta-a com as migrações verdadeiras). Dia = t.hoje.
\set ON_ERROR_STOP 1
insert into public.companies values ('00000000-0000-0000-0000-0000000005e0', 'Hotel Kianda, Lda', '5000000500', 'Luanda');
insert into public.profiles (id, company_id, full_name) values
  ('00000000-0000-0000-0000-0000000005f1', '00000000-0000-0000-0000-0000000005e0', 'Rui Recepção'),
  ('00000000-0000-0000-0000-0000000005f2', '00000000-0000-0000-0000-0000000005e0', 'Helena Gerente');
insert into public.billing_clients (company_id, name, nif) values ('00000000-0000-0000-0000-0000000005e0', 'Consumidor final', '999999999');
insert into public.billing_products (id, company_id, name, price, vat_rate) values
  ('00000000-0000-0000-0000-0000000005b1', '00000000-0000-0000-0000-0000000005e0', 'Duplo Standard', 35000, 14),
  ('00000000-0000-0000-0000-0000000005b2', '00000000-0000-0000-0000-0000000005e0', 'Single', 25000, 14),
  ('00000000-0000-0000-0000-0000000005b3', '00000000-0000-0000-0000-0000000005e0', 'Pequeno-almoço', 7500, 14);
insert into hotel.definicoes (id, company_id, nome, codigo_publico) values ('00000000-0000-0000-0000-000000000501', '00000000-0000-0000-0000-0000000005e0', 'Hotel Kianda', 'kianda-pa');
insert into hotel.equipa (company_id, user_id, papel) values ('00000000-0000-0000-0000-0000000005e0', '00000000-0000-0000-0000-0000000005f1', 'recepcao');
insert into hotel.tipos (id, company_id, hotel_id, product_id, nome, ordem, capacidade) values
  ('00000000-0000-0000-0000-0000000005a1', '00000000-0000-0000-0000-0000000005e0', '00000000-0000-0000-0000-000000000501', '00000000-0000-0000-0000-0000000005b1', 'Duplo Standard', 1, 3),
  ('00000000-0000-0000-0000-0000000005a2', '00000000-0000-0000-0000-0000000005e0', '00000000-0000-0000-0000-000000000501', '00000000-0000-0000-0000-0000000005b2', 'Single', 2, 1);
insert into hotel.quartos (id, company_id, hotel_id, tipo_id, nome, ordem)
select ('00000000-0000-0000-0000-000000000' || n)::uuid, '00000000-0000-0000-0000-0000000005e0', '00000000-0000-0000-0000-000000000501',
       case when n::int < 104 then '00000000-0000-0000-0000-0000000005a1' else '00000000-0000-0000-0000-0000000005a2' end::uuid, n, n::int
  from unnest(array['101', '102', '103', '104']) n;
-- O restaurante da empresa (liga-se a este hotel por ser o único com quartos).
insert into restaurante.definicoes (company_id) values ('00000000-0000-0000-0000-0000000005e0');
select set_config('t.uid', '00000000-0000-0000-0000-0000000005f1', false), set_config('t.gere', '', false), set_config('t.hora', '08:00', false);
select hotel.reserva_guardar(jsonb_build_object('nome', x.nome, 'telefone', '+244 923 000 00' || x.q, 'tipo_id', x.tipo::uuid, 'quarto_id', ('00000000-0000-0000-0000-000000000' || x.q)::uuid,
  'entrada', hotel._hoje(), 'saida', hotel._hoje() + 3, 'adultos', x.a, 'criancas', x.c))
  from (values ('Ana Paula Silva', '00000000-0000-0000-0000-0000000005a1', '101', 2, 0), ('João Mendes', '00000000-0000-0000-0000-0000000005a1', '102', 2, 1),
               ('Marta Costa', '00000000-0000-0000-0000-0000000005a2', '104', 1, 0)) x(nome, tipo, q, a, c);
-- Passam a hóspedes em casa desde ontem (dormiram cá esta noite).
update hotel.reservas set estado = 'em_casa', entrada = hotel._hoje() - 1 where company_id = '00000000-0000-0000-0000-0000000005e0';
