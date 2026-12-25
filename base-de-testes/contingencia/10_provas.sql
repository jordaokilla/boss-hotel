-- Provas da migração 20270616090000_hotel_contingencia.sql. Cada «ok»/«FALHOU» é uma prova.
select set_config('t.hoje', (now() at time zone 'Africa/Luanda')::date::text, false), set_config('t.papel', 'recepcao', false),
       set_config('t.hotel', '00000000-0000-0000-0000-000000000001', false), set_config('t.uid', '00000000-0000-0000-0000-0000000000f1', false) \gset
create table _p (n serial, nome text, ok boolean, detalhe text);
create function _ok(p_nome text, p_ok boolean, p_det text default null) returns void language sql as $$
  insert into _p (nome, ok, detalhe) values (p_nome, coalesce(p_ok, false), p_det) $$;

-- A factura como o aparelho a monta (lib/contingencia.ts): noites da cópia até n, extras, hash encadeado.
create function _factura(e jsonb, n int, s jsonb, num int, prev text) returns jsonb language plpgsql as $$
declare seg jsonb; x jsonb; rest int := n; q int; sub numeric; iva numeric; tot numeric := 0; lin jsonb := '[]'; fulln text; hoje date := hotel._hoje();
begin
  for seg in select * from jsonb_array_elements(e->'noites') loop
    exit when rest <= 0;
    q := least(rest, (seg->>'noites')::int);
    sub := round(q * (seg->>'liquido')::numeric, 2); iva := hotel._iva(sub, (e->>'taxa')::numeric);
    lin := lin || jsonb_build_array(jsonb_build_object('produto', e->>'product_id',
      'nome', 'Alojamento · '||(e->>'tipo')||coalesce(' · quarto '||(e->>'quarto'),'')||coalesce(' · '||(seg->>'epoca'),'')||' ('||to_char((seg->>'de')::date,'DD/MM/YYYY')||' a '||to_char((seg->>'de')::date+q,'DD/MM/YYYY')||')',
      'quantidade', q, 'preco', (seg->>'liquido')::numeric, 'taxa', (e->>'taxa')::numeric, 'isencao', null, 'subtotal', sub, 'iva', iva));
    tot := tot + sub + iva; rest := rest - q;
  end loop;
  for x in select * from jsonb_array_elements(e->'extras') loop
    sub := round((x->>'quantidade')::numeric * (x->>'preco')::numeric, 2); iva := hotel._iva(sub, (x->>'taxa')::numeric);
    lin := lin || jsonb_build_array(jsonb_build_object('produto', x->>'product_id', 'nome', x->>'descricao', 'quantidade', (x->>'quantidade')::numeric,
      'preco', (x->>'preco')::numeric, 'taxa', (x->>'taxa')::numeric, 'isencao', null, 'subtotal', sub, 'iva', iva));
    tot := tot + sub + iva;
  end loop;
  fulln := 'FR '||(s->>'series_code')||'/'||num;
  return jsonb_build_object('linhas', lin, 'total', tot, 'full', fulln,
    'hash', encode(extensions.digest(hoje::text||';'||fulln||';'||to_char(tot,'FM999999999990.00')||';'||coalesce(prev,'0'), 'sha256'), 'hex'));
end $$;

do $t$
declare
  ap uuid := '1b2c3d4e-0000-4000-8000-00000000c0de';
  p jsonb; s jsonb; e jsonb; f jsonb; r jsonb; r2 jsonb; prev text := '0'; num int := 0; v record; n int; envio uuid;
begin
  -- 1. Preparar
  p := hotel.contingencia_preparar(ap);
  perform _ok('preparar: ligada', (p->>'ligada')::boolean, p->>'motivo');
  perform _ok('preparar: série deste ano e do seguinte (Dezembro)', jsonb_array_length(p->'series') = 2, (p->'series')::text);
  select x into s from jsonb_array_elements(p->'series') x where (x->>'ano')::int = extract(year from hotel._hoje())::int;
  perform _ok('preparar: código BOSS-CT1-aa, número 0, sem hash', s->>'series_code' like 'BOSS-CT1-%' and (s->>'ultimo_numero')::int = 0 and s->>'ultimo_hash' is null, s::text);
  perform _ok('preparar: a série fica desligada para os caminhos normais', (select not is_active and offline_terminal = ap::text from public.invoice_series where id = (s->>'id')::uuid));
  perform _ok('preparar: três estadias em casa', jsonb_array_length(p->'estadias') = 3, jsonb_array_length(p->'estadias')::text);
  perform _ok('preparar: só clientes com NIF (sem Consumidor final)', jsonb_array_length(p->'clientes') = 1 and p->'clientes'->0->>'nif' = '5417000000');
  select x into e from jsonb_array_elements(p->'estadias') x where x->>'numero' = '2';
  perform _ok('preparar: noites até 21 dias depois de hoje', (select sum((x->>'noites')::int) from jsonb_array_elements(e->'noites') x) = ((e->>'ate')::date - (e->>'entrada')::date), (e->'noites')::text);
  perform _ok('preparar: extras da conta', jsonb_array_length(e->'extras') = 1);
  perform _ok('preparar: caução e cliente da caução', (select (x->>'caucao')::numeric = 5000.01 and x->'caucao_cliente'->>'nif' = '5417000000' from jsonb_array_elements(p->'estadias') x where x->>'numero' = '3'));
  perform _ok('preparar: de novo dá a mesma série', (hotel.contingencia_preparar(ap)->'series') = (p->'series'));

  -- 2. Bruno: sem caução, cliente novo escrito no aparelho, 2 noites + 2 águas
  n := 2; num := 1; f := _factura(e, n, s, num, prev); envio := gen_random_uuid();
  r := hotel.checkout_contingencia(envio, (e->>'reserva_id')::uuid, ap, (s->>'id')::uuid, num, now() - interval '3 hours', hotel._hoje(), n,
         f->'linhas', (f->>'total')::numeric, f->>'hash', jsonb_build_array(jsonb_build_object('forma','numerario','valor',(f->>'total')::numeric)),
         '{"nome":"Cliente Novo Prova","nif":"004512345LA049"}', '00000000-0000-0000-0000-0000000000f2');
  perform _ok('checkout: feito', r->>'estado' = 'feito', r::text);
  select i.* , (select name from public.billing_clients b where b.id = i.client_id) cli, (select count(*) from public.invoice_items it where it.invoice_id = i.id) nl into v
    from public.invoices i where i.id = (r->>'invoice_id')::uuid;
  perform _ok('checkout: FR emitida com o número do aparelho', v.status = 'issued' and v.full_number = f->>'full', v.full_number);
  perform _ok('checkout: submission_status contingency', v.submission_status = 'contingency', v.submission_status);
  perform _ok('checkout: hash do BOSS = hash impresso', v.hash = f->>'hash');
  perform _ok('checkout: menção de contingência', v.notes = 'Emitido em contingência, pendente de autorização.');
  perform _ok('checkout: hora do aparelho em system_entry_date', v.system_entry_date < now() - interval '2 hours');
  perform _ok('checkout: linhas (2 noites + extra)', v.nl = 2, v.nl::text);
  perform _ok('checkout: cliente novo criado com o NIF', v.cli = 'Cliente Novo Prova' and exists (select 1 from public.billing_clients where nif = '004512345LA049' and client_type = 'particular'));
  perform _ok('checkout: emitida por quem estava no aparelho', v.issued_by = '00000000-0000-0000-0000-0000000000f2');
  perform _ok('checkout: reserva saiu, saída = entrada + noites, hora do aparelho',
    (select estado = 'saiu' and saida = entrada + 2 and checkout_em < now() - interval '2 hours' from hotel.reservas where numero = 2));
  perform _ok('checkout: quarto por limpar', (select limpeza = 'sujo' from hotel.quartos where nome = '101'));
  perform _ok('checkout: documento FR na estadia, forma numerário',
    (select count(*) = 1 from hotel.documentos where reserva_id = (e->>'reserva_id')::uuid and papel = 'factura' and tipo = 'FR' and forma = 'numerario'));
  perform _ok('checkout: envio guardado', (select estado = 'feito' and accao = 'checkout' and pedido->>'factura' = f->>'full' from hotel.envios where id = envio));
  prev := f->>'hash';

  -- 3. Repetidos
  r2 := hotel.checkout_contingencia(envio, (e->>'reserva_id')::uuid, ap, (s->>'id')::uuid, num, now(), hotel._hoje(), n, f->'linhas', (f->>'total')::numeric, f->>'hash', '[]', null, null);
  perform _ok('repetido (mesmo envio): primeira resposta', (r2->>'repetido')::boolean and r2->>'numero' = f->>'full', r2::text);
  r2 := hotel.checkout_contingencia(gen_random_uuid(), (e->>'reserva_id')::uuid, ap, (s->>'id')::uuid, num, now(), hotel._hoje(), n, f->'linhas', (f->>'total')::numeric, f->>'hash', '[]', null, null);
  perform _ok('repetido (mesmo número, outro envio): não duplica', (r2->>'repetido')::boolean and (select count(*) = 1 from public.invoices where series_id = (s->>'id')::uuid));

  -- 4. Fora de ordem
  begin
    perform hotel.checkout_contingencia(gen_random_uuid(), (select (x->>'reserva_id')::uuid from jsonb_array_elements(p->'estadias') x where x->>'numero' = '3'),
      ap, (s->>'id')::uuid, 3, now(), hotel._hoje(), 1, f->'linhas', (f->>'total')::numeric, 'x', '[]', null, null);
    perform _ok('fora de ordem: recusada', false);
  exception when others then perform _ok('fora de ordem: recusada', sqlerrm like 'Falta enviar a factura n.º 2%', sqlerrm); end;

  -- 5. Carla: caução 5 000,01 abaixo do total, cliente da caução
  select x into e from jsonb_array_elements(p->'estadias') x where x->>'numero' = '3';
  n := 1; num := 2; f := _factura(e, n, s, num, prev);
  r := hotel.checkout_contingencia(gen_random_uuid(), (e->>'reserva_id')::uuid, ap, (s->>'id')::uuid, num, now() - interval '1 hour', hotel._hoje(), n,
         f->'linhas', (f->>'total')::numeric, f->>'hash',
         jsonb_build_array(jsonb_build_object('forma','multicaixa','valor',(f->>'total')::numeric - 5000.01)),
         jsonb_build_object('id', e->'caucao_cliente'->>'id'), null);
  perform _ok('caução abaixo do total: feito', r->>'estado' = 'feito', r::text);
  perform _ok('caução abaixo do total: caução usada inteira', (r->>'caucao_usada')::numeric = 5000.01 and (r->>'devolver')::numeric = 0, r::text);
  perform _ok('caução abaixo do total: NC de regularização da FA, a referir a FR',
    (select count(*) = 1 from hotel.documentos d join public.invoices i on i.id = d.invoice_id where d.reserva_id = (e->>'reserva_id')::uuid and d.papel = 'nota_credito'
       and i.nc_settlement = 'credit' and i.notes like '%' || (f->>'full')));
  perform _ok('caução abaixo do total: FR ao cliente da caução', (select client_id = '00000000-0000-0000-0000-0000000000fa' from public.invoices where id = (r->>'invoice_id')::uuid));
  perform _ok('caução abaixo do total: hash certo', (select hash = f->>'hash' from public.invoices where id = (r->>'invoice_id')::uuid));
  prev := f->>'hash';

  -- 6. Dino: caução 200 000,01 acima do total, sem pagamentos
  select x into e from jsonb_array_elements(p->'estadias') x where x->>'numero' = '4';
  n := 3; num := 3; f := _factura(e, n, s, num, prev);
  r := hotel.checkout_contingencia(gen_random_uuid(), (e->>'reserva_id')::uuid, ap, (s->>'id')::uuid, num, now(), hotel._hoje(), n,
         f->'linhas', (f->>'total')::numeric, f->>'hash', '[]', jsonb_build_object('id', e->'caucao_cliente'->>'id'), null);
  perform _ok('caução acima do total: feito', r->>'estado' = 'feito', r::text);
  perform _ok('caução acima do total: usada = total, devolve o resto',
    (r->>'caucao_usada')::numeric = (f->>'total')::numeric and abs((r->>'devolver')::numeric - (200000.01 - (f->>'total')::numeric)) < 0.02, r::text);
  perform _ok('caução acima do total: forma vazia no documento (pago só com a caução)',
    (select forma is null from hotel.documentos where invoice_id = (r->>'invoice_id')::uuid));
  perform _ok('caução acima do total: NC de regularização + NC de devolução do resto',
    (select count(*) filter (where i.nc_settlement = 'credit') = 1 and count(*) filter (where i.nc_settlement = 'refund') = 1
       from hotel.documentos d join public.invoices i on i.id = d.invoice_id where d.reserva_id = (e->>'reserva_id')::uuid and d.papel in ('nota_credito','devolucao')),
    (select string_agg(i.full_number||':'||coalesce(i.nc_settlement,'-')||':'||i.total, ', ') from hotel.documentos d join public.invoices i on i.id = d.invoice_id where d.reserva_id = (e->>'reserva_id')::uuid));
  prev := f->>'hash';

  -- 7. Estadia que já tinha saído no BOSS (check-out feito noutro aparelho com internet): aviso, factura fica
  update hotel.reservas set estado = 'em_casa', saida = hotel._hoje() + 1 where numero = 2;
  update hotel.reservas set estado = 'saiu' where numero = 2;
  select x into e from jsonb_array_elements(p->'estadias') x where x->>'numero' = '2';
  n := 2; num := 4; f := _factura(e, n, s, num, prev); envio := gen_random_uuid();
  r := hotel.checkout_contingencia(envio, (e->>'reserva_id')::uuid, ap, (s->>'id')::uuid, num, now(), hotel._hoje(), n,
         f->'linhas', (f->>'total')::numeric, f->>'hash', jsonb_build_array(jsonb_build_object('forma','numerario','valor',(f->>'total')::numeric)), null, null);
  perform _ok('já tinha saído: aviso de cobrança dupla', r->>'estado' = 'aviso' and r->>'mensagem' like '%cobrada duas vezes%', r->>'mensagem');
  perform _ok('já tinha saído: factura gravada (já está nas mãos do hóspede)', (select status = 'issued' from public.invoices where id = (r->>'invoice_id')::uuid));
  perform _ok('já tinha saído: aparece nos avisos da recepção', (select bool_or(x->>'envio' = envio::text) from jsonb_array_elements(hotel.envios_avisos()) x));
  prev := f->>'hash';

  -- 8. Conta mudada depois da cópia: aviso com a diferença
  insert into hotel.hospedes (id, hotel_id, nome) values ('00000000-0000-0000-0000-0000000000d5', '00000000-0000-0000-0000-000000000001', 'Eva');
  insert into hotel.reservas (id, hotel_id, numero, hospede_id, tipo_id, quarto_id, entrada, saida, estado) values
    ('00000000-0000-0000-0000-000000000e05', '00000000-0000-0000-0000-000000000001', 5, '00000000-0000-0000-0000-0000000000d5',
     '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c2', hotel._hoje() - 1, hotel._hoje() + 1, 'em_casa');
  e := hotel._contingencia_estadia((select x from hotel.reservas x where numero = 5));
  insert into hotel.conta_linhas (reserva_id, product_id, descricao, quantidade, preco_unitario, taxa_iva)
  values ('00000000-0000-0000-0000-000000000e05', '00000000-0000-0000-0000-0000000000b9', 'Água 1,5 l', 1, 500, 14);
  n := 1; num := 5; f := _factura(e, n, s, num, prev);
  r := hotel.checkout_contingencia(gen_random_uuid(), (e->>'reserva_id')::uuid, ap, (s->>'id')::uuid, num, now(), hotel._hoje(), n,
         f->'linhas', (f->>'total')::numeric, f->>'hash', jsonb_build_array(jsonb_build_object('forma','transferencia','valor',(f->>'total')::numeric)), null, null);
  perform _ok('conta mudada: aviso com a diferença e check-out feito', r->>'estado' = 'aviso' and r->>'mensagem' like 'A conta no BOSS dava%'
      and (select estado = 'saiu' from hotel.reservas where numero = 5), r->>'mensagem');
  perform _ok('conta mudada: Consumidor final sem cliente', (select client_id = '00000000-0000-0000-0000-0000000000f9' from public.invoices where id = (r->>'invoice_id')::uuid));

  -- 9. Linhas que não batem: recusada
  begin
    perform hotel.checkout_contingencia(gen_random_uuid(), (e->>'reserva_id')::uuid, ap, (s->>'id')::uuid, 6, now(), hotel._hoje(), 1,
      f->'linhas', (f->>'total')::numeric + 1, 'x', '[]', null, null);
    perform _ok('total errado: recusado', false);
  exception when others then perform _ok('total errado: recusado', sqlerrm like 'O total da factura%', sqlerrm); end;

  -- 10. Pagamentos inválidos: recusados
  begin
    perform hotel.checkout_contingencia(gen_random_uuid(), (e->>'reserva_id')::uuid, ap, (s->>'id')::uuid, 6, now(), hotel._hoje(), 1,
      f->'linhas', (f->>'total')::numeric, 'x', '[{"forma":"cheque","valor":10}]', null, null);
    perform _ok('pagamento inválido: recusado', false);
  exception when others then perform _ok('pagamento inválido: recusado', sqlerrm like 'Os pagamentos%', sqlerrm); end;

  -- 11. Outro aparelho não usa esta série
  begin
    perform hotel.checkout_contingencia(gen_random_uuid(), (e->>'reserva_id')::uuid, gen_random_uuid(), (s->>'id')::uuid, 6, now(), hotel._hoje(), 1,
      f->'linhas', (f->>'total')::numeric, 'x', '[]', null, null);
    perform _ok('série de outro aparelho: recusada', false);
  exception when others then perform _ok('série de outro aparelho: recusada', sqlerrm = 'Esta série não é deste aparelho.', sqlerrm); end;

  -- 12. A série com dono não serve o caminho normal
  begin
    insert into public.invoices (company_id, client_id, document_type, issue_date, series_id, invoice_number, full_number)
    values ('00000000-0000-0000-0000-00000000c0c0', '00000000-0000-0000-0000-0000000000f9', 'FR', hotel._hoje(), (s->>'id')::uuid, 6, '');
    perform _ok('série sem internet fora da contingência: recusada', false);
  exception when others then perform _ok('série sem internet fora da contingência: recusada', sqlerrm like 'Esta série é só%', sqlerrm); end;

  -- 13. Período sem internet
  perform hotel.contingencia_periodo(ap, now() - interval '3 hours', now(), 'FR x/1', 'FR x/5', 5);
  perform _ok('período: registado', (select count(*) = 1 from public.contingencia_periodos where origem = 'hotel' and facturas = 5));

  -- 14. Quem pode
  perform set_config('t.papel', 'limpeza', true);
  begin
    perform hotel.contingencia_preparar(ap);
    perform _ok('limpeza: não prepara', false);
  exception when others then perform _ok('limpeza: não prepara', sqlerrm like 'Sem permissão%', sqlerrm); end;
  perform set_config('t.papel', 'recepcao', true);

  -- 15. Desligada no hotel
  update hotel.definicoes set contingencia = false;
  perform _ok('desligada: preparar diz porquê', (hotel.contingencia_preparar(ap)->>'ligada')::boolean = false);
  update hotel.definicoes set contingencia = true;
end $t$;

select n, case when ok then 'ok' else 'FALHOU' end as r, nome, case when not ok then detalhe end as detalhe from _p order by n;
select count(*) filter (where ok) || ' de ' || count(*) as provas from _p;
