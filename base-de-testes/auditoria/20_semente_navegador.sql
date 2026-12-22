-- Hotel de prova para provas_navegador.mjs (Postgres local, base «ui»).
insert into hotel.definicoes (id, nome) values ('11111111-1111-4111-8111-111111111111', 'Hotel de prova');
insert into public.billing_products (id, name, price, vat_rate) values ('00000000-0000-0000-0000-0000000000b1', 'Quarto Duplo', 30000, 14), ('00000000-0000-0000-0000-0000000000b2', 'Suite', 52000, 14);
insert into hotel.tipos (id, hotel_id, product_id, nome, capacidade, ordem) values
 ('00000000-0000-0000-0000-0000000000a1', '11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-0000000000b1', 'Quarto Duplo', 2, 1),
 ('00000000-0000-0000-0000-0000000000a2', '11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-0000000000b2', 'Suite', 3, 2);
insert into hotel.quartos (id, hotel_id, tipo_id, nome, piso, ordem) select ('00000000-0000-0000-0000-0000000000c' || (n - 100))::uuid, '11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-0000000000a1', n::text, '1', n from generate_series(101,104) n;
insert into hotel.quartos (hotel_id, tipo_id, nome, piso, ordem) select '11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-0000000000a2', n::text, '2', n from generate_series(201,202) n;
insert into hotel.hospedes (id, hotel_id, nome) values ('00000000-0000-0000-0000-0000000000d1', '11111111-1111-4111-8111-111111111111', 'Maria Kiala');
insert into hotel.reservas (id, hotel_id, numero, hospede_id, tipo_id, quarto_id, entrada, saida, adultos, estado)
 select '00000000-0000-0000-0000-000000000e01', '11111111-1111-4111-8111-111111111111', 41, '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', (select id from hotel.quartos where nome='102'), current_date+3, current_date+6, 2, 'confirmada';
insert into hotel.reservas (hotel_id, numero, hospede_id, tipo_id, quarto_id, entrada, saida, adultos, estado)
 select '11111111-1111-4111-8111-111111111111', 40+n, '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', (select id from hotel.quartos where nome=(100+n)::text), current_date+3, current_date+6, 2, 'confirmada' from generate_series(3,4) n;
