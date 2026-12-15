<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## BOSS Hotel

- Aplicação do módulo BOSS Hotel, em `hotel.boss.ao`. Segue a aplicação do restaurante (`boss-restaurante`): os mesmos
  estilos (`app/globals.css`), a mesma `Moldura`, a mesma `Folha`, os mesmos estabelecimentos (`lib/casas.ts`).
- Os dados vêm só das funções do esquema `hotel` (`lib/api.ts`; formas em `lib/tipos.ts`). As migrações estão no
  repositório `appbossao` (`supabase/migrations/*_hotel*.sql`). Nenhuma tabela se lê directamente.
- Papéis: gerente (o dono e os gestores da empresa são sempre gerentes), recepção e limpeza. A limpeza nunca vê preços
  nem hóspedes: um ecrã nunca mostra mais do que a função devolve.
- Facturação: a caução é uma Factura de Adiantamento; o check-out emite Factura-Recibo (sem caução) ou Factura + Nota de
  Crédito sobre a caução + Recibo, tudo na base, pelo caminho de facturação do BOSS. Os documentos ficam na Facturação
  do BOSS.
- Reserva online: `/reservar/<código>` (sem login) e o mesmo formulário dentro do website do hotel com
  `/incorporar.js`. O Progressier nunca aparece nessas páginas.
- Português de Angola formal, com palavras simples.
- As provas da base correm em `base-de-testes/provas_*.mjs`, contra a base de testes (`01c_facturacao_credito.sql`
  traz para lá as regras de recibos e notas de crédito da produção).

## Aluguer por horas

- Opção do hotel, desligada por omissão (Gestão › Hotel, «Permitir aluguer por horas», só o gerente); cada tipo de quarto
  tem o seu preço por hora com IVA e um mínimo de horas (`hotel.tipo_horas`; sem preço, o tipo não se aluga por horas).
  Migração `20270401090000_hotel_horas.sql` do appbossao.
- O aluguer é ao balcão e começa logo (`horas_alugar`, folha «Alugar por horas» em Hoje e no Mapa): o quarto tem de estar
  sem ninguém e não pode chocar com uma reserva por noites à mesma hora (a base compara as horas). Prolonga-se de hora a
  hora (`horas_prolongar`) e a saída é o check-out de sempre, com uma linha «Alojamento por horas · … · N horas» que dá
  exactamente horas × preço por hora.
- Avisos à recepção, aos gerentes da equipa e a quem gere a empresa (nunca ao hóspede): 10 minutos antes do fim, na hora
  e 10 minutos depois, pela mesma fila `hotel.avisos` (com `enviar_em`), uma vez cada; prolongar volta a marcá-los para o
  novo fim e a saída apaga os que faltam. O ecrã mostra o relógio (`RelogioPill`) em Hoje, no Mapa e na estadia.
- Provas: `base-de-testes/provas_horas.mjs` (API) e `provas_horas_avisos.sql` (avisos, como o servidor).

## Notificações (Progressier)

- A aplicação «Boss Hotel» no Progressier tem o código `WqWDQhAOiMKPrQTN6AGg`. Na Vercel, a variável
  `NEXT_PUBLIC_PROGRESSIER_ID` de produção leva esse código; sem ela a aplicação usa o manifesto e o service worker
  próprios.
- Os avisos (pedido online → recepção e gerentes; quarto por limpar → limpeza) saem da função `hotel-avisos` do
  repositório appbossao, com a chave `PROGRESSIER_HOTEL_API_KEY` nos segredos das funções do projecto appbossao.
  Nunca `PROGRESSIER_API_KEY` (é a do BOSS) nem a do restaurante: o Progressier entrega na aplicação da chave.

## Demonstração

- A demonstração para os comerciais é a empresa «Hotel Baía Azul (Demonstração)», criada por
  `producao/01_demonstracao.sql`. Contas (pelo nome de utilizador): `hotel.dono`, `hotel.recepcao` e `hotel.limpeza`, com
  a mesma senha da demonstração do restaurante (só o hash fica guardado, em `hotel.demo`). Repõe-se sozinha de 30 em 30
  minutos quando ninguém está a mexer, e quem gere pode repô-la em Gestão › Hotel. A reserva online está em
  `/reservar/baia-azul`. Na base de testes há a mesma, «Hotel Baía Azul (Demonstração de teste)»
  (`base-de-testes/05_demonstracao_teste.sql`).

## Produção

- A aplicação está em `https://hotel.boss.ao` (projecto Vercel `boss-hotel`, ramo `main`; o domínio é um CNAME no
  Cloudflare, como o de `saude.boss.ao`). As variáveis `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  de produção apontam para a base do BOSS; sem elas, e nas pré-visualizações, a aplicação liga-se à base de testes.
- A base do BOSS recebe as migrações `*_hotel*.sql` do repositório `appbossao` pela mesma ordem dos ficheiros. O módulo
  já era conhecido do ecrã do BOSS (Configurações › Módulos), por isso a base pôde publicá-lo directamente.
