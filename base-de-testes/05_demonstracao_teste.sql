-- A demonstração do BOSS Hotel na base de testes («Hotel Baía Azul (Demonstração de teste)»), para a provar antes da
-- produção. Faz o mesmo que producao/01_demonstracao.sql, com as colunas da réplica mínima do BOSS e a senha dos
-- utilizadores de teste. A senha não fica no repositório: defina-a antes de correr,
--   select set_config('teste.senha', '<senha>', false);
do $$
declare
  v_emp uuid := gen_random_uuid();
  v_hash text := extensions.crypt(current_setting('teste.senha'), extensions.gen_salt('bf'));
  r record; v_id uuid;
begin
  if exists (select 1 from public.companies where name = 'Hotel Baía Azul (Demonstração de teste)') then
    raise notice 'A demonstração de teste já existe.'; return;
  end if;
  insert into public.companies (id, name, nif, address) values (v_emp, 'Hotel Baía Azul (Demonstração de teste)', '5000000003', 'Ilha de Luanda, Rua da Praia, 7');
  insert into public.billing_settings (company_id, city, phone) values (v_emp, 'Luanda', '+244 900 000 000');
  insert into public.company_subscriptions (company_id, plan_type, expires_at) values (v_emp, 'basic', now() + interval '10 years');
  insert into hotel.demo (company_id, nome, senha_hash) values (v_emp, 'Hotel Baía Azul', v_hash);
  for r in select * from (values
      ('hotel.dono', 'Teresa Baptista', 'owner', 'dono'),
      ('hotel.recepcao', 'Nelson Costa', null, 'recepcao'),
      ('hotel.limpeza', 'Rosa Sebastião', null, 'limpeza')) as t(utilizador, nome, papel, personagem) loop
    v_id := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', r.utilizador || '@interno.local', v_hash, now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('name', r.nome), now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, v_id::text, jsonb_build_object('sub', v_id::text, 'email', r.utilizador || '@interno.local', 'email_verified', true), 'email', now(), now(), now());
    insert into public.profiles (id, company_id, full_name, email) values (v_id, v_emp, r.nome, r.utilizador || '@interno.local');
    if r.papel is not null then insert into public.user_roles (user_id, company_id, role) values (v_id, v_emp, r.papel::public.app_role); end if;
    insert into hotel.demo_contas (company_id, user_id, personagem) values (v_emp, v_id, r.personagem);
  end loop;
  insert into public.billing_clients (company_id, name, nif) values
    (v_emp, 'Consumidor Final', '999999999'), (v_emp, 'Petróleos do Atlântico, S.A. (exemplo)', '5410000002');
  insert into public.warehouses (company_id, name, is_default) values (v_emp, 'Hotel', true);
  insert into public.billing_products (company_id, name, description, price, vat_rate, category, track_stock) values
    (v_emp, 'Alojamento · Quarto Single', 'Uma noite', 30000, 14, 'Alojamento', false),
    (v_emp, 'Alojamento · Quarto Duplo', 'Uma noite', 40000, 14, 'Alojamento', false),
    (v_emp, 'Alojamento · Suite', 'Uma noite', 65000, 14, 'Alojamento', false),
    (v_emp, 'Minibar · Cuca', 'Cerveja 33 cl', 1500, 14, 'Minibar', false),
    (v_emp, 'Minibar · Água 1,5 L', null, 1000, 14, 'Minibar', false),
    (v_emp, 'Jantar no restaurante', 'Menu do dia', 12000, 14, 'Restaurante', false),
    (v_emp, 'Lavandaria (peça)', null, 2000, 14, 'Serviços', false),
    (v_emp, 'Transfer aeroporto', 'Ida ou volta', 15000, 14, 'Serviços', false);
end $$;

select hotel._demo_manter() as demonstracoes_repostas;
