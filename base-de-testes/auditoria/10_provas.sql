\set ON_ERROR_STOP 0
create or replace function pg_temp.ok(c boolean, nome text) returns void language plpgsql as $$
begin if c then raise notice 'OK   %', nome; else raise warning 'FALHA %', nome; end if; end $$;
create or replace function pg_temp.erro(sql text, contem text, nome text) returns void language plpgsql as $$
begin execute sql; raise warning 'FALHA % (não deu erro)', nome;
exception when others then
  if sqlerrm ilike '%' || contem || '%' then raise notice 'OK   % (%)', nome, sqlerrm; else raise warning 'FALHA % (erro: %)', nome, sqlerrm; end if; end $$;

insert into hotel.definicoes (id, nome) values ('00000000-0000-0000-0000-000000000001', 'Teste');
insert into public.billing_products (id, name, price, vat_rate) values ('00000000-0000-0000-0000-0000000000b1', 'Duplo', 10000, 14);
insert into hotel.tipos (id, hotel_id, product_id, nome, capacidade) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'Duplo', 2);
insert into hotel.quartos (id, hotel_id, tipo_id, nome) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', '101'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', '102');
insert into hotel.hospedes (id, hotel_id, nome) values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-000000000001', 'Ana');
-- hoje = 10/01/2027
set t.hoje = '2027-01-10'; set t.papel = 'recepcao'; set t.hotel = '00000000-0000-0000-0000-000000000001';
insert into hotel.reservas (id, hotel_id, numero, hospede_id, tipo_id, quarto_id, entrada, saida, estado) values
  ('00000000-0000-0000-0000-000000000e01', '00000000-0000-0000-0000-000000000001', 1, '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', '2027-01-09', '2027-01-12', 'confirmada'), -- devia ter chegado ontem
  ('00000000-0000-0000-0000-000000000e02', '00000000-0000-0000-0000-000000000001', 2, '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c2', '2027-01-10', '2027-01-11', 'confirmada'), -- chega hoje à noite
  ('00000000-0000-0000-0000-000000000e03', '00000000-0000-0000-0000-000000000001', 3, '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', null, '2027-01-15', '2027-01-17', 'confirmada');

-- 1. Fecho do dia
select pg_temp.ok((hotel.fecho() -> 'nao_compareceram') @> '[{"numero":1}]' and not (hotel.fecho() -> 'nao_compareceram') @> '[{"numero":2}]', 'fecho: a chegada de ontem conta como não compareceu, a de hoje não');
select pg_temp.ok((hotel.fecho() -> 'por_chegar') @> '[{"numero":2}]' and jsonb_array_length(hotel.fecho() -> 'por_chegar') = 1, 'fecho: a chegada de hoje aparece em «por chegar»');
select pg_temp.ok((hotel.fecho_fechar() ->> 'nao_compareceram_n')::int = 1, 'fechar o dia marca só uma reserva');
select pg_temp.ok((select estado from hotel.reservas where numero = 1) = 'nao_compareceu', 'a de ontem fica «não compareceu»');
select pg_temp.ok((select estado from hotel.reservas where numero = 2) = 'confirmada', 'a de hoje continua confirmada (pode chegar às 22h)');
select pg_temp.ok((select estado from hotel.reservas where numero = 3) = 'confirmada', 'a futura não muda');
select pg_temp.erro($$select hotel.fecho_fechar()$$, 'já está fechado', 'não se fecha o mesmo dia duas vezes');
-- No dia seguinte, sem check-in, a de hoje passa a não compareceu.
set t.hoje = '2027-01-11';
select pg_temp.ok((hotel.fecho_fechar() ->> 'nao_compareceram_n')::int = 1, 'no fecho do dia seguinte marca uma reserva');
select pg_temp.ok((select estado from hotel.reservas where numero = 2) = 'nao_compareceu', 'no fecho do dia seguinte, quem não chegou passa a não compareceu');

-- 2. Repor
set t.hoje = '2027-01-10';
select pg_temp.ok((hotel.reserva_repor('00000000-0000-0000-0000-000000000e01') ->> 'estado') = 'confirmada', 'repor: a reserva volta a confirmada');
select pg_temp.ok((select quarto_id from hotel.reservas where numero = 1) = '00000000-0000-0000-0000-0000000000c1', 'repor: fica no mesmo quarto, que continua livre');
select pg_temp.erro($$select hotel.reserva_repor('00000000-0000-0000-0000-000000000e01')$$, 'Só se repõe', 'não se repõe uma reserva já confirmada');
-- Quarto dado a outro: volta sem quarto, se houver lugar no tipo.
update hotel.reservas set estado = 'cancelada', motivo = 'engano' where numero = 1;
update hotel.reservas set estado = 'confirmada', saida = '2027-01-11' where numero = 2; -- 102 ocupado de 10 a 11
insert into hotel.reservas (id, hotel_id, numero, hospede_id, tipo_id, quarto_id, entrada, saida, estado) values
  ('00000000-0000-0000-0000-000000000e04', '00000000-0000-0000-0000-000000000001', 4, '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', '2027-01-11', '2027-01-12', 'confirmada');
select pg_temp.ok((hotel.reserva_repor('00000000-0000-0000-0000-000000000e01') ->> 'quarto_id') is null, 'repor: o quarto foi dado a outro, volta sem quarto');
select pg_temp.ok((select motivo from hotel.reservas where numero = 1) is null, 'repor: o motivo do cancelamento sai');
-- Sem lugar no tipo: recusa.
update hotel.reservas set estado = 'nao_compareceu' where numero = 1;
insert into hotel.reservas (id, hotel_id, numero, hospede_id, tipo_id, quarto_id, entrada, saida, estado) values
  ('00000000-0000-0000-0000-000000000e05', '00000000-0000-0000-0000-000000000001', 5, '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', '2027-01-10', '2027-01-11', 'confirmada');
select pg_temp.erro($$select hotel.reserva_repor('00000000-0000-0000-0000-000000000e01')$$, 'Não há quartos', 'repor: sem lugar no tipo, recusa');
select pg_temp.ok((select estado from hotel.reservas where numero = 1) = 'nao_compareceu', 'repor recusado não muda nada');
-- Datas passadas.
set t.hoje = '2027-01-12';
select pg_temp.erro($$select hotel.reserva_repor('00000000-0000-0000-0000-000000000e01')$$, 'já passaram', 'repor: datas que já passaram');
set t.papel = 'limpeza';
select pg_temp.erro($$select hotel.reserva_repor('00000000-0000-0000-0000-000000000e01')$$, 'Sem permissão', 'repor: a limpeza não repõe');
set t.papel = 'recepcao'; set t.hoje = '2027-01-10';

-- 3. Disponibilidade sem contar a reserva que se altera
delete from hotel.reservas where numero in (4, 5);
update hotel.reservas set estado = 'confirmada', quarto_id = '00000000-0000-0000-0000-0000000000c1', entrada = '2027-01-20', saida = '2027-01-22' where numero = 1;
update hotel.reservas set entrada = '2027-01-20', saida = '2027-01-22' where numero = 2; -- os dois quartos ocupados de 20 a 22
select pg_temp.ok((hotel.disponibilidade('2027-01-20', '2027-01-22') -> 0 ->> 'livres')::int = 0, 'disponibilidade com duas datas: cheio');
select pg_temp.ok((hotel.disponibilidade('2027-01-20', '2027-01-22', '00000000-0000-0000-0000-000000000e01') -> 0 ->> 'livres')::int = 1, 'disponibilidade a alterar a reserva 1: o lugar dela conta como livre');
select pg_temp.ok((hotel.disponibilidade('2027-01-20', '2027-01-22', '00000000-0000-0000-0000-000000000e01') -> 0 -> 'quartos_livres') @> '[{"nome":"101"}]', 'disponibilidade a alterar: o quarto dela aparece livre');
select pg_temp.ok(not ((hotel.disponibilidade('2027-01-20', '2027-01-22', '00000000-0000-0000-0000-000000000e01') -> 0 -> 'quartos_livres') @> '[{"nome":"102"}]'), 'disponibilidade a alterar: o quarto da outra reserva continua ocupado');
select pg_temp.ok((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'hotel' and p.proname = 'disponibilidade') = 1, 'só fica uma disponibilidade (a de duas datas foi substituída)');
select pg_temp.ok(has_function_privilege('authenticated', 'hotel.disponibilidade(date,date,uuid)', 'execute') and not has_function_privilege('anon', 'hotel.disponibilidade(date,date,uuid)', 'execute'), 'disponibilidade: authenticated sim, anon não');
select pg_temp.ok(has_function_privilege('authenticated', 'hotel.reserva_repor(uuid)', 'execute') and not has_function_privilege('anon', 'hotel.reserva_repor(uuid)', 'execute'), 'reserva_repor: authenticated sim, anon não');
