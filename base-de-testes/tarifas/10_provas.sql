-- Provas das tarifas por época e do preço combinado (migração 20270601090000_hotel_tarifas_epoca.sql).
\set ON_ERROR_STOP 0
create or replace function pg_temp.ok(c boolean, nome text) returns void language plpgsql as $$
begin if coalesce(c, false) then raise notice 'OK   %', nome; else raise warning 'FALHA %', nome; end if; end $$;
create or replace function pg_temp.erro(sql text, contem text, nome text) returns void language plpgsql as $$
begin execute sql; raise warning 'FALHA % (não deu erro)', nome;
exception when others then
  if sqlerrm ilike '%' || contem || '%' then raise notice 'OK   % (%)', nome, sqlerrm; else raise warning 'FALHA % (erro: %)', nome, sqlerrm; end if; end $$;
create or replace function pg_temp.r(n bigint) returns hotel.reservas language sql as $$ select * from hotel.reservas where numero = n $$;
create or replace function pg_temp.total(n bigint) returns numeric language sql as $$ select (hotel._reserva_json(r) ->> 'total')::numeric from hotel.reservas r where numero = n $$;
create or replace function pg_temp.segs(n bigint) returns int language sql as $$ select jsonb_array_length(precos) from hotel.reservas where numero = n $$;
create or replace function pg_temp.linhas_total(n bigint, noites int) returns numeric language sql as $$
  select sum((e ->> 'total')::numeric) from hotel.reservas r, jsonb_array_elements(hotel._linhas(r, noites)) e where r.numero = n $$;
\set duplo '00000000-0000-0000-0000-0000000000a1'
\set suite '00000000-0000-0000-0000-0000000000a2'
\set hosp '00000000-0000-0000-0000-0000000000d1'
set t.hoje = '2027-01-10'; set t.hotel = '00000000-0000-0000-0000-000000000001'; set t.uid = '00000000-0000-0000-0000-0000000000f2';

-- 1. Reservas de antes
select pg_temp.ok(pg_temp.segs(1) = 1 and (pg_temp.r(1)).preco_noite = 11400, 'reserva antiga: um troço ao preço que tinha (11 400), mesmo com o produto a 12 000');
select pg_temp.ok(pg_temp.total(1) = 34200, 'reserva antiga: total 3 × 11 400 = 34 200');
update hotel.reservas set estado = 'em_casa', nota = 'x' where numero = 1;
select pg_temp.ok(pg_temp.segs(1) = 1 and (pg_temp.r(1)).preco_noite = 11400, 'mudar outra coisa (nota) não mexe no preço');
update hotel.reservas set preco_noite = 1, precos = '[]' where numero = 1;
select pg_temp.ok((pg_temp.r(1)).preco_noite = 11400 and pg_temp.segs(1) = 1, 'ninguém muda o preço à mão: o gatilho repõe-no');

-- 2. Épocas
set t.papel = 'recepcao';
select pg_temp.erro($$select hotel.epoca_guardar('{"nome":"Época alta","de":"2027-01-20","ate":"2027-01-31","precos":[{"tipo_id":"00000000-0000-0000-0000-0000000000a1","preco":15000}]}')$$, 'Sem permissão', 'a recepção não cria épocas');
set t.papel = 'gerente';
select pg_temp.ok(jsonb_array_length(hotel.epoca_guardar('{"nome":"Época alta","de":"2027-01-20","ate":"2027-01-31","precos":[{"tipo_id":"00000000-0000-0000-0000-0000000000a1","preco":15000},{"tipo_id":"00000000-0000-0000-0000-0000000000a2","preco":""}]}')) = 1, 'o gerente cria a «Época alta» (Duplo a 15 000; Suite vazia fica no preço de sempre)');
select pg_temp.ok((select count(*) from hotel.epoca_precos) = 1, 'o tipo deixado vazio não fica na época');
select pg_temp.erro($$select hotel.epoca_guardar('{"nome":"Fim de mês","de":"2027-01-30","ate":"2027-02-02","precos":[{"tipo_id":"00000000-0000-0000-0000-0000000000a1","preco":20000}]}')$$, 'cruzam-se com a época «Época alta»', 'épocas que se cruzam são recusadas');
select pg_temp.erro($$select hotel.epoca_guardar('{"nome":"Vazia","de":"2027-03-01","ate":"2027-03-05","precos":[]}')$$, 'pelo menos um tipo', 'época sem preços é recusada');
select pg_temp.erro($$select hotel.epoca_guardar('{"nome":"Velha","de":"2026-12-01","ate":"2027-01-05","precos":[{"tipo_id":"00000000-0000-0000-0000-0000000000a1","preco":1}]}')$$, 'já passou', 'não se cria uma época que já passou');
select pg_temp.erro($$select hotel.epoca_guardar('{"nome":"X","de":"2027-03-05","ate":"2027-03-01","precos":[{"tipo_id":"00000000-0000-0000-0000-0000000000a1","preco":1}]}')$$, 'última noite', 'datas trocadas são recusadas');
select pg_temp.erro($$select hotel.epoca_guardar('{"nome":"X","de":"2027-03-01","ate":"2027-03-05","precos":[{"tipo_id":"00000000-0000-0000-0000-0000000000a1","preco":-3}]}')$$, 'preço por noite', 'preço negativo é recusado');
set t.papel = 'recepcao';
select pg_temp.ok(jsonb_array_length(hotel.epocas()) = 1, 'a recepção vê as épocas');

-- 3. Disponibilidade e reserva nova a cruzar a época (18 a 22: 2 noites a 13 680 = 12 000 + IVA e 2 na época a 15 000)
select pg_temp.ok((select jsonb_array_length(x -> 'precos') = 2 and (x -> 'precos' -> 1 ->> 'epoca') = 'Época alta'
                     and (x ->> 'total')::numeric between 2 * 13680 + 29999.9 and 2 * 13680 + 30000
                     from jsonb_array_elements(hotel.disponibilidade('2027-01-18', '2027-01-22')) x where x ->> 'tipo_id' = :'duplo'),
                  'disponibilidade: dois troços (preço de sempre e Época alta) e o total certo');
select hotel.reserva_guardar(jsonb_build_object('tipo_id', :'duplo', 'entrada', '2027-01-18', 'saida', '2027-01-22', 'hospede_id', :'hosp')) \gset
select pg_temp.ok(pg_temp.segs(2) = 2, 'reserva nova: guarda os dois troços');
select pg_temp.ok(pg_temp.total(2) = (select (x ->> 'total')::numeric from jsonb_array_elements(hotel.disponibilidade('2027-01-18', '2027-01-22')) x where x ->> 'tipo_id' = :'duplo'), 'reserva nova: o total é o que a disponibilidade mostrou');
select pg_temp.ok(pg_temp.linhas_total(2, 4) = pg_temp.total(2), 'a conta (linhas) soma o mesmo que o total da reserva');
select pg_temp.ok((select count(*) = 2 and bool_or(e ->> 'descricao' like '%· Época alta (20/01/2027 a 22/01/2027)')
                     from hotel.reservas r, jsonb_array_elements(hotel._linhas(r, 4)) e where r.numero = 2), 'a factura tem uma linha por troço, com o nome da época');

-- 4. O preço fica o da altura da reserva
set t.papel = 'gerente';
select hotel.epoca_guardar(jsonb_build_object('id', (select id from hotel.epocas), 'nome', 'Época alta', 'de', '2027-01-20', 'ate', '2027-01-31',
  'precos', jsonb_build_array(jsonb_build_object('tipo_id', :'duplo', 'preco', 18000)))) \gset
select total as antes from (select pg_temp.total(2) total) s \gset
select pg_temp.ok(pg_temp.total(2) = :antes and ((pg_temp.r(2)).precos -> 1 ->> 'preco')::numeric = 15000, 'subir a época para 18 000 não muda a reserva já feita');
set t.papel = 'recepcao';
select hotel.reserva_guardar(jsonb_build_object('reserva', (pg_temp.r(2)).id, 'tipo_id', :'duplo', 'entrada', '2027-01-18', 'saida', '2027-01-24', 'hospede_id', :'hosp')) \gset
select pg_temp.ok(pg_temp.segs(2) = 3 and ((pg_temp.r(2)).precos -> 1 ->> 'preco')::numeric = 15000 and ((pg_temp.r(2)).precos -> 2 ->> 'preco')::numeric = 18000
                  and ((pg_temp.r(2)).precos -> 2 ->> 'noites')::int = 2, 'mais duas noites: as que já tinha mantêm 15 000, as novas levam 18 000');
select pg_temp.ok((select (x ->> 'total')::numeric from jsonb_array_elements(hotel.disponibilidade('2027-01-18', '2027-01-24', (pg_temp.r(2)).id)) x where x ->> 'tipo_id' = :'duplo') = pg_temp.total(2),
                  'ao alterar, a disponibilidade mostra o total que a reserva terá');
select hotel.reserva_guardar(jsonb_build_object('reserva', (pg_temp.r(2)).id, 'tipo_id', :'duplo', 'entrada', '2027-01-18', 'saida', '2027-01-21', 'hospede_id', :'hosp')) \gset
select pg_temp.ok(pg_temp.segs(2) = 2 and ((pg_temp.r(2)).precos -> 1 ->> 'noites')::int = 1 and ((pg_temp.r(2)).precos -> 1 ->> 'preco')::numeric = 15000, 'menos noites: os troços cortam-se e o preço fica');

-- 5. Preço combinado
select hotel.reserva_guardar(jsonb_build_object('reserva', (pg_temp.r(2)).id, 'tipo_id', :'duplo', 'entrada', '2027-01-18', 'saida', '2027-01-21', 'hospede_id', :'hosp', 'preco_combinado', 9000)) \gset
select pg_temp.ok(pg_temp.segs(2) = 1 and (pg_temp.r(2)).preco_noite = 9000 and ((pg_temp.r(2)).precos -> 0 ->> 'combinado')::boolean, 'preço combinado: todas as noites a 9 000');
select pg_temp.ok(pg_temp.total(2) between 26999.9 and 27000, 'preço combinado: total 3 × 9 000');
select pg_temp.ok((hotel._reserva_json(pg_temp.r(2)) ->> 'preco_combinado_por') = 'Gil Gerente', 'fica registado quem combinou o preço');
select hotel.reserva_guardar(jsonb_build_object('reserva', (pg_temp.r(2)).id, 'tipo_id', :'duplo', 'entrada', '2027-01-18', 'saida', '2027-01-23', 'hospede_id', :'hosp')) \gset
select pg_temp.ok((pg_temp.r(2)).preco_combinado = 9000 and pg_temp.segs(2) = 1 and ((pg_temp.r(2)).precos -> 0 ->> 'noites')::int = 5, 'sem a chave, o preço combinado mantém-se (e vale para as noites novas)');
select pg_temp.erro(format($$select hotel.reserva_guardar('{"reserva":"%s","tipo_id":"%s","entrada":"2027-01-18","saida":"2027-01-23","preco_combinado":-5}')$$, (pg_temp.r(2)).id, :'duplo'), 'preço combinado', 'preço combinado negativo é recusado');
select pg_temp.erro(format($$select hotel.reserva_guardar('{"reserva":"%s","tipo_id":"%s","entrada":"2027-01-18","saida":"2027-01-23","preco_combinado":"abc"}')$$, (pg_temp.r(2)).id, :'duplo'), 'preço combinado', 'preço combinado com letras é recusado');
select hotel.reserva_guardar(jsonb_build_object('reserva', (pg_temp.r(2)).id, 'tipo_id', :'duplo', 'entrada', '2027-01-18', 'saida', '2027-01-23', 'hospede_id', :'hosp', 'preco_combinado', null)) \gset
select pg_temp.ok((pg_temp.r(2)).preco_combinado is null and (pg_temp.r(2)).preco_combinado_por is null and pg_temp.segs(2) = 2
                  and ((pg_temp.r(2)).precos -> 1 ->> 'preco')::numeric = 18000, 'tirar o preço combinado volta à tabela de hoje (época a 18 000)');
select hotel.reserva_guardar(jsonb_build_object('tipo_id', :'suite', 'entrada', '2027-02-01', 'saida', '2027-02-03', 'hospede_id', :'hosp', 'preco_combinado', '19500.50')) \gset
select pg_temp.ok((pg_temp.r(3)).preco_combinado = 19500.50 and (pg_temp.r(3)).preco_combinado_por = '00000000-0000-0000-0000-0000000000f2', 'reserva nova já com preço combinado');

-- 6. Mudar de tipo dá o preço de hoje desse tipo a todas as noites
select hotel.reserva_guardar(jsonb_build_object('reserva', (pg_temp.r(2)).id, 'tipo_id', :'suite', 'entrada', '2027-01-18', 'saida', '2027-01-23', 'hospede_id', :'hosp')) \gset
select pg_temp.ok(pg_temp.segs(2) = 1 and (pg_temp.r(2)).preco_noite = 22800, 'outro tipo: todas as noites ao preço da Suite (sem época própria)');

-- 7. Check-out antecipado e estadia prolongada
select pg_temp.ok(jsonb_array_length(hotel._linhas(pg_temp.r(1), 2)) = 1 and pg_temp.linhas_total(1, 2) = 22800, 'sair mais cedo: a conta só tem as noites passadas, ao preço da reserva');
select pg_temp.ok(jsonb_array_length(hotel._linhas(pg_temp.r(1), 4)) = 2 and pg_temp.linhas_total(1, 4) = 34200 + 13680, 'ficar mais uma noite: a noite a mais leva o preço de hoje (13 680)');
update hotel.reservas set saida = entrada + 2 where numero = 1;
select pg_temp.ok(pg_temp.segs(1) = 1 and ((pg_temp.r(1)).precos -> 0 ->> 'noites')::int = 2 and pg_temp.total(1) = 22800, 'o check-out (saida = hoje) corta o troço sem mudar o preço');

-- 8. Página pública, emails e cópia sem internet
select pg_temp.ok((select (x ->> 'varios_precos')::boolean and (x ->> 'total')::numeric = (select (y ->> 'total')::numeric from jsonb_array_elements(hotel.disponibilidade('2027-01-18', '2027-01-22')) y where y ->> 'tipo_id' = :'duplo')
                     from jsonb_array_elements(hotel.publico_disponibilidade('teste', '2027-01-18', '2027-01-22') -> 'tipos') x where x ->> 'id' = :'duplo'), 'online: o mesmo total, com aviso de vários preços');
select pg_temp.ok((select (x ->> 'preco_noite')::numeric = 13680 from jsonb_array_elements(hotel.publico_hotel('teste') -> 'tipos') x where x ->> 'id' = :'duplo'), 'online: «desde» é o mais barato (preço de sempre abaixo da época)');
set t.papel = 'gerente';
select hotel.epoca_guardar(jsonb_build_object('nome', 'Promoção de Março', 'de', '2027-03-01', 'ate', '2027-03-31', 'precos', jsonb_build_array(jsonb_build_object('tipo_id', :'suite', 'preco', 15000)))) \gset
select pg_temp.ok((select (x ->> 'preco_noite')::numeric = 15000 from jsonb_array_elements(hotel.publico_hotel('teste') -> 'tipos') x where x ->> 'id' = :'suite'), 'online: «desde» mostra a época mais barata que ainda vem');
select (hotel.publico_reservar(jsonb_build_object('codigo', 'teste', 'tipo_id', :'duplo', 'entrada', '2027-01-29', 'saida', '2027-02-02', 'nome', 'Rui', 'telefone', '923000000', 'email', 'rui@exemplo.ao')) ->> 'total')::numeric as pub \gset
select pg_temp.ok(:pub = pg_temp.total(4) and pg_temp.segs(4) = 2, 'pedido online: guarda os troços e devolve o total certo');
select pg_temp.ok((select count(*) from jsonb_array_elements(hotel.copia_reservas(null, 120) -> 'epocas')) = 2, 'a cópia sem internet leva as épocas');
select pg_temp.ok((select (m -> 'reserva' ->> 'total')::numeric = pg_temp.total(4) from jsonb_array_elements(hotel.mensagens_reclamar(5)) m limit 1), 'o email do pedido leva o total certo');

-- 9. Apagar uma época não mexe nas reservas
select pg_temp.total(4) as t4 \gset
select hotel.epoca_apagar((select id from hotel.epocas where nome = 'Época alta')) \gset
select pg_temp.ok(pg_temp.total(4) = :t4 and jsonb_array_length(hotel.epocas()) = 1, 'apagar a época: as reservas já feitas mantêm o preço');
set t.papel = 'recepcao';
select pg_temp.erro($$select hotel.epoca_apagar((select id from hotel.epocas limit 1))$$, 'Sem permissão', 'a recepção não apaga épocas');
