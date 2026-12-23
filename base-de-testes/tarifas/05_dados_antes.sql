-- Dados de antes da migração: um hotel com dois tipos e uma reserva antiga (gatilho de preço de antes).
insert into hotel.definicoes (id, company_id, nome, codigo_publico) values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000c0c0', 'Teste', 'teste');
insert into public.billing_products (id, name, price, vat_rate) values
  ('00000000-0000-0000-0000-0000000000b1', 'Duplo', 10000, 14), ('00000000-0000-0000-0000-0000000000b2', 'Suite', 20000, 14);
insert into hotel.tipos (id, hotel_id, product_id, nome, capacidade, ordem) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'Duplo', 2, 1),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b2', 'Suite', 3, 2);
insert into hotel.quartos (id, hotel_id, tipo_id, nome) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', '101'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', '102'),
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', '201');
insert into hotel.hospedes (id, hotel_id, nome) values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-000000000001', 'Ana');
insert into hotel.reservas (id, hotel_id, numero, hospede_id, tipo_id, quarto_id, entrada, saida, estado, preco_noite) values
  ('00000000-0000-0000-0000-000000000e00', '00000000-0000-0000-0000-000000000001', 1, '00000000-0000-0000-0000-0000000000d1',
   '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', '2027-01-08', '2027-01-11', 'em_casa', 0);
update hotel.definicoes set ultimo_numero = 1;
-- O produto sobe depois da reserva: a reserva antiga tem de continuar a 11 400.
update public.billing_products set price = 12000 where id = '00000000-0000-0000-0000-0000000000b1';
