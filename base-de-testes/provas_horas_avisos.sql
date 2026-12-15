-- Provas dos avisos do aluguer por horas, na base de testes, depois de provas_horas.mjs (corre como o servidor).
-- Usa as estadias por horas mais recentes do «Hotel Kalandula (teste)»: a que ficou em casa (Y) e a que saiu depois
-- de prolongada (X). Cada falha pára com a explicação; no fim devolve «todas as provas dos avisos passaram».
do $$
declare
  v_hotel uuid := (select d.id from hotel.definicoes d join public.companies c on c.id = d.company_id
                    where c.name = 'Hotel Kalandula (teste)' and d.establishment_id is null);
  y hotel.reservas;
  x hotel.reservas;
  v_rui uuid := (select id from public.profiles where email = 'rececao@hotel.teste');
  v_dono uuid := (select id from public.profiles where email = 'dono@hotel.teste');
  v_limpeza uuid := (select id from public.profiles where email = 'limpeza@hotel.teste');
  v_out jsonb;
  v_av hotel.avisos;
  n int;
begin
  select * into y from hotel.reservas r where r.hotel_id = v_hotel and r.por_horas and r.estado = 'em_casa'
   order by r.criado_em desc limit 1;
  select * into x from hotel.reservas r where r.hotel_id = v_hotel and r.por_horas and r.estado = 'saiu' and r.horas = 3
   order by r.criado_em desc limit 1;
  if y.id is null or x.id is null then raise exception 'Corra primeiro provas_horas.mjs.'; end if;

  -- 1. Três avisos por fim: 10 minutos antes, na hora e 10 minutos depois.
  select count(*) into n from hotel.avisos a where a.reserva_id = y.id and a.enviado_em is null and a.fim_ref = y.fim
     and ((a.tipo = 'horas_antes' and a.enviar_em = y.fim - interval '10 minutes')
       or (a.tipo = 'horas_fim' and a.enviar_em = y.fim)
       or (a.tipo = 'horas_depois' and a.enviar_em = y.fim + interval '10 minutes'));
  if n <> 3 then raise exception '1: a estadia em casa devia ter os 3 avisos do fim (tem %).', n; end if;
  if (select count(*) from hotel.avisos a where a.reserva_id = y.id) <> 3 then raise exception '1: há avisos a mais.'; end if;

  -- 2. A estadia prolongada e depois terminada não deixa avisos por sair (nem os do primeiro fim, nem os do segundo).
  if exists (select 1 from hotel.avisos a where a.reserva_id = x.id) then
    raise exception '2: a estadia que saiu ainda tem avisos.';
  end if;

  -- 3. Antes da hora, nenhum aviso sai.
  v_out := hotel.avisos_reclamar(100);
  if exists (select 1 from jsonb_array_elements(v_out) e join hotel.avisos a on a.id = (e ->> 'id')::uuid where a.reserva_id = y.id) then
    raise exception '3: saiu um aviso antes da hora.';
  end if;

  -- 4. Chegada a hora do primeiro (faz-se de conta), sai uma vez, com o texto certo, para a recepção e para o dono.
  update hotel.avisos set enviar_em = now() - interval '1 minute' where reserva_id = y.id and tipo = 'horas_antes';
  v_out := hotel.avisos_reclamar(100);
  select e into v_out from jsonb_array_elements(v_out) e join hotel.avisos a on a.id = (e ->> 'id')::uuid
   where a.reserva_id = y.id and a.tipo = 'horas_antes';
  if v_out is null then raise exception '4: o aviso dos 10 minutos antes não saiu.'; end if;
  if v_out ->> 'titulo' !~ 'termina em 10 minutos' or v_out ->> 'url' <> 'https://hotel.boss.ao/hoje' then
    raise exception '4: texto errado: %', v_out;
  end if;
  if not (v_out -> 'destinatarios' ? v_rui::text and v_out -> 'destinatarios' ? v_dono::text) then
    raise exception '4: devia ir para a recepção e para o dono: %', v_out -> 'destinatarios';
  end if;
  if v_out -> 'destinatarios' ? v_limpeza::text then raise exception '4: a limpeza não recebe este aviso.'; end if;
  perform hotel.aviso_resultado((v_out ->> 'id')::uuid, 2);
  v_out := hotel.avisos_reclamar(100);
  if exists (select 1 from jsonb_array_elements(v_out) e where (e ->> 'id')::uuid = (select a.id from hotel.avisos a where a.reserva_id = y.id and a.tipo = 'horas_antes')) then
    raise exception '4: o aviso saiu duas vezes.';
  end if;

  -- 5. Prolongar: os que faltavam saem da fila e marcam-se os três do novo fim; o que já saiu fica.
  update hotel.reservas set horas = horas + 1, fim = fim + interval '1 hour' where id = y.id returning * into y;
  select count(*) into n from hotel.avisos a where a.reserva_id = y.id and a.enviado_em is null and a.fim_ref = y.fim;
  if n <> 3 then raise exception '5: depois de prolongar deviam ficar 3 avisos do novo fim (há %).', n; end if;
  if exists (select 1 from hotel.avisos a where a.reserva_id = y.id and a.enviado_em is null and a.fim_ref <> y.fim) then
    raise exception '5: ficaram avisos do fim antigo por sair.';
  end if;
  if (select count(*) from hotel.avisos a where a.reserva_id = y.id and a.enviado_em is not null) <> 1 then
    raise exception '5: o aviso que já saiu devia ficar registado.';
  end if;

  -- 6. Um aviso que já não serve (o fim mudou entretanto) não sai.
  insert into hotel.avisos (company_id, hotel_id, tipo, reserva_id, quarto_id, enviar_em, fim_ref)
  values (y.company_id, y.hotel_id, 'horas_fim', y.id, y.quarto_id, now() - interval '1 minute', y.fim - interval '5 hours')
  returning * into v_av;
  v_out := hotel.avisos_reclamar(100);
  if exists (select 1 from jsonb_array_elements(v_out) e where (e ->> 'id')::uuid = v_av.id) then
    raise exception '6: saiu um aviso de um fim que já não é o da estadia.';
  end if;
  if (select erro from hotel.avisos where id = v_av.id) is distinct from 'já não serve' then raise exception '6: devia ficar «já não serve».'; end if;

  -- 7. O aviso de 10 minutos depois só sai se o quarto ainda estiver ocupado: ao sair, os que faltam apagam-se.
  update hotel.reservas set estado = 'saiu', checkout_em = now() where id = y.id;
  if exists (select 1 from hotel.avisos a where a.reserva_id = y.id and a.enviado_em is null) then
    raise exception '7: depois da saída ficaram avisos por sair.';
  end if;
  update hotel.quartos set limpeza = 'sujo', limpeza_em = now() where id = y.quarto_id;

  raise notice 'todas as provas dos avisos passaram';
end $$;
select 'todas as provas dos avisos passaram' as resultado;
