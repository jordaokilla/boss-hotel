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
- Impressão (`lib/imprimir.ts`, `components/ImprimirDocumento.tsx`): depois do check-out a reserva mostra «Imprimir a
  factura» e cada documento da estadia tem o botão de imprimir. O papel escolhe-se na hora (A4, o normal no hotel, ou
  talão de 80/58 mm) e fica guardado no aparelho. O A4 é o PDF da Facturação do BOSS (função `generate-invoice-pdf`,
  que confere a empresa e o estabelecimento); o talão é o `buildReceiptHtml` do BOSS (cópias em `lib/boss/`) com os
  dados do guiché `hotel.talao` (migração `20270504090000_hotel_talao.sql`: só gerente e recepção, só documentos do
  hotel). Os caminhos de impressão seguem `src/lib/printInvoice.ts` do BOSS (moldura no computador, na própria página
  no Android, PDF pela partilha no iPhone e nas aplicações instaladas).
- Alterar, repor e fechar o dia (migração `20270530090000_hotel_alterar_repor_fecho.sql`): uma reserva confirmada ou um
  pedido altera-se na própria reserva («Alterar a reserva»: datas, pessoas, tipo, quarto e nota, por `reserva_guardar`;
  `disponibilidade` recebe `p_excepto` para os lugares dela contarem como livres; o preço da noite só muda se mudar o tipo).
  O fecho do dia só passa a «não compareceu» as chegadas de dias anteriores; as de hoje ficam («Ainda por chegar hoje»),
  porque o hóspede pode chegar à noite. Uma reserva cancelada ou «não compareceu» volta a confirmada com
  `hotel.reserva_repor` («Repor a reserva»), se houver lugar. Provas em `base-de-testes/auditoria/`.
- Preços (migração `20270601090000_hotel_tarifas_epoca.sql`): o preço de cada noite é, por esta ordem, o preço combinado
  da reserva (`reservas.preco_combinado`, com IVA, escrito pela recepção ou pelo gerente; fica quem e quando), o preço
  já fixado na reserva, o da época (`hotel.epocas` + `epoca_precos`, Gestão › Preços, só o gerente; as épocas de um hotel
  não se cruzam) e, fora delas, o do produto do BOSS. `hotel._estadia` calcula-o noite a noite e a reserva guarda os
  troços (`reservas.precos`, pelo gatilho `_reservas_preco`): mudar as datas só dá preço novo às noites novas, mudar o
  tipo dá o preço de hoje a todas, o check-out antecipado corta os troços. A conta e a factura têm uma linha de
  alojamento por troço, e o total da reserva (`_estadia_total`) é a soma dessas linhas, igual à factura. `reserva_guardar`
  sem a chave `preco_combinado` mantém o que a reserva tiver. Provas em `base-de-testes/tarifas/`.
- Preço por ocupação (migração `20270740090000_hotel_preco_por_ocupacao.sql`): um tipo de quarto tem um preço por número
  de pessoas (`hotel.tipo_ocupacao`, 2 até à capacidade; 1 pessoa é o preço do produto) e cada época o seu
  (`hotel.epoca_ocupacao`; sem ele, preço da época + a diferença de fora). Contam os adultos, e as crianças só com
  `definicoes.criancas_contam`; sem preço para uma ocupação vale o da mais alta preenchida abaixo. `hotel._estadia` recebe
  `p_pessoas` e os troços levam `pessoas` quando o preço é de ocupação (a factura diz «· 2 pessoas», também no aparelho
  sem internet, `lib/contingenciaContas.ts`). Mudar as pessoas só muda o preço quando muda a ocupação que manda
  (`hotel._ocupacao`). `disponibilidade` recebe `p_adultos`/`p_criancas`. Gestão › Quartos (tabela em cada tipo e
  «Juntar a…» para os tipos duplicados de antes, `hotel.tipo_juntar`: reservas por acontecer passam com o mesmo preço,
  o tipo antigo fica desligado) e Gestão › Preços (épocas e «As crianças contam»). Provas: appbossao
  `supabase/tests/hotel/20_provas_ocupacao.sql` e `base-de-testes/ocupacao/provas_navegador.mjs` (base dessas provas).
- Multa por cancelamento tardio (migração `20270760090000_hotel_multa_cancelamento.sql`): cada hotel escolhe em
  Gestão › Hotel › Cancelamentos (`components/RegraCancelamento.tsx`) o prazo para cancelar sem custo (horas antes da
  hora do check-in do dia da chegada) e a parte da caução que fica como multa depois dele. A reserva guarda a regra do
  dia em que foi feita (`reservas.cancelamento_horas/_multa`): as antigas ficam sem multa e mudar a regra não as muda.
  A folha «Cancelar a reserva» (`components/CancelarReserva.tsx`) lê `cancelamento_previsto`; fora do prazo,
  `reserva_cancelar` com `p_caucao = 'multa'` emite a Factura da multa, abate-a com NC sobre a caução (recibo com o
  crédito) e devolve o resto. Devolver dinheiro é sempre do gerente (o resto depois da multa, ou tudo fora do prazo,
  que dispensa a multa e fica quem e quando); a recepção pode ficar com a caução toda como multa ou mantê-la. Sem caução
  não há multa. A página pública mostra a regra (`publico_cancelamento`, `lib/cancelamento.ts`). A lógica vive em
  `hotel._reserva_cancelar_multa`: funciona por baixo do envoltório da correcção contra fraudes (#369), pela ordem
  que for. Provas: appbossao `supabase/tests/hotel/20_provas_multa.sql` e `base-de-testes/multa/`.
- A folha «Nova reserva» muda o endereço com `history.replaceState` (`mesmaPagina`) só enquanto se está em `/reservas`:
  ao abrir a reserva acabada de fazer, a folha fecha-se e não pode voltar a escrever `/reservas` por cima do endereço novo.
- Fraudes da equipa (migração `20270702090000_hotel_cortar_fraudes.sql`): tudo o que pode esconder dinheiro fica em
  `hotel.ocorrencias` («Para conferir»: preço combinado abaixo da tabela, caução devolvida, check-out a crédito ou
  antecipado, lançamento anulado, factura sem internet que não bate com a conta, quarto usado sem hóspede, diferença na
  caixa), com quem, quando e quanto. O gerente vê-as em Gestão › Para conferir, no Hoje e no fecho do dia, e confere
  cada uma (`ocorrencia_conferir`; um gerente da equipa não confere as suas, o dono sim). As graves chegam por aviso
  (`hotel.avisos`, tipo `ocorrencia`) aos gerentes e ao dono. A recepção só baixa o preço combinado até
  `definicoes.desconto_max_recepcao` (10 % por omissão); só o gerente devolve a caução ao cancelar; a limpeza diz «Foi
  usado sem hóspede» (`limpeza_uso`); o fecho pede o numerário contado (`fecho_fechar(p_dia, p_nota, p_contado)`).
  `checkout`, `checkout_contingencia`, `conta_anular`, `estadia_saida`, `reserva_cancelar`, `reserva_guardar` e `fecho`
  envolvem as anteriores (`_<nome>_base`): uma migração futura que faça `create or replace` de uma delas tem de mexer na
  `_base` ou repetir o registo da ocorrência. Provas em `base-de-testes/fraudes/` (`repor.sh` e `provas_navegador.mjs`).
- Empresas e limite de crédito (migração `20270762090000_hotel_empresas_credito.sql`): a empresa que paga uma estadia é
  um cliente do BOSS com NIF (`reservas.empresa_id`; nunca o «Consumidor final»), posta na nova reserva ou na reserva
  («Em nome de uma empresa», `reserva_empresa_definir`); o hóspede fica ligado a ela (`hospedes.empresa_id`) e a reserva
  seguinte já a propõe (`hospede_empresa`). No check-out, a crédito para essa empresa já vem marcado. O limite é do
  cliente do BOSS (`billing_clients.credit_limit`, só o gerente, Gestão › Empresas) e o que conta é o das Contas a
  receber (FT/ND emitidas, total − pago) mais as estadias da empresa em casa (todas as noites + extras − caução), mais
  a estadia em causa (`hotel._credito`). É sempre um aviso (perto a 80 %, passa acima), nunca um bloqueio
  (`components/Empresa.tsx`). A migração não reescreve funções que já existiam: só colunas e funções novas. Provas em
  `appbossao/supabase/tests/hotel/20_provas_empresas.sql` e `base-de-testes/empresas/` (navegador sobre essa base).
- Reserva online: `/reservar/<código>` (sem login) e o mesmo formulário dentro do website do hotel com
  `/incorporar.js`. O Progressier nunca aparece nessas páginas.
- Tipos que usam os quartos de outro (`hotel.tipos.usa_quartos_de`, migração `20270428090000_hotel_quartos_partilhados.sql`):
  por exemplo «solteiro duplo» vende os quartos do «solteiro» com o seu preço e as suas pessoas. Os tipos do mesmo
  grupo partilham os quartos noite a noite (`hotel._livres`, `hotel._grupo`), com limite opcional por noite
  (`limite_noite`); um quarto pertence sempre a um tipo com quartos próprios. A limpeza recebe «Pôr mais uma cama» /
  «Tirar a cama a mais» (`preparar` em `limpeza_lista`, `quartos.montado_como`, `hotel.quarto_preparado`). Uma lista de
  quartos livres que junte os tipos de `disponibilidade` mostra cada quarto uma vez (os tipos com `usa_quartos_de`
  repetem os quartos do grupo).
- Verificação dos quartos: ao marcar um quarto como limpo, a limpeza responde à lista do hotel («OK», «Falta» ou
  «Avariado»; Gestão › Verificação) por `hotel.limpeza_verificar`. Os problemas ficam por resolver até a recepção ou o
  gerente os marcarem como resolvidos (ou até uma verificação seguinte dizer «OK») e aparecem em `/verificacoes` e no
  ecrã Hoje. O relatório do dia é só do gerente.
- Lista negra de hóspedes (migração `20270761090000_hotel_lista_negra.sql`, `components/AlertaHospede.tsx`): a recepção
  ou o gerente avaliam um hóspede na reserva («Atenção» ou «Lista negra», motivos e o que aconteceu). Quando a mesma
  pessoa volta a qualquer hotel da empresa, o BOSS avisa (nunca impede) pelo número do documento, pelo telefone (últimos
  9 algarismos), pelo email ou, como aviso fraco, pelo mesmo nome completo: na nova reserva, na reserva, no check-in (o
  BI escrito), em Hoje, nas Reservas e nos Pedidos online (`alertas_reservas`, sem os avisos só pelo nome). Só o gerente
  vê a lista inteira, regista alguém sem reserva e retira (com motivo; fica guardada). A limpeza nunca vê nada. Os avisos
  vêm de funções novas, chamadas ao lado das outras; sem internet não há avisos. Provas em `base-de-testes/lista-negra/`.
- Português de Angola formal, com palavras simples.
- As provas da base correm em `base-de-testes/provas_*.mjs`, contra a base de testes (`01c_facturacao_credito.sql`
  traz para lá as regras de recibos e notas de crédito da produção).

## Notificações (Progressier)

- A aplicação «Boss Hotel» no Progressier tem o código `WqWDQhAOiMKPrQTN6AGg`. Na Vercel, a variável
  `NEXT_PUBLIC_PROGRESSIER_ID` de produção leva esse código; sem ela a aplicação usa o manifesto e o service worker
  próprios.
- Os avisos (pedido online → recepção e gerentes; quarto por limpar → limpeza; quarto com problemas na verificação
  da limpeza → recepção e gerentes) saem da função `hotel-avisos` do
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

## Sem internet

- A peça comum está em `lib/sem-rede/` (ver o README dessa pasta) e a ligação ao Hotel em `lib/semRede.ts`.
- Sem internet funcionam: Hoje, Mapa, Reservas, Reserva e Verificações a partir de cópias guardadas no aparelho; a limpeza, a verificação dos quartos e o check-in de reservas confirmadas com quarto atribuído ficam numa fila (as fichas das chegadas do dia copiam-se sozinhas); reservas provisórias só no aparelho que o gerente escolhe (Gestão › Sem internet).
- Ao voltar a ligação, a fila segue para as funções `*_sem_rede`, que recusam repetidos pelo número do envio. Os choques aparecem na faixa e em Hoje («Feito sem internet»).
- A prova no navegador está em `base-de-testes/sem-rede/provas_navegador.mjs` e não toca em nenhuma base.
- Check-out sem internet (facturas em contingência, migração `20270616090000_hotel_contingencia.sql`, com a peça comum
  `20270615090000_restaurante_contingencia.sql`): `lib/contingencia.ts` (série do aparelho, número e hash no aparelho,
  60 dias no máximo), `lib/contingenciaContas.ts` (as contas de `hotel._linhas`, provadas contra a base),
  `components/CheckoutSemRede.tsx` e `lib/facturaA4.ts` (o A4 feito no aparelho; com internet o A4 continua a ser o PDF
  do BOSS). Sem internet é sempre Factura-Recibo da estadia inteira; a caução abate-se no BOSS ao chegar (NC sobre a FA,
  o resto devolve-se); a crédito espera pela ligação. A factura vai pela fila (acção «checkout») para
  `hotel.checkout_contingencia`; uma recusada volta a seguir sozinha (`voltarAEnviar`) e não se sai da conta com
  facturas por enviar. Ligado por hotel em `hotel.definicoes.contingencia` (por omissão sim).
  Provas: `base-de-testes/contingencia/` (`repor.sh` num Postgres local, `contas.test.mjs`, `provas_navegador.mjs`).
