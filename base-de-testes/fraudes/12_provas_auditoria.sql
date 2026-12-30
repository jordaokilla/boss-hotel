-- Provas das falhas encontradas na revisão independente (30/12/2026). Corre na mesma sessão, depois de 10_provas.sql.
do $t$
declare
  v jsonb; r uuid; n0 int; a0 int; hoje date := hotel._hoje();
begin
  perform _quem('gerente', 'f2');
  perform hotel.desconto_max_guardar(10);
  -- 1. Mudar o tipo de quarto mantendo o preço combinado (Duplo 13 680 → Suite 22 800 por noite).
  perform _quem('recepcao', 'f1');
  r := (hotel.reserva_guardar(jsonb_build_object('tipo_id', '00000000-0000-0000-0000-0000000000a1', 'entrada', hoje + 50,
         'saida', hoje + 52, 'nome', 'Hóspede Troca', 'preco_combinado', 12400)) ->> 'id')::uuid;
  perform _ok('auditoria: recepção 9,4 % abaixo no Duplo passa', r is not null);
  begin
    perform hotel.reserva_guardar(jsonb_build_object('reserva', r, 'tipo_id', '00000000-0000-0000-0000-0000000000a2',
         'entrada', hoje + 50, 'saida', hoje + 52, 'nome', 'Hóspede Troca'));
    perform _ok('auditoria: passar a Suite ao mesmo preço (46 % abaixo) é recusado à recepção', false);
  exception when others then
    perform _ok('auditoria: passar a Suite ao mesmo preço (46 % abaixo) é recusado à recepção', sqlerrm like '%só o gerente%', sqlerrm);
  end;
  perform _ok('auditoria: a reserva continua no Duplo', (select tipo_id from hotel.reservas where id = r) = '00000000-0000-0000-0000-0000000000a1');
  n0 := _n('preco_abaixo');
  perform _quem('gerente', 'f2');
  perform hotel.reserva_guardar(jsonb_build_object('reserva', r, 'tipo_id', '00000000-0000-0000-0000-0000000000a2',
         'entrada', hoje + 50, 'saida', hoje + 52, 'nome', 'Hóspede Troca'));
  perform _ok('auditoria: o gerente passa a Suite e fica para conferir com o desconto novo', _n('preco_abaixo') = n0 + 1
              and (select texto like '%45,6 %%' from hotel.ocorrencias where reserva_id = r and tipo = 'preco_abaixo' order by feito_em desc, valor desc limit 1),
              (select string_agg(texto, ' | ') from hotel.ocorrencias where reserva_id = r));
  perform hotel.reserva_guardar(jsonb_build_object('reserva', r, 'tipo_id', '00000000-0000-0000-0000-0000000000a2',
         'entrada', hoje + 50, 'saida', hoje + 51, 'nome', 'Hóspede Troca'));
  perform _ok('auditoria: encurtar ao mesmo preço não repete a ocorrência', _n('preco_abaixo') = n0 + 1);

  -- 2. Arredondamento: 10,04 % não passa num limite de 10 %.
  perform _quem('recepcao', 'f1');
  begin
    perform hotel.reserva_guardar(jsonb_build_object('tipo_id', '00000000-0000-0000-0000-0000000000a1', 'entrada', hoje + 60,
         'saida', hoje + 61, 'nome', 'Hóspede Arredonda', 'preco_combinado', 12306.53));
    perform _ok('auditoria: 10,04 % abaixo recusado com limite de 10 %', false);
  exception when others then
    perform _ok('auditoria: 10,04 % abaixo recusado com limite de 10 %', sqlerrm like '%só o gerente%', sqlerrm);
  end;

  -- 3. O dono não recebe aviso das suas; mudar o limite fica no rasto e avisa o dono.
  perform _quem('gerente', 'f5');
  a0 := _avisos();
  perform hotel.reserva_guardar(jsonb_build_object('tipo_id', '00000000-0000-0000-0000-0000000000a1', 'entrada', hoje + 70,
         'saida', hoje + 71, 'nome', 'Hóspede Dono', 'preco_combinado', 9000));
  perform _ok('auditoria: o dono baixa o preço: fica na lista, sem aviso', _avisos() = a0);
  n0 := _n('limite_desconto');
  perform _quem('gerente', 'f2');
  a0 := _avisos();
  perform hotel.desconto_max_guardar(100);
  perform _ok('auditoria: gerente da equipa muda o limite: fica para conferir e avisa', _n('limite_desconto') = n0 + 1 and _avisos() = a0 + 1,
              (select texto from hotel.ocorrencias where tipo = 'limite_desconto' order by feito_em desc limit 1));
  perform hotel.desconto_max_guardar(100);
  perform _ok('auditoria: guardar o mesmo limite não repete', _n('limite_desconto') = n0 + 1);
  perform hotel.desconto_max_guardar(10);
  perform _quem('recepcao', 'f1');
  perform _ok('auditoria: a mensagem do aviso de limite tem título próprio',
              (select hotel._aviso_mensagem(x) ->> 'titulo' from hotel.avisos x join hotel.ocorrencias o on o.id = x.ocorrencia_id
                where o.tipo = 'limite_desconto' order by x.criado_em desc limit 1) = 'Desconto da recepção alterado');
end $t$;

select n, case when ok then 'ok' else 'FALHOU' end, nome, detalhe from _p where nome like 'auditoria:%' order by n;
select count(*) filter (where ok) || ' de ' || count(*) as provas from _p;
