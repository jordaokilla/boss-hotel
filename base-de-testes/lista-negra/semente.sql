-- Semente da prova no navegador da lista negra: uma empresa nova («Hotel Kianda») numa cópia da base das provas do
-- appbossao (supabase/tests/hotel/correr.sh monta-a com as migrações verdadeiras). O dia é o de hoje (t.hoje).
\set ON_ERROR_STOP 1
insert into public.companies values ('00000000-0000-0000-0000-0000000003e0', 'Hotel Kianda, Lda', '5000000300', 'Luanda');
insert into public.profiles (id, company_id, full_name) values
  ('00000000-0000-0000-0000-0000000003f1', '00000000-0000-0000-0000-0000000003e0', 'Rui Recepção'),
  ('00000000-0000-0000-0000-0000000003f2', '00000000-0000-0000-0000-0000000003e0', 'Helena Gerente');
insert into public.billing_clients (company_id, name, nif) values ('00000000-0000-0000-0000-0000000003e0', 'Consumidor final', '999999999');
insert into public.billing_products (id, company_id, name, price, vat_rate) values ('00000000-0000-0000-0000-0000000003b1', '00000000-0000-0000-0000-0000000003e0', 'Duplo Standard', 35000, 14);
insert into hotel.definicoes (id, company_id, nome, codigo_publico, reservas_online) values ('00000000-0000-0000-0000-000000000301', '00000000-0000-0000-0000-0000000003e0', 'Hotel Kianda', 'kianda', true);
insert into hotel.equipa (company_id, user_id, papel) values ('00000000-0000-0000-0000-0000000003e0', '00000000-0000-0000-0000-0000000003f1', 'recepcao');
insert into hotel.tipos (id, company_id, hotel_id, product_id, nome) values ('00000000-0000-0000-0000-0000000003a1', '00000000-0000-0000-0000-0000000003e0', '00000000-0000-0000-0000-000000000301', '00000000-0000-0000-0000-0000000003b1', 'Duplo Standard');
insert into hotel.quartos (id, company_id, hotel_id, tipo_id, nome, ordem)
select ('00000000-0000-0000-0000-0000000003' || n)::uuid, '00000000-0000-0000-0000-0000000003e0', '00000000-0000-0000-0000-000000000301', '00000000-0000-0000-0000-0000000003a1', n, n::int
  from unnest(array['11', '12', '13', '14', '15']) n;
select set_config('t.uid', '00000000-0000-0000-0000-0000000003f1', false), set_config('t.gere', '', false), set_config('t.hora', '10:00', false);
select hotel.reserva_guardar(jsonb_build_object('nome', x.nome, 'telefone', x.tel, 'email', x.email, 'tipo_id', '00000000-0000-0000-0000-0000000003a1',
  'quarto_id', ('00000000-0000-0000-0000-0000000003' || x.q)::uuid, 'entrada', hotel._hoje(), 'saida', hotel._hoje() + x.n, 'adultos', 2))
  from (values ('Mário Kiala Lopes', '+244 923 111 222', null, '11', 2), ('Ana Paula Dias', '+244 924 000 000', 'ana.dias@exemplo.ao', '12', 1),
               ('Joana Mbala', '+244 931 000 111', null, '13', 3), ('Carlos Manuel Neto', '+244 912 345 678', null, '14', 2)) x(nome, tel, email, q, n);
-- Avaliações de estadias anteriores (Novembro), com os dados que ficaram guardados.
insert into hotel.hospede_alertas (company_id, hotel_id, nivel, motivos, nota, nome, documento, telefone, email, criado_por, criado_em) values
  ('00000000-0000-0000-0000-0000000003e0', '00000000-0000-0000-0000-000000000301', 'lista_negra', '{danos,comportamento}',
   'Partiu a televisão do quarto 14 e insultou a recepção quando lhe pediram para pagar. Saiu sem pagar os danos.',
   'Mário Kiala Lopes', '004512337LA041', '923111222', null, '00000000-0000-0000-0000-0000000003f2', '2026-11-14 22:10+01'),
  ('00000000-0000-0000-0000-0000000003e0', '00000000-0000-0000-0000-000000000301', 'atencao', '{barulho}',
   'Festa no quarto até às 4h; os vizinhos queixaram-se. Pedir caução à entrada.',
   'Joana Mbala', null, '+244 931 000 111', null, '00000000-0000-0000-0000-0000000003f1', '2026-12-02 09:30+01'),
  ('00000000-0000-0000-0000-0000000003e0', '00000000-0000-0000-0000-000000000301', 'lista_negra', '{nao_pagou}',
   'Ficou 3 noites e saiu de madrugada sem pagar (cerca de 120 000 Kz).',
   'Carlos Manuel Neto', '007700123LA039', '+244 923 999 000', null, '00000000-0000-0000-0000-0000000003f2', '2026-10-20 08:00+01');
