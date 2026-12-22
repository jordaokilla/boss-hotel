create sequence if not exists hotel.numeros;
-- Simulação mínima de hotel.reserva_guardar da produção: confere com hotel._conferir (a versão dos quartos partilhados) e grava.
create or replace function hotel.reserva_guardar(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d hotel.definicoes := hotel._exige('gerente','recepcao'); h uuid; r hotel.reservas;
begin
  perform hotel._conferir(d, (p->>'tipo_id')::uuid, nullif(p->>'quarto_id','')::uuid, (p->>'entrada')::date, (p->>'saida')::date,
                          coalesce((p->>'adultos')::int,1), coalesce((p->>'criancas')::int,0), null);
  insert into hotel.hospedes(nome) values (p->>'nome') returning id into h;
  insert into hotel.reservas(hotel_id, numero, hospede_id, tipo_id, quarto_id, entrada, saida, adultos, criancas, estado)
  values (d.id, nextval('hotel.numeros'), h, (p->>'tipo_id')::uuid, nullif(p->>'quarto_id','')::uuid, (p->>'entrada')::date, (p->>'saida')::date,
          coalesce((p->>'adultos')::int,1), coalesce((p->>'criancas')::int,0), 'confirmada') returning * into r;
  return hotel._reserva_json(r);
end $$;
create or replace function hotel._reserva_json(r hotel.reservas) returns jsonb language sql as $$
  select to_jsonb(r) || jsonb_build_object('hospede', jsonb_build_object('nome', (select nome from hotel.hospedes where id = r.hospede_id), 'telefone', null)) $$;
