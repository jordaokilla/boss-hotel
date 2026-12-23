-- Semente da prova no navegador (base local «ui2»): duas épocas a partir de hoje e duas reservas (uma a cruzar a
-- época, outra com preço combinado). Correr depois de 05_dados_antes.sql e da migração.
select set_config('t.hoje', ((now() at time zone 'Africa/Luanda')::date)::text, false);
set t.hotel = '00000000-0000-0000-0000-000000000001'; set t.papel = 'gerente'; set t.uid = '00000000-0000-0000-0000-0000000000f1';
update public.billing_products set price = 30000 where id = '00000000-0000-0000-0000-0000000000b1';
update public.billing_products set price = 50000 where id = '00000000-0000-0000-0000-0000000000b2';
update hotel.tipos set nome = 'Quarto Duplo' where id = '00000000-0000-0000-0000-0000000000a1';
update hotel.hospedes set nome = 'Maria Kiala', telefone = '923 000 111' where id = '00000000-0000-0000-0000-0000000000d1';
select hotel.epoca_guardar(jsonb_build_object('nome', 'Época alta', 'de', hotel._hoje() - 2, 'ate', hotel._hoje() + 5 + 15, 'precos',
  '[{"tipo_id":"00000000-0000-0000-0000-0000000000a1","preco":42000},{"tipo_id":"00000000-0000-0000-0000-0000000000a2","preco":68000}]'::jsonb));
select hotel.epoca_guardar(jsonb_build_object('nome', 'Fim de ano', 'de', hotel._hoje() + 40, 'ate', hotel._hoje() + 45, 'precos',
  '[{"tipo_id":"00000000-0000-0000-0000-0000000000a1","preco":55000}]'::jsonb));
-- A Época alta começou há dois dias: a reserva de hoje+18 a hoje+24 apanha 3 noites da época e 3 fora.
select hotel.reserva_guardar(jsonb_build_object('tipo_id', '00000000-0000-0000-0000-0000000000a1', 'quarto_id', '00000000-0000-0000-0000-0000000000c2',
  'entrada', hotel._hoje() + 18, 'saida', hotel._hoje() + 24, 'hospede_id', '00000000-0000-0000-0000-0000000000d1', 'origem', 'telefone', 'nota', 'Chega tarde'));
select hotel.reserva_guardar(jsonb_build_object('tipo_id', '00000000-0000-0000-0000-0000000000a2',
  'entrada', hotel._hoje() + 3, 'saida', hotel._hoje() + 6, 'nome', 'Sonangol (João Neto)', 'telefone', '923 111 222', 'origem', 'email', 'preco_combinado', 55000));
