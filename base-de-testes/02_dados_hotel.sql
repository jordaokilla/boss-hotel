-- Dados da base de testes do BOSS Hotel: um hotel com dono, recepção, limpeza e uma pessoa sem papel,
-- e os produtos do BOSS (preço da noite de cada tipo e extras). Só para a base de testes.
-- A senha dos utilizadores de teste não fica no repositório: defina-a antes de correr,
--   select set_config('teste.senha', '<senha>', false);
do $$
declare
  v_emp uuid := gen_random_uuid();
  v_senha text := current_setting('teste.senha');
  r record; v_id uuid;
begin
  if exists (select 1 from public.companies where name = 'Hotel Kalandula (teste)') then
    raise notice 'O Hotel Kalandula (teste) já existe.'; return;
  end if;
  insert into public.companies (id, name, nif, address) values
    (v_emp, 'Hotel Kalandula (teste)', '5000000009', 'Avenida 4 de Fevereiro, 100, Luanda');
  insert into public.billing_settings (company_id, city, phone) values (v_emp, 'Luanda', '923 100 100');
  insert into public.company_subscriptions (company_id, plan_type, expires_at) values (v_emp, 'basic', now() + interval '1 year');
  for r in select * from (values
      ('dono@hotel.teste', 'Helena Dona', 'owner'),
      ('rececao@hotel.teste', 'Rui Recepção', null),
      ('limpeza@hotel.teste', 'Lurdes Limpeza', null),
      ('semacesso@hotel.teste', 'Simão Sem Acesso', null)) as t(email, nome, papel) loop
    v_id := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', r.email,
      extensions.crypt(v_senha, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('name', r.nome), now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, v_id::text, jsonb_build_object('sub', v_id::text, 'email', r.email, 'email_verified', true), 'email', now(), now(), now());
    insert into public.profiles (id, company_id, full_name, email) values (v_id, v_emp, r.nome, r.email);
    if r.papel is not null then insert into public.user_roles (user_id, company_id, role) values (v_id, v_emp, r.papel::public.app_role); end if;
  end loop;
  insert into public.billing_clients (company_id, name, nif) values
    (v_emp, 'Consumidor Final', '999999999'), (v_emp, 'Sonangol Distribuidora', '5410003284');
  insert into public.warehouses (company_id, name, is_default) values (v_emp, 'Hotel', true);
  -- Preços sem IVA, escolhidos para o preço final (com 14%) dar um número redondo.
  insert into public.billing_products (company_id, name, description, price, vat_rate, category, track_stock) values
    (v_emp, 'Alojamento · Quarto Single', 'Uma noite', 30701.75, 14, 'Alojamento', false),
    (v_emp, 'Alojamento · Quarto Duplo', 'Uma noite', 39473.68, 14, 'Alojamento', false),
    (v_emp, 'Alojamento · Suite', 'Uma noite', 65789.47, 14, 'Alojamento', false),
    (v_emp, 'Minibar · Cuca', 'Cerveja 33 cl', 1315.79, 14, 'Minibar', true),
    (v_emp, 'Lavandaria (peça)', null, 1754.38, 14, 'Serviços', false),
    (v_emp, 'Transfer aeroporto', null, 13157.89, 14, 'Serviços', false);
end $$;
