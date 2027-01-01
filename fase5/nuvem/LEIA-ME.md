# WV · Painel da equipe no Supabase

O piloto conectado usa uma sessão autenticada. A demonstração independente tem um seletor de perfis e dados fictícios. Confira a configuração de cada ambiente antes de conectar o painel.

## Fluxo

O servidor Node em 127.0.0.1 entrega a página, o endereço do projeto e a chave publicável. A página usa HTTPS para entrar no Supabase Auth. Mantém o código temporário de acesso somente na memória da aba e pede nova entrada ao expirar. A senha não é enviada ao servidor Node. Sair solicita o encerramento da sessão local e limpa a tela. Há redefinição por e-mail. A renovação automática e o segundo fator estão pendentes.

O banco identifica o perfil por auth.uid(), exige e-mail confirmado e exatamente um vínculo profissional. As funções públicas wv_meu_perfil, wv_turno e wv_salvar_turno permitem acessar somente o turno vinculado. A tabela guarda o último autor e a última data. Ainda falta um histórico completo e proteção contra duas edições simultâneas do mesmo turno. Este piloto restringe a consulta direta às tabelas inclusive para o dono. A migração wv_painel_equipe reúne cadastros.sql, financeiro.sql e agenda.sql. As funções wv_clientes, wv_servicos, wv_estado, wv_agenda e wv_pausas recebem ação e dados. A sessão fica fora do painel isolado. O banco usa o vínculo do usuário confirmado. A agenda e os recebimentos cobrem o próprio profissional. Somente o dono altera catálogo, funcionamento, despesas e metas. A agenda carrega de 120 dias atrás até 60 dias à frente. O retorno de clientes é calculado sobre esse recorte. A lista de clientes ainda não tem paginação. Sem WhatsApp ou autoatendimento real nesta versão.

## Estado de ativação

O projeto já existe. Não execute de novo a instalação. O conector não altera o cadastro público do Supabase Auth e o navegador compartilhado não iniciou. Em Authentication → Sign In / Providers, desative Allow new users to sign up e salve antes de convidar mais pessoas. O cadastro anônimo já está desativado e a confirmação de e-mail está habilitada. A API recusou acesso ao perfil sem login. O servidor neste ambiente pode ser iniciado em fase5/nuvem com `node --env-file=.env servidor.mjs`. A configuração fica fora do pacote por segurança.

## Referência para instalação em ambiente novo

1. Conferir custo zero na organização escolhida. Usar somente projeto novo de teste em São Paulo. Verificar que o banco está vazio. Desabilitar cadastro aberto e anônimo, exigir e-mail confirmado e manter somente public exposto na API de dados. Nunca expor wv_interno.
2. Na pasta fase5/nuvem, gerar o SQL com `bash preparar.sh > /tmp/wv-piloto.sql`. Conferir e executar uma vez em uma única transação no projeto vazio. Ele reúne as cinco migrações, as restrições do piloto e os ajustes de desempenho e as funções da equipe. Na nuvem a extensão btree_gist foi criada no esquema extensions. Não usar o envio automático das migrações isoladas, nem perfis-teste.sql, nem as cargas fictícias do servidor local. Para voltar atrás antes da confirmação, desfazer a transação. Em projeto preenchido, não reaplicar.
3. Com autorização para a conta, o administrador vincula um usuário de teste com e-mail já confirmado. Usar uma cópia de vincular-dono.sql e substituir apenas o valor nulo de conta pelo identificador desse usuário. O arquivo original recusa execução sem esse dado. Não compartilhar senha ou chave secreta.
4. Configurar SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY no ambiente do processo. Usar só a chave sb_publishable_ do projeto. Com Node 24, executar `node servidor.mjs` nesta pasta e abrir http://localhost:3000. Não publicar a porta. Entrar, gravar 19 minutos de preparo, sair, entrar em outra sessão, conferir a leitura e restaurar o valor inicial.
5. Antes de produção, revisar acessos e logs, exigir autenticação forte, testar migração e restauração externa, definir descarte de dados e eliminar os perfis simulados no aplicativo principal. Não há cópia automática entre o Docker e o Supabase.

## Evidências locais

Antes dos testes, execute `python3 build.py` em wv para gerar painel.html e index.html. Execute os testes desta pasta em sequência para reduzir a ocupação do Docker.

- `node teste-painel.mjs` usa autenticação e transporte simulados com PostgreSQL 17 real descartável. Testa cadastro, preço em centavos, reserva, despesa, recebimento, falta, reversão, caixa e separação de perfis. Não usa a conta do proprietário.
- No projeto remoto as cinco funções novas recusaram consultas sem login. O diagnóstico do provedor sinalizou a proteção de senhas expostas desativada. A confirmação do login real e da escrita de ponta a ponta continua pendente.

- `bash teste-banco.sh` usa PostgreSQL 17 descartável com identidades fictícias. Verifica o SQL de instalação, permissões, isolamento, escrita e vínculo inicial.
- `node teste.mjs` usa Chromium com respostas simuladas em 360 e 1366 pixels. O teste não usa um servidor Supabase real.

## Custo e saída

Consulta de 25/12/2026 à [tabela oficial](https://supabase.com/pricing). O Free anuncia banco de 500 MB, 5 GB de tráfego de saída e 50 mil usuários ativos mensais. O Pro começa em US$ 25 por mês, acima do teto de R$ 50. Não há contratação aprovada. [Baixa atividade por sete dias pode levar a pausa](https://supabase.com/docs/guides/platform/going-into-prod). [Ao esgotar o espaço, a escrita pode ser bloqueada](https://supabase.com/docs/guides/platform/database-size). Acompanhar o consumo no painel e interromper a expansão antes do limite. Para migrar, exportar com pg_dump, restaurar no PostgreSQL de destino e tratar as identidades do Auth separadamente. A restauração testada até agora foi local.

## Primeiro acesso privado

O botão Criar ou redefinir senha inicia a recuperação no navegador do titular em http://localhost:3000/. Use o mesmo navegador para abrir a mensagem. O piloto usa PKCE, remove o código do endereço e confere e-mail e vínculo antes da alteração. O verificador e um resumo do e-mail são mantidos no armazenamento local por até 15 minutos com a página aberta, ou descartados na próxima abertura se vencidos. Senhas e sessões não são gravadas pelo aplicativo em armazenamento persistente. O retorno exige novo login após a troca.

Execute `python3 pacote.py` para gerar WV-Equipe.zip com os dados públicos do navegador. Ver ACESSO.txt. O roteiro `node teste-senha.mjs` simula as respostas do provedor. A entrega do link de recuperação e a alteração real permanecem sem validação.

### Autoatendimento em desenvolvimento local

Execute `bash teste-banco.sh` com a imagem postgres:17-alpine disponível. O teste carrega autoatendimento.sql após preparar.sh em banco temporário, sem rede, com contas simuladas. O piloto remoto continua separado. A função wv_autoatendimento exige uma conta com e-mail confirmado vinculada a um único cliente.

| Ação | Campos em dados |
|---|---|
| catalogo | objeto vazio, devolve loja, data e hora locais, serviços e profissionais |
| ler | objeto vazio |
| vagas | service, date e professional opcional para nova reserva. Para remarcar, id e date |
| criar | id, service, date, time, expectedCents, expectedMinutes e professional opcional |
| remarcar | id, version, date, time |
| cancelar | id, version |

Use identificadores UUID, id de reserva na versão 4, data AAAA-MM-DD e hora HH:MM em São Paulo. Omita professional para escolher qualquer barbeiro livre. A consulta de novas vagas devolve times com as horas livres. As demais ações devolvem bookings do cliente. O histórico ainda não tem paginação. A tela de demonstração não chama a função.


A rota local `/cliente` usa o catálogo após a autenticação. O pacote de equipe usa `somenteEquipe` e mantém a rota desativada. A confirmação compara o valor exibido em centavos e a duração em minutos com o serviço no banco. Um conflito retorna 409 à tela e exige nova revisão.

Para reproduzir na pasta fase5/nuvem com as ferramentas do projeto já disponíveis, use `node teste-cliente.mjs`, `node teste-sessao-cliente.mjs` e `node teste-senha.mjs`. São testes locais com credenciais fictícias. O primeiro exige a imagem local postgres:17-alpine. Os demais simulam as respostas. Não habilitar o retorno de recuperação de senha para /cliente na nuvem até revisar o vínculo, a configuração de redirecionamento e o fluxo de primeiro acesso.

### Vincular uma conta existente ao cadastro da barbearia

Funcionalidade em teste local. O cliente precisa ter conta com e-mail confirmado e senha, além de cadastro na loja com o mesmo e-mail. Veja a opção de criação de conta em teste local na seção seguinte.

1. No painel local, o dono abre Clientes, seleciona o cadastro e escolhe **Criar convite**. Após revisar, toca em **Gerar código**. A equipe deve entregar o código diretamente ao titular.
2. Em /cliente, o cliente escolhe **Tenho um convite**, informa e-mail, senha e código e toca em **Revisar convite**. Só **Vincular meu cadastro** faz a associação.
3. Depois basta entrar sem código para consultar inclusive reservas anteriores.

O código vale por 15 minutos desde a geração e funciona uma vez. Um novo convite substitui o anterior. O banco guarda um resumo do código e registra as ações sem o código original. A confirmação exige o mesmo e-mail confirmado, cadastro livre e emissor ainda autorizado. O vínculo é recusado se a conta já estiver vinculada a outro cliente. Um cadastro já vinculado pode ainda mostrar a opção de gerar convite, mas o banco recusa a emissão.

No banco temporário, teste-banco.sh inclui vinculo.sql e teste-vinculo.sql. As funções wv_convite e wv_aceitar_convite não foram adicionadas a preparar.sh nem instaladas na nuvem. O modo somenteEquipe mantém os convites desligados. Para repetir a integração local, rode node teste-vinculo.mjs e node teste-convite-ui.mjs nesta pasta. O teste da interface do dono fica em wv/test-convite.cjs e deve ser executado na pasta wv. E-mail, senha e transporte ao Supabase são simulados.

### Criar conta e fazer a primeira reserva no teste local

O servidor só inclui cadastro.html na rota /cliente quando iniciado com a opção explícita cadastro:true. A opção padrão é falsa. O pacote exclusivo da equipe e o retorno de recuperação de senha não exibem o cadastro. Essa opção controla a interface. A autorização do banco continua nas funções SQL. O cadastro público deve permanecer fechado no projeto remoto atual.

1. A pessoa informa o e-mail e uma senha de pelo menos 12 caracteres. A tela pede o código numérico de confirmação recebido por e-mail.
2. A identidade confirmada pode criar uma primeira ficha com o nome. O banco consulta o e-mail diretamente na conta, exige uma única loja e impede gravações duplicadas. A função wv_primeiro_cliente não altera nenhuma ficha anterior.
3. Se já tiver ficha, a pessoa usa o convite do dono e revisa o vínculo. A entrada com senha pode retomar o processo se a conta foi confirmada e ficou sem ficha.
4. Sem atividade no passo posterior à verificação, a tela encerra a sessão após 15 minutos. Esta duração é independente da validade do código de e-mail definido pelo provedor.

O transporte e o serviço de autenticação são simulados. Uma integração futura deve validar a configuração real de confirmação por código no modelo de e-mail, a entrega, os limites de envio, o tratamento de cadastros repetidos e a proteção contra abuso antes de liberar o serviço. Não publicar o SQL de teste. O arquivo primeiro-cliente.sql depende de vinculo.sql e não faz parte de preparar.sh.

Na pasta fase5/nuvem, os testes locais são node teste-porta-cadastro.mjs, node teste-cadastro.mjs, node teste-retomar-cadastro.mjs, bash teste-banco.sh e node teste-primeira-reserva.mjs. Os dois últimos usam PostgreSQL descartável. Nenhum desses testes exige uma conta externa.

## Gestão de até três profissionais no teste local

A opção equipe:true do servidor é usada pelo teste integrado. Por padrão a gestão fica desativada, inclusive no pacote exclusivo da equipe. A função wv_profissionais está em profissionais.sql e não foi aplicada ao Supabase remoto. O teste usa contas fictícias com e-mail confirmado.

- Em Ajustes, o dono abre Acesso da equipe e escolhe Gerenciar. Pode convidar uma conta já confirmada e editar o nome público. O limite de três inclui o dono. Os demais profissionais não podem gerenciar a equipe nem abrir os relatórios consolidados.
- Na Agenda, Ver equipe mostra a agenda do dia por pessoa. A visão conjunta é de consulta. Para bloquear e editar horários, volte à agenda individual.
- Em Métricas, Ver equipe soma os serviços concluídos pela data da reserva e os recebimentos pela data de entrada no caixa. As despesas da unidade são descontadas uma vez. A receber soma os serviços concluídos no período ainda sem pagamento. Os detalhes das reservas são exibidos apenas no recorte diário. A meta é da loja e aparece na visão mensal consolidada.
- Para reproduzir, rode bash teste-banco.sh, node teste-modo-equipe.mjs e node teste-profissionais.mjs nesta pasta. No último teste o navegador e o PostgreSQL são reais, a autenticação e o transporte são simulados. O teste insere atendimentos fictícios passados em banco descartável, sem enviar mensagens.

O convite da equipe vale por 24 horas. A conta convidada pode aceitar ou recusar. O dono pode cancelar o convite ou revogar o acesso, preservando as reservas e os lançamentos anteriores. O profissional inativo sai da lista para novas reservas. A reserva antiga continua visível ao cliente, com cancelamento sujeito às regras da loja. Para verificar, rode também `node teste-acesso-equipe.mjs` e `node teste-sessao-cliente.mjs`. Use apenas dados fictícios.

## Escala e cadastros no piloto local

Em Ajustes, abra Editar turno e marque Personalizar semana. Os dias desmarcados viram folgas. O turno padrão volta a valer ao desativar a opção. O banco usa o horário de São Paulo e confere a duração do serviço e o preparo. Alterar a escala não cancela reservas. Cada barbeiro edita o próprio turno. Os prazos gerais continuam restritos ao dono.

O arquivo escala.sql depende da migração 005. O script preparar.sh já os ordena. As alterações desta rodada ainda não foram aplicadas ao Supabase. Para verificar o piloto local com dados fictícios, execute nesta pasta `bash teste-banco.sh`, `node teste-profissionais.mjs` e `node teste-painel.mjs`.

A leitura de clientes devolve até 100 registros. Quando há outra página, o painel envia o identificador fornecido em `next` no campo `after`. A criação devolve a ficha registrada e o painel atualiza a lista. A ordem de apresentação por nome é aplicada no navegador.

## Histórico, acesso e recuperação

O piloto de equipe com `equipe:true` consulta as versões de escala do profissional autenticado. A última alteração do dia em São Paulo vale até a próxima mudança. Quando não há versão para um dia anterior, o cálculo informa que usa a escala atual como estimativa. O painel consulta reservas e despesas em páginas de até 100 itens, preservando o período da consulta. Não modifique o limite das páginas sem verificar o tratamento da continuação.

Durante uma queda detectada pelo navegador, a tela já carregada pode continuar visível enquanto a sessão for válida. A confirmação de acesso prevalece sobre a consulta. Se ela falhar, será preciso entrar de novo. Não há sincronização automática das alterações feitas sem conexão. Ao reconectar, atualize os dados e confira a última operação antes de repetir.

Execute `bash teste-restauracao.sh` nesta pasta para criar um piloto descartável, gerar cópia protegida, restaurar em outro banco da mesma instância e comparar as duas bases. O script usa dados fictícios e apaga a chave e a cópia ao sair. Não serve para guardar cópias de produção.

## Verificação em duas etapas

O pacote WV-Equipe-MFA e a execução direta de servidor.mjs pedem um código gerado por aplicativo autenticador na entrada da equipe. A chave de configuração só é exibida ao cadastrar o fator e deve ser protegida. Para sessões locais de teste com o servidor importado, o modo de teste padrão usa identidade simulada. O teste teste-mfa.mjs usa o mesmo modo do pacote com chamadas simuladas. A migração mfa.sql foi aplicada no projeto remoto existente, sem alterar contas. Ela exige o nível de sessão aal2 no perfil após a ativação de um fator. Antes da primeira ativação, a conta ainda pode consultar o perfil com senha. O servidor não obriga a adesão de contas sem fator. Definir recuperação em caso de perda do autenticador antes da produção.

## Piloto integrado
Consulte [PILOTO-WV.md](../../PILOTO-WV.md) para testar a equipe, o cadastro e o Feedback com segundo fator. A execução padrão continua independente.

## Piloto 17 • Entrada privada da equipe por HTTPS

O pacote local continua em http://localhost:3000/. Para uma instalação futura com endereço próprio, o arquivo privado.mjs inicia um segundo modo, exclusivo da equipe, em 127.0.0.1 na porta 3000. Não execute os dois modos na mesma porta. O processo não abre a rede, não instala certificados, não cria contas e não publica o site.

1. Antes de habilitar acesso pela internet, valide o segundo fator da conta do dono, a recuperação e os responsáveis autorizados. Defina uma origem HTTPS dedicada à equipe. Mantenha o acesso privado no servidor de entrada, por exemplo mediante uma lista de usuários autorizados. A validação de endereço no aplicativo não autentica visitantes.
2. No mesmo computador, configure um servidor de entrada com certificado confiável. Rejeite outros endereços, exija HTTPS e encaminhe ao processo local apenas o endereço exato da equipe. Substitua Host pelo nome aprovado com a porta se diferente de 443 e X-Forwarded-Proto por https. Não aceite esses valores de cabeçalhos enviados pelos visitantes. Não exponha a porta 3000. Não guarde parâmetros de URL, cabeçalhos ou corpos em logs. Não coloque as páginas em cache.
3. Defina WV_ORIGEM_HTTPS com a origem canônica, por exemplo https://equipe.example.org sem barra final, caminho ou parâmetros. Configure SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY fora do repositório. Nunca informe a chave administrativa. Inicie com `node fase5/nuvem/privado.mjs`. No Supabase autorize o endereço exato de retorno da equipe com a barra final, sem curingas, mantendo o retorno local enquanto necessário.
4. Confira em celular real o certificado, o login, a troca de aplicativo para o autenticador, a volta do e-mail no mesmo navegador, a revogação e a saída. O modo privado recusa a rota de clientes. O cadastro no serviço de autenticação é uma configuração independente. Verifique-o antes da liberação.
5. Para interromper o acesso externo, feche o servidor de entrada e o processo privado, remova o retorno externo e revise as sessões. O teste local usa HTTPS temporário com certificado não confiável aceito apenas pelo navegador de teste. Não reproduza essa exceção no celular.

Para repetir a simulação na raiz do projeto, rode os testes teste-https.mjs, teste-mfa.mjs e teste-senha.mjs com Node na pasta fase5/nuvem. O primeiro usa OpenSSL e Chromium locais. Os testes simulam o serviço de autenticação e não enviam e-mails.
