-- Provas da migração 20270702090000_hotel_cortar_fraudes.sql (base local «fr», ./repor.sh). Cada «ok»/«FALHOU» é uma prova.
-- Pessoas: f1 recepção, f2 gerente da equipa, f3 outro gerente, f4 limpeza, f5 dono (is_owner_or_manager).
select set_config('t.hoje', (now() at time zone 'Africa/Luanda')::date::text, false), set_config('t.papel', 'recepcao', false),
       set_config('t.hotel', '00000000-0000-0000-0000-000000000001', false), set_config('t.uid', '00000000-0000-0000-0000-0000000000f1', false),
       set_config('t.dono', '00000000-0000-0000-0000-0000000000f5', false) \gset
create table _p (n serial, nome text, ok boolean, detalhe text);
create function _ok(p_nome text, p_ok boolean, p_det text default null) returns void language sql as $$
  insert into _p (nome, ok, detalhe) values (p_nome, coalesce(p_ok, false), p_det) $$;
create function _quem(p_papel text, p_uid text) returns void language sql as $$
  select set_config('t.papel', p_papel, false), set_config('t.uid', '00000000-0000-0000-0000-0000000000' || p_uid, false) $$;
create function _n(p_tipo text) returns int language sql as $$ select count(*)::int from hotel.ocorrencias where tipo = p_tipo $$;
create function _avisos() returns int language sql as $$ select count(*)::int from hotel.avisos where tipo = 'ocorrencia' $$;

insert into public.profiles (id, full_name, company_id)
select ('00000000-0000-0000-0000-0000000000' || x)::uuid, n, (select company_id from hotel.definicoes limit 1)
  from (values ('f1', 'Rita Recepção'), ('f2', 'Gil Gerente'), ('f3', 'Olga Gerente'), ('f4', 'Lúcia Limpeza'), ('f5', 'Dono')) v(x, n)
on conflict (id) do update set full_name = excluded.full_name, company_id = excluded.company_id;
insert into hotel.equipa (company_id, user_id, papel)
select (select company_id from hotel.definicoes limit 1), ('00000000-0000-0000-0000-0000000000' || x)::uuid, p
  from (values ('f1', 'recepcao'), ('f2', 'gerente'), ('f3', 'gerente'), ('f4', 'limpeza')) v(x, p);
update hotel.quartos set limpeza = 'limpo';

do $t$
declare
  v jsonb; r1 uuid; r2 uuid; o uuid; l uuid; a hotel.avisos; n0 int; m text;
  hoje date := hotel._hoje();
begin
  -- 1. Preço combinado (Duplo: tabela 13 680 Kz por noite com IVA)
  perform _quem('recepcao', 'f1');
  v := hotel.reserva_guardar(jsonb_build_object('tipo_id', '00000000-0000-0000-0000-0000000000a1', 'entrada', hoje + 10,
         'saida', hoje + 12, 'nome', 'Hóspede A', 'preco_combinado', 13000));
  r1 := (v ->> 'id')::uuid;
  perform _ok('recepção: 5 % abaixo passa', r1 is not null);
  perform _ok('recepção: 5 % abaixo fica para conferir', _n('preco_abaixo') = 1);
  select * into a from hotel.avisos where tipo = 'ocorrencia' order by criado_em desc limit 1;
  perform _ok('recepção: 5 % abaixo avisa os gerentes', a.id is not null);
  perform _ok('valor = diferença nas 2 noites', (select valor from hotel.ocorrencias where tipo = 'preco_abaixo') = 1360,
              (select valor::text from hotel.ocorrencias where tipo = 'preco_abaixo'));
  begin
    perform hotel.reserva_guardar(jsonb_build_object('tipo_id', '00000000-0000-0000-0000-0000000000a1', 'entrada', hoje + 10,
         'saida', hoje + 12, 'nome', 'Hóspede B', 'preco_combinado', 10000));
    perform _ok('recepção: 27 % abaixo recusado', false);
  exception when others then
    perform _ok('recepção: 27 % abaixo recusado', sqlerrm like '%só o gerente%' and sqlstate = '42501', sqlerrm);
  end;
  perform _ok('recusado não deixa reserva nem ocorrência',
              not exists (select 1 from hotel.hospedes where nome = 'Hóspede B') and _n('preco_abaixo') = 1);
  v := hotel.reserva_guardar(jsonb_build_object('reserva', r1, 'tipo_id', '00000000-0000-0000-0000-0000000000a1',
         'entrada', hoje + 10, 'saida', hoje + 13, 'nome', 'Hóspede A'));
  perform _ok('mais uma noite ao mesmo preço combinado: confere de novo, nova ocorrência com 3 noites',
              _n('preco_abaixo') = 2 and (select max(valor) from hotel.ocorrencias where tipo = 'preco_abaixo') = 2040);
  delete from hotel.ocorrencias where tipo = 'preco_abaixo' and valor = 2040;
  v := hotel.reserva_guardar(jsonb_build_object('reserva', r1, 'tipo_id', '00000000-0000-0000-0000-0000000000a1',
         'entrada', hoje + 10, 'saida', hoje + 12, 'nome', 'Hóspede A', 'nota', 'Chega tarde'));
  perform _ok('alterar sem mexer no preço, quarto, datas ou pessoas: sem ocorrência nova', _n('preco_abaixo') = 1);
  v := hotel.reserva_guardar(jsonb_build_object('tipo_id', '00000000-0000-0000-0000-0000000000a1', 'entrada', hoje + 20,
         'saida', hoje + 21, 'nome', 'Hóspede C', 'preco_combinado', 15000));
  perform _ok('acima da tabela: sem ocorrência', _n('preco_abaixo') = 1);
  begin
    perform hotel.desconto_max_guardar(30);
    perform _ok('recepção não muda o limite', false);
  exception when others then perform _ok('recepção não muda o limite', sqlerrm like 'Sem permissão%', sqlerrm); end;

  perform _quem('gerente', 'f2');
  n0 := _avisos();
  v := hotel.reserva_guardar(jsonb_build_object('tipo_id', '00000000-0000-0000-0000-0000000000a1', 'entrada', hoje + 30,
         'saida', hoje + 31, 'nome', 'Hóspede D', 'preco_combinado', 10000));
  perform _ok('gerente: 27 % abaixo passa e fica para conferir', _n('preco_abaixo') = 2);
  perform _ok('gerente da equipa: o aviso segue para o dono', _avisos() = n0 + 1);
  v := hotel.desconto_max_guardar(30);
  perform _ok('gerente muda o limite para 30 %', (v ->> 'desconto_max_recepcao')::numeric = 30);
  perform _quem('recepcao', 'f1');
  v := hotel.reserva_guardar(jsonb_build_object('tipo_id', '00000000-0000-0000-0000-0000000000a1', 'entrada', hoje + 40,
         'saida', hoje + 41, 'nome', 'Hóspede E', 'preco_combinado', 10000));
  perform _ok('recepção: 27 % passa com limite 30 %', _n('preco_abaixo') = 3);

  -- 2. Caução ao cancelar
  r2 := (hotel.reserva_guardar(jsonb_build_object('tipo_id', '00000000-0000-0000-0000-0000000000a2', 'entrada', hoje + 5,
           'saida', hoje + 7, 'nome', 'Hóspede F')) ->> 'id')::uuid;
  perform hotel._emitir(d, r2, 'caucao', 'FA', '00000000-0000-0000-0000-0000000000fa',
           '[{"descricao":"Adiantamento","quantidade":1,"preco":10000,"taxa":14}]'::jsonb) from hotel.definicoes d;
  begin
    perform hotel.reserva_cancelar(r2, 'Desistiu', 'devolver');
    perform _ok('recepção não devolve a caução', false);
  exception when others then
    perform _ok('recepção não devolve a caução', sqlerrm like 'Só o gerente devolve%', sqlerrm);
  end;
  perform _ok('recusado: a reserva continua confirmada', (select estado from hotel.reservas where id = r2) = 'confirmada');
  perform _quem('gerente', 'f2');
  v := hotel.reserva_cancelar(r2, 'Desistiu', 'devolver');
  perform _ok('gerente devolve: cancelada', v ->> 'estado' = 'cancelada');
  perform _ok('gerente devolve: fica para conferir com o valor', (select valor from hotel.ocorrencias where tipo = 'caucao_devolvida') = 11400,
              (select texto from hotel.ocorrencias where tipo = 'caucao_devolvida'));
  perform _quem('recepcao', 'f1');
  r2 := (hotel.reserva_guardar(jsonb_build_object('tipo_id', '00000000-0000-0000-0000-0000000000a2', 'entrada', hoje + 5,
           'saida', hoje + 7, 'nome', 'Hóspede G')) ->> 'id')::uuid;
  perform hotel._emitir(d, r2, 'caucao', 'FA', '00000000-0000-0000-0000-0000000000fa',
           '[{"descricao":"Adiantamento","quantidade":1,"preco":10000,"taxa":14}]'::jsonb) from hotel.definicoes d;
  v := hotel.reserva_cancelar(r2, null, 'manter');
  perform _ok('recepção mantém a caução: cancelada, sem ocorrência', v ->> 'estado' = 'cancelada' and _n('caucao_devolvida') = 1);
  v := hotel.reserva_cancelar((hotel.reserva_guardar(jsonb_build_object('tipo_id', '00000000-0000-0000-0000-0000000000a2',
         'entrada', hoje + 50, 'saida', hoje + 51, 'nome', 'Hóspede H')) ->> 'id')::uuid, null, 'devolver');
  perform _ok('sem caução, «devolver» da recepção passa', v ->> 'estado' = 'cancelada' and _n('caucao_devolvida') = 1);

  -- 3. Saída encurtada e check-out
  v := hotel.estadia_saida('00000000-0000-0000-0000-000000000e03', hoje + 1);
  perform _ok('saída encurtada fica para conferir', _n('saida_antecipada') = 1);
  v := hotel.estadia_saida('00000000-0000-0000-0000-000000000e03', hoje + 2);
  perform _ok('saída alargada: sem ocorrência', _n('saida_antecipada') = 1);
  n0 := _avisos();
  v := hotel.checkout('00000000-0000-0000-0000-000000000e02', jsonb_build_object('a_credito', true, 'cliente_id', '00000000-0000-0000-0000-0000000000fa'));
  perform _ok('check-out a crédito fica para conferir', _n('a_credito') = 1
              and (select valor from hotel.ocorrencias where tipo = 'a_credito') = ((v -> 'resultado' ->> 'por_pagar')::numeric),
              (select texto from hotel.ocorrencias where tipo = 'a_credito'));
  perform _ok('check-out com 2 de 3 noites fica para conferir', _n('saida_antecipada') = 2);
  perform _ok('a crédito e antecipado: sem aviso no telemóvel', _avisos() = n0);
  v := hotel.checkout('00000000-0000-0000-0000-000000000e04', '{}'::jsonb);
  perform _ok('check-out normal: nada para conferir', _n('saida_antecipada') = 2 and _n('a_credito') = 1);

  -- 4. Anular na conta do quarto
  insert into hotel.conta_linhas (company_id, hotel_id, reserva_id, product_id, descricao, quantidade, preco_unitario, taxa_iva)
  select company_id, hotel_id, id, '00000000-0000-0000-0000-0000000000b9', 'Água 1,5 l', 3, 500, 14
    from hotel.reservas where id = '00000000-0000-0000-0000-000000000e03' returning id into l;
  perform _quem('gerente', 'f2');
  n0 := _avisos();
  v := hotel.conta_anular(l, 'Lançado no quarto errado');
  perform _ok('gerente da equipa anula: fica para conferir', _n('conta_anulada') = 1
              and (select valor from hotel.ocorrencias where tipo = 'conta_anulada') = 1710,
              (select texto from hotel.ocorrencias where tipo = 'conta_anulada'));
  perform _ok('gerente da equipa anula: o dono é avisado', _avisos() = n0 + 1);
  insert into hotel.conta_linhas (company_id, hotel_id, reserva_id, product_id, descricao, quantidade, preco_unitario, taxa_iva)
  select company_id, hotel_id, id, '00000000-0000-0000-0000-0000000000b9', 'Água 1,5 l', 1, 500, 14
    from hotel.reservas where id = '00000000-0000-0000-0000-000000000e03' returning id into l;
  perform _quem('gerente', 'f5');
  n0 := _avisos();
  v := hotel.conta_anular(l, 'Oferta da casa');
  perform _ok('o dono anula: fica na lista, sem aviso', _n('conta_anulada') = 2 and _avisos() = n0);
  perform _quem('recepcao', 'f1');
  begin
    perform hotel.conta_anular(l, 'teste');
    perform _ok('recepção continua sem anular', false);
  exception when others then perform _ok('recepção continua sem anular', sqlerrm like 'Sem permissão%', sqlerrm); end;

  -- 5. Quarto usado sem hóspede
  perform _quem('limpeza', 'f4');
  v := hotel.limpeza_uso('00000000-0000-0000-0000-0000000000c1', 'Cama desfeita e toalhas usadas');
  perform _ok('limpeza diz que o 101 foi usado', _n('quarto_usado') = 1 and (select limpeza from hotel.quartos where nome = '101') = 'sujo',
              (select texto from hotel.ocorrencias where tipo = 'quarto_usado'));
  begin
    perform hotel.limpeza_uso('00000000-0000-0000-0000-0000000000c1', null);
    perform _ok('repetido em 2 horas: recusado', false);
  exception when others then perform _ok('repetido em 2 horas: recusado', sqlerrm like 'Já foi dito%', sqlerrm); end;
  begin
    perform hotel.limpeza_uso('00000000-0000-0000-0000-0000000000c2', null);
    perform _ok('quarto com hóspede em casa: recusado', false);
  exception when others then perform _ok('quarto com hóspede em casa: recusado', sqlerrm like '%tem hóspede em casa%', sqlerrm); end;
  begin
    perform hotel.ocorrencias();
    perform _ok('limpeza não vê a lista', false);
  exception when others then perform _ok('limpeza não vê a lista', sqlerrm like 'Sem permissão%', sqlerrm); end;

  -- 6. A lista e conferir
  perform _quem('recepcao', 'f1');
  begin
    perform hotel.ocorrencias();
    perform _ok('recepção não vê a lista', false);
  exception when others then perform _ok('recepção não vê a lista', sqlerrm like 'Sem permissão%', sqlerrm); end;
  perform _quem('gerente', 'f2');
  v := hotel.ocorrencias();
  perform _ok('gerente vê tudo por conferir', (v ->> 'por_conferir')::int = (select count(*) from hotel.ocorrencias)
              and jsonb_array_length(v -> 'lista') = (v ->> 'por_conferir')::int, v ->> 'por_conferir');
  perform _ok('a lista diz quem fez', exists (select 1 from jsonb_array_elements(v -> 'lista') e where e ->> 'feito_por' = 'Rita Recepção'));
  select id into o from hotel.ocorrencias where tipo = 'conta_anulada' and feito_por = '00000000-0000-0000-0000-0000000000f2';
  begin
    perform hotel.ocorrencia_conferir(o, null);
    perform _ok('gerente não confere o que fez', false);
  exception when others then perform _ok('gerente não confere o que fez', sqlerrm like 'Não confere%', sqlerrm); end;
  perform _quem('gerente', 'f3');
  v := hotel.ocorrencia_conferir(o, 'Confirmado com o hóspede');
  perform _ok('outro gerente confere', v ->> 'conferido_por' = 'Olga Gerente' and v ->> 'nota' = 'Confirmado com o hóspede');
  begin
    perform hotel.ocorrencia_conferir(o, null);
    perform _ok('conferir duas vezes: recusado', false);
  exception when others then perform _ok('conferir duas vezes: recusado', sqlerrm like '%já foi conferida%', sqlerrm); end;
  perform _quem('gerente', 'f5');
  select id into o from hotel.ocorrencias where tipo = 'conta_anulada' and feito_por = '00000000-0000-0000-0000-0000000000f5';
  v := hotel.ocorrencia_conferir(o, null);
  perform _ok('o dono confere o que fez', v ->> 'conferido_em' is not null);
  v := hotel.ocorrencias(true);
  perform _ok('com «todas» vêm também as conferidas', jsonb_array_length(v -> 'lista') = (select count(*) from hotel.ocorrencias));

  -- 7. O aviso no telemóvel
  select * into a from hotel.avisos x where x.tipo = 'ocorrencia'
     and x.ocorrencia_id = (select id from hotel.ocorrencias where tipo = 'quarto_usado');
  v := hotel._aviso_mensagem(a);
  perform _ok('aviso: título e texto', v ->> 'titulo' = 'Quarto usado sem hóspede' and v ->> 'texto' like 'O quarto 101 foi usado%', v::text);
  perform _ok('aviso: vai aos gerentes e ao dono, não a quem disse', (select array_agg(x order by x) from jsonb_array_elements_text(v -> 'destinatarios') x)
              = array['00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000f5'], v::text);
  -- Caução devolvida: sem o aviso de notas de crédito do BOSS vai também ao dono; com ele, só aos gerentes da equipa.
  select * into a from hotel.avisos x where x.tipo = 'ocorrencia'
     and x.ocorrencia_id = (select id from hotel.ocorrencias where tipo = 'caucao_devolvida');
  v := hotel._aviso_mensagem(a);
  perform _ok('caução devolvida, sem o aviso de NC do BOSS: o dono também recebe',
              (v -> 'destinatarios') ? '00000000-0000-0000-0000-0000000000f5', v::text);
  execute 'create function public.facturas_nc_avisar_dono() returns trigger language plpgsql as $x$ begin return null; end $x$';
  v := hotel._aviso_mensagem(a);
  perform _ok('caução devolvida, com o aviso de NC do BOSS: só os gerentes da equipa (o dono já tem o sino)',
              not ((v -> 'destinatarios') ? '00000000-0000-0000-0000-0000000000f5') and jsonb_array_length(v -> 'destinatarios') >= 1, v::text);
  select * into a from hotel.avisos x where x.tipo = 'ocorrencia'
     and x.ocorrencia_id = (select id from hotel.ocorrencias where tipo = 'quarto_usado');
  perform _ok('com o aviso de NC do BOSS, as outras ocorrências continuam a ir ao dono',
              (hotel._aviso_mensagem(a) -> 'destinatarios') ? '00000000-0000-0000-0000-0000000000f5');
  execute 'drop function public.facturas_nc_avisar_dono()';
  select * into a from hotel.avisos x where x.tipo = 'ocorrencia'
     and x.ocorrencia_id = (select id from hotel.ocorrencias where tipo = 'conta_anulada' and feito_por = '00000000-0000-0000-0000-0000000000f2');
  perform _ok('aviso de ocorrência já conferida: já não serve', hotel._aviso_mensagem(a) is null);
  select * into a from hotel.avisos x where x.tipo = 'por_limpar' limit 1;
  insert into hotel.avisos (tipo) values ('pedido_online') returning * into a;
  perform _ok('os outros avisos seguem como antes', hotel._aviso_mensagem(a) is null);

  -- 8. Fecho do dia
  perform _quem('recepcao', 'f1');
  v := hotel.fecho();
  perform _ok('fecho da recepção: sem a lista do que vai ser conferido',
              jsonb_array_length(v -> 'para_conferir') = 0 and (v ->> 'por_conferir_total')::int = 0, v ->> 'por_conferir_total');
  perform _quem('gerente', 'f2');
  perform _ok('fecho do gerente: o que ficou para conferir hoje',
              jsonb_array_length(hotel.fecho() -> 'para_conferir') = (select count(*) from hotel.ocorrencias));
  perform _quem('recepcao', 'f1');
  perform _ok('fecho: numerário esperado = recebido − devolvido',
              (v ->> 'numerario_esperado')::numeric = (v -> 'dinheiro' ->> 'numerario')::numeric - (v -> 'dinheiro' ->> 'devolvido')::numeric,
              (v -> 'dinheiro')::text || ' ' || (v ->> 'numerario_esperado'));
  -- 300 000 Kz recebidos hoje em numerário (Factura-Recibo de um hóspede), para haver o que contar.
  perform hotel._emitir(d, null, 'factura', 'FR', '00000000-0000-0000-0000-0000000000f9',
           '[{"descricao":"Estadia","quantidade":1,"preco":300000,"taxa":0}]'::jsonb, '{"forma":"numerario"}'::jsonb) from hotel.definicoes d;
  v := hotel.fecho();
  v := hotel.fecho_fechar(null, 'Fim do dia', (v ->> 'numerario_esperado')::numeric - 2000);
  perform _ok('fecho com 2 000 Kz a menos: diferença gravada', (v ->> 'diferenca')::numeric = -2000
              and (select (resumo ->> 'diferenca')::numeric from hotel.fechos order by fechado_em desc limit 1) = -2000, v::text);
  perform _ok('fecho com diferença: fica para conferir', _n('caixa_diferenca') = 1, (select texto from hotel.ocorrencias where tipo = 'caixa_diferenca'));
  delete from hotel.fechos;
  v := hotel.fecho_fechar(null, null, null);
  perform _ok('fecho sem contagem continua a fechar', (v ->> 'fechado')::boolean and _n('caixa_diferenca') = 1);
  delete from hotel.fechos;
  begin
    perform hotel.fecho_fechar(null, null, -5);
    perform _ok('contagem negativa: recusada', false);
  exception when others then perform _ok('contagem negativa: recusada', sqlerrm like 'Indique o numerário%', sqlerrm); end;
end $t$;

-- 9. Permissões
select _ok('as funções de base não estão abertas à aplicação',
  not has_function_privilege('authenticated', 'hotel._checkout_base(uuid, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'hotel._reserva_cancelar_base(uuid, text, text)', 'execute')
  and not has_function_privilege('authenticated', 'hotel._reserva_guardar_base(jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'hotel._ocorrencia(hotel.definicoes, text, uuid, uuid, numeric, text, boolean)', 'execute'));
select _ok('as funções novas estão abertas à aplicação e fechadas ao público',
  has_function_privilege('authenticated', 'hotel.ocorrencias(boolean, integer)', 'execute')
  and has_function_privilege('authenticated', 'hotel.limpeza_uso(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'hotel.fecho_fechar(date, text, numeric)', 'execute')
  and not has_function_privilege('anon', 'hotel.checkout(uuid, jsonb)', 'execute'));
select _ok('as definições anteriores ficaram guardadas', (select count(*) from hotel._repor_cortar_fraudes) >= 8,
  (select string_agg(nome, ', ') from hotel._repor_cortar_fraudes));

select n, case when ok then 'ok' else 'FALHOU' end as r, nome, case when not ok then detalhe end as detalhe from _p order by n;
select count(*) filter (where ok) || ' de ' || count(*) as provas from _p;
