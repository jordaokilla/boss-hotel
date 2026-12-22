create table if not exists res (n serial, ok boolean, nome text);
create or replace function ok(c boolean, nome text) returns void language sql as $$ insert into res(ok, nome) values (coalesce(c,false), nome) $$;
create or replace function erro(sql text) returns text language plpgsql as $$ begin execute sql; return null; exception when others then return sqlerrm; end $$;
do $$
declare h uuid; ps uuid; pd uuid; pc uuid; sol uuid; dup uuid; cas uuid; q1 uuid; q2 uuid; q3 uuid; qc uuid; hp uuid; j jsonb; e text; r1 uuid; r2 uuid;
begin
  insert into hotel.definicoes(codigo) values ('pedras') returning id into h;
  perform set_config('t.hotel', h::text, false); perform set_config('t.papel', 'gerente', false); perform set_config('t.hoje', '2027-01-10', false);
  insert into public.billing_products(name, price) values ('Solteiro', 35000) returning id into ps;
  insert into public.billing_products(name, price) values ('Solteiro duplo', 45000) returning id into pd;
  insert into public.billing_products(name, price) values ('Casal', 45000) returning id into pc;
  update public.billing_products set company_id = (select company_id from hotel.definicoes where id = h);
  -- tipos e quartos
  j := hotel.tipo_guardar(null, ps, 'Quarto solteiro', null, 1); sol := (select id from hotel.tipos where nome = 'Quarto solteiro');
  j := hotel.tipo_guardar(null, pc, 'Quarto casal', null, 2); cas := (select id from hotel.tipos where nome = 'Quarto casal');
  j := hotel.tipo_guardar(null, pd, 'Quarto solteiro duplo', null, 2); dup := (select id from hotel.tipos where nome = 'Quarto solteiro duplo');
  j := hotel.quartos_criar_serie(sol, 101, 103);
  j := hotel.quartos_criar_serie(cas, 201, 201);
  select id into q1 from hotel.quartos where nome='101'; select id into q2 from hotel.quartos where nome='102'; select id into q3 from hotel.quartos where nome='103'; select id into qc from hotel.quartos where nome='201';
  -- antes: o duplo não aparece
  perform ok(not exists (select 1 from jsonb_array_elements(hotel.disponibilidade('2027-01-10','2027-01-12')) x where x->>'nome' = 'Quarto solteiro duplo'), 'antes: duplo sem quartos não aparece');
  -- regras do tipo_guardar
  e := erro(format('select hotel.tipo_guardar(%L, %L, ''Quarto solteiro'', null, 1, true, true, null, %L)', sol, ps, dup));
  perform ok(e like '%quarto(s) seu(s)%', 'tipo com quartos não pode usar os de outro: ' || coalesce(e,''));
  e := erro(format('select hotel.tipo_guardar(%L, %L, ''Quarto solteiro duplo'', null, 2, true, true, null, null, 3)', dup, pd));
  perform ok(e like '%limite por noite só%', 'limite sem grupo recusado');
  j := hotel.tipo_guardar(dup, pd, 'Quarto solteiro duplo', null, 2, true, true, null, sol, null);
  perform ok((select usa_quartos_de from hotel.tipos where id = dup) = sol, 'duplo passa a usar os quartos do solteiro');
  perform ok((select (x->>'quartos')::int from jsonb_array_elements(hotel.tipos()) x where x->>'id' = dup::text) = 3, 'duplo mostra os 3 quartos do grupo');
  e := erro(format('select hotel.quarto_guardar(null, %L, ''104'')', dup));
  perform ok(e like '%usa os quartos de%', 'não se cria quarto num tipo sem quartos próprios');
  e := erro(format('select hotel.quartos_criar_serie(%L, 105, 106)', dup));
  perform ok(e like '%usa os quartos de%', 'nem em série');
  e := erro(format('select hotel.tipo_guardar(%L, %L, ''Quarto casal'', null, 2, true, true, null, %L)', cas, pc, dup));
  perform ok(e is not null, 'não se encadeia (usar os quartos de um tipo que usa os de outro): ' || coalesce(e,''));
  -- disponibilidade
  j := hotel.disponibilidade('2027-01-10','2027-01-12');
  perform ok((select (x->>'livres')::int from jsonb_array_elements(j) x where x->>'nome'='Quarto solteiro duplo') = 3, 'duplo com 3 livres');
  perform ok((select jsonb_array_length(x->'quartos_livres') from jsonb_array_elements(j) x where x->>'nome'='Quarto solteiro duplo') = 3, 'duplo lista os 3 quartos');
  perform ok((select (x->>'preco_noite')::numeric from jsonb_array_elements(j) x where x->>'nome'='Quarto solteiro duplo') = 45000, 'duplo com o seu preço');
  -- reservas: uma de cada tipo sem quarto, uma duplo no 101
  insert into hotel.hospedes(nome) values ('Ana') returning id into hp;
  perform hotel._conferir((select d from hotel.definicoes d where id=h), dup, q1, '2027-01-10', '2027-01-12', 2, 0, null);
  insert into hotel.reservas(hotel_id, hospede_id, tipo_id, quarto_id, entrada, saida, adultos, estado, numero) values (h, hp, dup, q1, '2027-01-10','2027-01-12', 2, 'confirmada', 1) returning id into r1;
  perform ok(hotel._livres(h, sol, '2027-01-10','2027-01-12') = 2, 'duplo no 101 gasta um do solteiro');
  perform ok(hotel._livres(h, dup, '2027-01-10','2027-01-12') = 2, 'e do duplo');
  perform hotel._conferir((select d from hotel.definicoes d where id=h), sol, null, '2027-01-11', '2027-01-13', 1, 0, null);
  insert into hotel.reservas(hotel_id, hospede_id, tipo_id, entrada, saida, estado, numero) values (h, hp, sol, '2027-01-11','2027-01-13', 'confirmada', 2);
  perform hotel._conferir((select d from hotel.definicoes d where id=h), dup, null, '2027-01-11', '2027-01-12', 2, 0, null);
  insert into hotel.reservas(hotel_id, hospede_id, tipo_id, entrada, saida, adultos, estado, numero) values (h, hp, dup, '2027-01-11','2027-01-12', 2, 'confirmada', 3) returning id into r2;
  perform ok(hotel._livres(h, sol, '2027-01-11','2027-01-12') = 0, 'noite 11: 3 reservas, grupo cheio (solteiro)');
  perform ok(hotel._livres(h, dup, '2027-01-11','2027-01-12') = 0, 'noite 11: grupo cheio (duplo)');
  e := erro(format('select hotel._conferir((select d from hotel.definicoes d where id=%L), %L, null, ''2027-01-11'', ''2027-01-12'', 1, 0, null)', h, sol));
  perform ok(e like 'Não há quartos%', 'solteiro recusado com o grupo cheio');
  e := erro(format('select hotel._conferir((select d from hotel.definicoes d where id=%L), %L, null, ''2027-01-11'', ''2027-01-12'', 2, 0, null)', h, dup));
  perform ok(e like 'Não há quartos%', 'duplo recusado com o grupo cheio');
  perform ok(hotel._livres(h, cas, '2027-01-11','2027-01-12') = 1, 'casal não é afectado');
  -- subida de categoria: duplo posto no casal gasta o casal, liberta o grupo
  perform hotel._conferir((select d from hotel.definicoes d where id=h), dup, qc, '2027-01-11', '2027-01-12', 2, 0, r2);
  update hotel.reservas set quarto_id = qc where id = r2;
  perform ok(hotel._livres(h, cas, '2027-01-11','2027-01-12') = 0 and hotel._livres(h, sol, '2027-01-11','2027-01-12') = 1, 'duplo no quarto casal gasta o casal');
  -- mesmo quarto nunca duas vezes
  e := erro(format('insert into hotel.reservas(hotel_id, hospede_id, tipo_id, quarto_id, entrada, saida, estado) values (%L, %L, %L, %L, ''2027-01-11'', ''2027-01-12'', ''confirmada'')', h, hp, sol, q1));
  perform ok(e like '%já está reservado%', 'o 101 não é vendido duas vezes');
  -- limite por noite
  j := hotel.tipo_guardar(dup, pd, 'Quarto solteiro duplo', null, 2, true, true, null, sol, 1);
  perform ok(hotel._livres(h, dup, '2027-01-10','2027-01-11') = 0, 'limite 1: o duplo do 101 já gasta o limite');
  perform ok(hotel._livres(h, sol, '2027-01-10','2027-01-11') = 2, 'limite do duplo não mexe no solteiro');
  perform ok(hotel._livres(h, dup, '2027-01-12','2027-01-13') = 1, 'outra noite: 1 livre no duplo');
  e := erro(format('select hotel._conferir((select d from hotel.definicoes d where id=%L), %L, %L, ''2027-01-10'', ''2027-01-11'', 2, 0, null)', h, dup, q2));
  perform ok(e like 'Não há quartos%', 'limite cumprido também com quarto escolhido');
  j := hotel.tipo_guardar(dup, pd, 'Quarto solteiro duplo', null, 2, true, true, null, sol, null);
  -- online
  update hotel.definicoes set codigo = 'pedras' where id = h;
  j := hotel.publico_disponibilidade('pedras', '2027-01-12', '2027-01-13', 2, 0);
  perform ok((select (x->>'disponivel')::boolean from jsonb_array_elements(j->'tipos') x where x->>'nome'='Quarto solteiro duplo'), 'online: duplo disponível para 2');
  perform ok(not (select (x->>'cabe')::boolean from jsonb_array_elements(j->'tipos') x where x->>'nome'='Quarto solteiro'), 'online: solteiro não leva 2');
  -- mapa
  j := hotel.mapa('2027-01-10', 3);
  perform ok((select x->>'usa_quartos_de' from jsonb_array_elements(j->'livres_por_dia') x where x->>'tipo'='Quarto solteiro duplo') = sol::text, 'mapa diz o grupo do duplo');
  perform ok((select x->>'tipo' from jsonb_array_elements(j->'reservas') x where (x->>'numero')::int = 1) = 'Quarto solteiro duplo', 'mapa diz o tipo vendido');
  -- limpeza: 101 tem o duplo hoje (10/01) e está montado como solteiro
  update hotel.quartos set limpeza = 'sujo' where id = q1;
  j := hotel.limpeza_lista();
  perform ok((select x->'preparar'->>'tipo' from jsonb_array_elements(j) x where x->>'nome'='101') = 'Quarto solteiro duplo', 'limpeza: 101 para preparar como duplo');
  perform ok((select x->'preparar'->>'antes' from jsonb_array_elements(j) x where x->>'nome'='101') = 'Quarto solteiro', 'limpeza: estava como solteiro');
  perform ok((select x->'preparar' from jsonb_array_elements(j) x where x->>'nome'='102') = 'null'::jsonb, 'limpeza: 102 sem aviso');
  update hotel.quartos set limpeza = 'limpo' where id = q1;
  perform ok((select montado_como from hotel.quartos where id = q1) = dup, 'ao ficar limpo, fica montado como duplo');
  perform ok((select x->'preparar' from jsonb_array_elements(hotel.limpeza_lista()) x where x->>'nome'='101') = 'null'::jsonb, 'e o aviso some');
  -- depois do duplo, o próximo é solteiro: aviso «tirar a cama»
  update hotel.reservas set estado = 'saiu' where id = r1;
  insert into hotel.reservas(hotel_id, hospede_id, tipo_id, quarto_id, entrada, saida, estado, numero) values (h, hp, sol, q1, '2027-01-11','2027-01-12', 'confirmada', 4);
  j := hotel.limpeza_lista();
  perform ok((select x->'preparar'->>'tipo' from jsonb_array_elements(j) x where x->>'nome'='101') = 'Quarto solteiro'
             and (select (x->'preparar'->>'capacidade_antes')::int from jsonb_array_elements(j) x where x->>'nome'='101') = 2, 'limpeza: tirar a cama para o solteiro de amanhã');
  perform set_config('t.papel', 'limpeza', false);
  j := hotel.quarto_preparado(q1);
  perform ok((select montado_como from hotel.quartos where id = q1) is null, 'quarto preparado: volta a solteiro (o seu tipo)');
  e := erro(format('select hotel.quarto_preparado(%L)', q3));
  perform ok(e like '%nada a preparar%', 'sem ninguém para breve, nada a preparar');
  perform set_config('t.papel', 'gerente', false);
  -- mudar o tipo do quarto limpa a montagem
  update hotel.quartos set montado_como = dup where id = q3;
  j := hotel.quarto_guardar(q3, cas, '103');
  perform ok((select montado_como from hotel.quartos where id = q3) is null, 'mudar o tipo do quarto apaga a montagem');
  -- desligar o solteiro com o duplo activo
  e := erro(format('select hotel.tipo_guardar(%L, %L, ''Quarto solteiro'', null, 1, true, false)', sol, ps));
  perform ok(e is not null, 'não se desliga o tipo com quartos/duplo');
end $$;
select case when ok then '✓' else '✗' end || ' ' || nome from res order by n;
select count(*) filter (where ok) || ' certas, ' || count(*) filter (where not ok) || ' erradas' from res;
