do $$
declare h uuid := '11111111-1111-4111-8111-111111111111'; ps uuid; pd uuid; pc uuid; sol uuid; dup uuid; cas uuid; j jsonb; hp uuid; hoje date := current_date; n int := 0;
begin
  insert into hotel.definicoes(id, codigo) values (h, 'pedras-negras');
  perform set_config('t.hotel', h::text, false); perform set_config('t.papel', 'gerente', false);
  insert into public.billing_products(company_id, name, price) select company_id, 'Quarto Solteiro', 35000 from hotel.definicoes where id = h returning id into ps;
  insert into public.billing_products(company_id, name, price) select company_id, 'Quarto Solteiro Duplo', 45000 from hotel.definicoes where id = h returning id into pd;
  insert into public.billing_products(company_id, name, price) select company_id, 'Quarto Casal', 45000 from hotel.definicoes where id = h returning id into pc;
  j := hotel.tipo_guardar(null, pc, 'Quarto Casal', null, 2); cas := (select id from hotel.tipos where nome = 'Quarto Casal');
  j := hotel.tipo_guardar(null, ps, 'Quarto solteiro', null, 1); sol := (select id from hotel.tipos where nome = 'Quarto solteiro');
  j := hotel.tipo_guardar(null, pd, 'Quarto solteiro duplo', 'O quarto de solteiro com mais uma cama.', 2, true, true, null, sol, null); dup := (select id from hotel.tipos where nome = 'Quarto solteiro duplo');
  j := hotel.quartos_criar_serie(sol, 101, 110, '0'); j := hotel.quartos_criar_serie(sol, 112, 114, '0');
  j := hotel.quartos_criar_serie(cas, 201, 206, '1');
  insert into hotel.hospedes(nome) values ('Maria Kiala'),('João Neto'),('Paulo Quitumba'),('Ana Domingos'),('Rui Baptista'),('Teresa Lopes'),('Carlos Mendes');
  -- 101: duplo chega hoje, quarto por limpar (pôr a cama); 103: duplo chega amanhã, limpo (preparar); 104: montado duplo, solteiro chega hoje (tirar)
  insert into hotel.reservas(hotel_id, hospede_id, tipo_id, quarto_id, entrada, saida, adultos, estado, numero) values
    (h, (select id from hotel.hospedes where nome='Maria Kiala'), dup, (select id from hotel.quartos where nome='101'), hoje, hoje+3, 2, 'confirmada', 1),
    (h, (select id from hotel.hospedes where nome='João Neto'), dup, (select id from hotel.quartos where nome='103'), hoje+1, hoje+4, 2, 'confirmada', 2),
    (h, (select id from hotel.hospedes where nome='Paulo Quitumba'), sol, (select id from hotel.quartos where nome='104'), hoje, hoje+2, 1, 'confirmada', 3),
    (h, (select id from hotel.hospedes where nome='Ana Domingos'), sol, (select id from hotel.quartos where nome='102'), hoje-1, hoje+2, 1, 'em_casa', 4),
    (h, (select id from hotel.hospedes where nome='Rui Baptista'), dup, (select id from hotel.quartos where nome='105'), hoje-2, hoje+1, 2, 'em_casa', 5),
    (h, (select id from hotel.hospedes where nome='Teresa Lopes'), cas, (select id from hotel.quartos where nome='201'), hoje, hoje+5, 2, 'confirmada', 6),
    (h, (select id from hotel.hospedes where nome='Carlos Mendes'), dup, null, hoje+2, hoje+4, 2, 'confirmada', 7);
  update hotel.quartos set montado_como = dup where nome in ('104','105');
  update hotel.quartos set limpeza = 'sujo' where nome in ('101','106');
end $$;
