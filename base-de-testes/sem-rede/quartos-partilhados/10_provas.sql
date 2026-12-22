create table if not exists res (n serial, ok boolean, nome text);
create or replace function ok(c boolean, nome text) returns void language sql as $$ insert into res(ok, nome) values (coalesce(c,false), nome) $$;
do $$
declare h uuid; ps uuid; pd uuid; pc uuid; sol uuid; dup uuid; cas uuid; q1 uuid; q2 uuid; q3 uuid; qc uuid; hp uuid; j jsonb; c jsonb;
begin
  insert into hotel.definicoes(codigo) values ('pedras') returning id into h;
  insert into public.companies values ((select company_id from hotel.definicoes where id = h));
  perform set_config('t.hotel', h::text, false); perform set_config('t.papel', 'gerente', false); perform set_config('t.hoje', '2027-01-10', false);
  insert into public.billing_products(name, price) values ('Solteiro', 35000) returning id into ps;
  insert into public.billing_products(name, price) values ('Solteiro duplo', 45000) returning id into pd;
  insert into public.billing_products(name, price) values ('Casal', 45000) returning id into pc;
  update public.billing_products set company_id = (select company_id from hotel.definicoes where id = h);
  j := hotel.tipo_guardar(null, ps, 'Quarto solteiro', null, 1); sol := (select id from hotel.tipos where nome = 'Quarto solteiro');
  j := hotel.tipo_guardar(null, pc, 'Quarto casal', null, 2); cas := (select id from hotel.tipos where nome = 'Quarto casal');
  j := hotel.tipo_guardar(null, pd, 'Quarto solteiro duplo', null, 2); dup := (select id from hotel.tipos where nome = 'Quarto solteiro duplo');
  j := hotel.quartos_criar_serie(sol, 101, 103);
  j := hotel.quartos_criar_serie(cas, 201, 201);
  j := hotel.tipo_guardar(dup, pd, 'Quarto solteiro duplo', null, 2, true, true, null, sol, null);
  select id into q1 from hotel.quartos where nome='101'; select id into q2 from hotel.quartos where nome='102'; select id into q3 from hotel.quartos where nome='103'; select id into qc from hotel.quartos where nome='201';
  insert into hotel.hospedes(nome) values ('Online') returning id into hp;

  -- cópia para o aparelho
  c := hotel.copia_reservas(null, 120);
  perform ok(exists (select 1 from jsonb_array_elements(c->'tipos') x where (x->>'tipo_id')::uuid = dup and (x->>'usa_quartos_de')::uuid = sol), 'cópia: duplo aparece, com usa_quartos_de');
  perform ok(jsonb_array_length(c->'tipos') = 3, 'cópia: 3 tipos');

  -- o 101 é dado a um duplo noutro aparelho; a reserva sem internet pedia o 101 para um duplo
  insert into hotel.reservas(hotel_id, hospede_id, tipo_id, quarto_id, entrada, saida, adultos, estado, numero) values (h, hp, dup, q1, '2027-01-10','2027-01-12', 2, 'confirmada', 900);
  c := hotel.copia_reservas(null, 120);
  perform ok((select (x->>'tipo_id')::uuid = sol and (x->>'tipo_reservado')::uuid = dup from jsonb_array_elements(c->'reservas') x where (x->>'numero') is null limit 1), 'cópia: reserva do duplo conta no grupo do solteiro, com tipo_reservado');
  j := hotel.reserva_sem_rede('00000000-0000-0000-0000-000000000001', jsonb_build_object('nome','Ana','tipo_id',dup,'quarto_id',q1,'entrada','2027-01-10','saida','2027-01-12','adultos',2), '2027-01-10 09:00+01');
  perform ok(j->>'estado' = 'quarto_mudado' and (j->'reserva'->>'quarto_id')::uuid = q2, 'duplo: quarto ocupado muda para o 102, do solteiro: ' || coalesce(j->>'mensagem', j::text));
  j := hotel.reserva_sem_rede('00000000-0000-0000-0000-000000000001', jsonb_build_object('nome','Ana','tipo_id',dup,'quarto_id',q1,'entrada','2027-01-10','saida','2027-01-12','adultos',2), '2027-01-10 09:00+01');
  perform ok((j->>'repetido')::boolean and (select count(*) from hotel.reservas where hospede_id in (select id from hotel.hospedes where nome='Ana')) = 1, 'repetido: não cria segunda reserva');

  -- um solteiro sem quarto ocupa o último quarto do grupo; um duplo sem internet pede o 101 (ocupado): sem lugar
  insert into hotel.reservas(hotel_id, hospede_id, tipo_id, entrada, saida, estado, numero) values (h, hp, sol, '2027-01-11','2027-01-12', 'confirmada', 901);
  j := hotel.reserva_sem_rede('00000000-0000-0000-0000-000000000002', jsonb_build_object('nome','Beto','tipo_id',dup,'quarto_id',q1,'entrada','2027-01-11','saida','2027-01-12','adultos',2), '2027-01-10 09:05+01');
  perform ok(j->>'estado' = 'sem_lugar', 'grupo cheio (solteiro sem quarto conta): sem lugar, nada vendido duas vezes: ' || coalesce(j->>'mensagem', j::text));
  perform ok(not exists (select 1 from hotel.reservas a join hotel.reservas b on a.quarto_id = b.quarto_id and a.id < b.id and a.entrada < b.saida and b.entrada < a.saida), 'nenhum quarto em duas reservas');

  -- casal não usa os quartos do solteiro
  j := hotel.reserva_sem_rede('00000000-0000-0000-0000-000000000003', jsonb_build_object('nome','Carla','tipo_id',cas,'quarto_id',qc,'entrada','2027-01-20','saida','2027-01-21','adultos',2), '2027-01-10 09:06+01');
  perform ok(j->>'estado' = 'feito', 'casal: feito no 201');
  j := hotel.reserva_sem_rede('00000000-0000-0000-0000-000000000004', jsonb_build_object('nome','Dino','tipo_id',cas,'quarto_id',qc,'entrada','2027-01-20','saida','2027-01-21','adultos',2), '2027-01-10 09:07+01');
  perform ok(j->>'estado' = 'sem_lugar', 'casal ocupado não vai para quartos do solteiro: ' || coalesce(j->>'estado',''));

  -- limite por noite no duplo: 1. Já há 2 duplos de 10 a 12 (900 e Ana); um duplo a 15 entra, o segundo não
  update hotel.tipos set limite_noite = 1 where id = dup;
  j := hotel.reserva_sem_rede('00000000-0000-0000-0000-000000000005', jsonb_build_object('nome','Eva','tipo_id',dup,'quarto_id',q1,'entrada','2027-01-15','saida','2027-01-16','adultos',2), '2027-01-10 09:08+01');
  perform ok(j->>'estado' = 'feito', 'limite: primeiro duplo da noite feito');
  j := hotel.reserva_sem_rede('00000000-0000-0000-0000-000000000006', jsonb_build_object('nome','Fábio','tipo_id',dup,'quarto_id',q2,'entrada','2027-01-15','saida','2027-01-16','adultos',2), '2027-01-10 09:09+01');
  perform ok(j->>'estado' = 'sem_lugar', 'limite: segundo duplo da noite recusado (há quartos, mas o limite é 1): ' || coalesce(j->>'mensagem',''));
  j := hotel.reserva_sem_rede('00000000-0000-0000-0000-000000000007', jsonb_build_object('nome','Gil','tipo_id',sol,'quarto_id',q2,'entrada','2027-01-15','saida','2027-01-16','adultos',1), '2027-01-10 09:10+01');
  perform ok(j->>'estado' = 'feito', 'limite do duplo não prende o solteiro');
  c := hotel.copia_reservas(null, 120);
  perform ok((select (x->>'limite_noite')::int from jsonb_array_elements(c->'tipos') x where (x->>'tipo_id')::uuid = dup) = 1, 'cópia: limite_noite do duplo');
end $$;
select n, case when ok then 'ok ' else 'FALHA' end, nome from res order by n;
