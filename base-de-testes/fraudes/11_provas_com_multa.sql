-- Provas com a multa por cancelamento (20270760090000, já na produção antes desta): corre depois de 10_provas.sql na
-- base «fm» (multa e depois esta migração, pela ordem da produção). A caução devolvida fica para conferir uma só vez.
do $t$
declare
  r uuid; n0 int; hoje date := hotel._hoje();
begin
  perform _quem('gerente', 'f2');
  perform hotel.cancelamento_regra_guardar(48, 50);
  -- Reserva para amanhã (fora do prazo de 48 h) com 10 000 Kz de caução.
  perform _quem('recepcao', 'f1');
  r := (hotel.reserva_guardar(jsonb_build_object('tipo_id', '00000000-0000-0000-0000-0000000000a2', 'entrada', hoje + 1,
          'saida', hoje + 2, 'nome', 'Hóspede Multa')) ->> 'id')::uuid;
  perform hotel._emitir(d, r, 'caucao', 'FA', '00000000-0000-0000-0000-0000000000fa',
           '[{"descricao":"Adiantamento","quantidade":1,"preco":10000,"taxa":14}]'::jsonb) from hotel.definicoes d;
  begin
    perform hotel.reserva_cancelar(r, 'Desistiu', 'multa');
    perform _ok('multa: com dinheiro a devolver, a recepção não cancela', false);
  exception when others then
    perform _ok('multa: com dinheiro a devolver, a recepção não cancela', sqlerrm like '%só o gerente devolve%', sqlerrm);
  end;
  begin
    perform hotel.reserva_cancelar(r, 'Desistiu', 'devolver');
    perform _ok('multa: a recepção não devolve tudo', false);
  exception when others then
    perform _ok('multa: a recepção não devolve tudo', sqlerrm ilike '%só o gerente%', sqlerrm);
  end;
  n0 := _n('caucao_devolvida');
  perform _quem('gerente', 'f2');
  perform hotel.reserva_cancelar(r, 'Desistiu', 'multa');
  perform _ok('multa: o gerente cancela, a parte devolvida fica para conferir uma só vez',
              _n('caucao_devolvida') = n0 + 1, (_n('caucao_devolvida') - n0)::text);
  perform _ok('multa: o valor a conferir é o devolvido (5 700 Kz)',
              (select valor from hotel.ocorrencias where tipo = 'caucao_devolvida' and reserva_id = r) = 5700,
              (select string_agg(valor::text, ',') from hotel.ocorrencias where tipo = 'caucao_devolvida' and reserva_id = r));

  -- Dispensar a multa («devolver» fora do prazo): só o gerente, e uma só ocorrência (a do envoltório).
  perform _quem('recepcao', 'f1');
  r := (hotel.reserva_guardar(jsonb_build_object('tipo_id', '00000000-0000-0000-0000-0000000000a2', 'entrada', hoje + 1,
          'saida', hoje + 2, 'nome', 'Hóspede Dispensa')) ->> 'id')::uuid;
  perform hotel._emitir(d, r, 'caucao', 'FA', '00000000-0000-0000-0000-0000000000fa',
           '[{"descricao":"Adiantamento","quantidade":1,"preco":10000,"taxa":14}]'::jsonb) from hotel.definicoes d;
  perform _quem('gerente', 'f2');
  n0 := _n('caucao_devolvida');
  perform hotel.reserva_cancelar(r, 'Doença', 'devolver');
  perform _ok('dispensar a multa: fica para conferir uma só vez, com a caução toda',
              _n('caucao_devolvida') = n0 + 1 and (select valor from hotel.ocorrencias where tipo = 'caucao_devolvida' and reserva_id = r) = 11400,
              (select string_agg(valor::text, ',') from hotel.ocorrencias where tipo = 'caucao_devolvida' and reserva_id = r));
end $t$;
select n, case when ok then 'ok' else 'FALHOU' end as r, nome, detalhe from _p where n > (select max(n) - 5 from _p) order by n;
select count(*) filter (where ok) || ' de ' || count(*) as provas from _p;
