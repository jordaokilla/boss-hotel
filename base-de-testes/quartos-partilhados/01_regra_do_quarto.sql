
create or replace function hotel._reservas_sem_choque() returns trigger language plpgsql security definer set search_path to '' as $function$
declare v_outra hotel.reservas; v_quarto text;
begin
  perform hotel._trancar(new.hotel_id);
  if new.quarto_id is not null then
    select q.nome into v_quarto from hotel.quartos q where q.id = new.quarto_id and q.hotel_id = new.hotel_id;
    if v_quarto is null then raise exception 'Esse quarto não é deste hotel.' using errcode = '23514'; end if;
    if new.estado in ('confirmada', 'em_casa') then
      select * into v_outra from hotel.reservas r where r.quarto_id = new.quarto_id and r.id <> new.id and r.estado in ('confirmada', 'em_casa')
         and r.entrada < new.saida and new.entrada < r.saida order by r.entrada limit 1;
      if v_outra.id is not null then raise exception 'O quarto % já está reservado (reserva n.º %).', v_quarto, v_outra.numero using errcode = '23P01'; end if;
    end if;
  end if;
  new.actualizado_em := now(); return new;
end $function$;
create trigger reservas_sem_choque before insert or update on hotel.reservas for each row execute function hotel._reservas_sem_choque();
