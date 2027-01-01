# WV Barbearia • Piloto comercial em preparação

O arquivo index.html do pacote completo abre a demonstração local. Os dados são fictícios. A aba Feedback dessa demonstração guarda textos no navegador.

## Painel conectado de teste

O ponto de entrada é fase5/nuvem/piloto.mjs. Ele reúne o cadastro de clientes, a equipe, a verificação em duas etapas e o Feedback do dono. O servidor escuta apenas em 127.0.0.1. Os avisos do WhatsApp ficam desligados. A demonstração HTML e o pacote antigo de equipe continuam independentes.

O piloto pressupõe uma base de teste separada, já configurada com dados fictícios. Não execute scripts de criação de banco em uma instalação existente. Para uma base de teste vazia, consulte fase5/nuvem/LEIA-ME.md. A ordem de referência é a saída de preparar.sh, seguida de autoatendimento.sql, vinculo.sql, primeiro-cliente.sql, profissionais.sql, historico-feedback.sql, feedback.sql, vagas-publicas.sql, contatos.sql, privacidade.sql e descarte.sql. Antes de aplicar qualquer mudança em uma base já usada, confira as versões instaladas e valide a restauração de uma cópia. Nunca carregue os testes SQL no serviço real.

Com Node.js 24, SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY do ambiente de testes configurados fora do código, execute na raiz do projeto

    node fase5/nuvem/piloto.mjs

Equipe em http://127.0.0.1:3000/ e clientes em http://127.0.0.1:3000/cliente. O dono precisa estar vinculado à unidade e concluir a verificação em duas etapas. Nunca use uma chave de administrador no aplicativo.

## Fluxos a conferir antes de atender clientes reais

1. Testar confirmação de e-mail, entrada, recuperação de senha, verificação em duas etapas e perda do autenticador com contas de teste. Repetir reserva, cancelamento e pagamento em dois celulares reais. Verificar a separação entre lojas e a revogação de acesso.
2. Definir quem responde por dados pessoais, aviso de privacidade, retenção, correção, acesso e exclusão. Revisar a exportação e a necessidade de compartilhar dados com qualquer agente externo. O arquivo sem nomes ainda pode permitir identificação. O JSON de análise não substitui um atendimento completo de direitos da LGPD.
3. Configurar cópia protegida fora do banco principal e restaurar em ambiente isolado, incluindo os vínculos com o serviço de autenticação. O teste atual usa dois bancos no mesmo servidor temporário.
4. Antes de abrir a internet, revisar hospedagem com HTTPS, controle de tentativas, monitoramento de erros, limites de uso e atendimento em caso de falha. Rever custos com documentação oficial e o teto aprovado de R$ 50 por mês. Medir concorrência e volume de dados no ambiente escolhido.
5. Validar o número comercial, modelos, autorização dos destinatários e orçamento antes de ativar a plataforma oficial do WhatsApp. Nenhuma mensagem real fez parte desta entrega.

## Como repetir os testes

Use um ambiente com os recursos de desenvolvimento do projeto e a imagem postgres:17-alpine já disponível. Em fase5/nuvem rode em sequência

    node teste-piloto.mjs
    node teste-retomar-cadastro.mjs
    node teste-primeira-reserva.mjs
    node teste-acesso-publico.mjs
    node teste-meus-dados.mjs
    node teste-painel.mjs
    node teste-api-feedback.mjs
    node teste-feedback-painel.mjs
    WV_TESTE_ESCALA=sim bash teste-banco.sh
    bash teste-restauracao.sh
    bash ../backup/teste.sh

O teste de escala usa uma reserva de 40 minutos a cada 45 minutos em 26 dias mensais por 12 meses. As leituras de exportação são sequenciais e usam o PostgreSQL local, sem rede externa. Consulte evidencias/piloto-comercial.txt para os resultados. A medição não determina quantas lojas cabem em um plano gratuito.

## Reversão

Pare o piloto para retirar o acesso às rotas locais. Desabilitar a tela não revoga a função no banco. Se a função tiver sido publicada em um ambiente de teste, o administrador deve revogar a execução de public.wv_feedback(text,jsonb) e wv_interno.gerir_feedback(text,jsonb) de authenticated na mesma transação e conferir a negação. Preserve o histórico até a revisão da retenção. O primeiro piloto publicado está no commit dc07110 da branch main.

## Piloto 03 • clientes novos e recorrentes

A agenda continua carregando os últimos 120 dias. A consulta em fase5/nuvem/agenda.sql informa se aquele cliente já tinha concluído algum atendimento com o mesmo profissional antes da janela. A tela usa essa informação para evitar a classificação incorreta de visitas antigas. Enquanto a base conectada ainda usar a consulta anterior, a tela avisa da limitação.

A taxa de retorno observa clientes com primeira visita entre 60 e 31 dias atrás e conta uma nova visita em outro dia até o 30º dia, inclusive. Duas visitas no mesmo dia, faltas e cancelamentos não contam como retorno. A unidade de análise é o profissional. A qualidade depende do histórico efetivamente registrado.

Para repetir os testes locais, use `bash fase5/nuvem/teste-banco.sh` e `node wv/test-recorrencia.cjs`. Use apenas banco descartável para o ensaio.

## Piloto 04 • acesso e clientes

Na rota /cliente do piloto integrado, use **Ver horários sem entrar**. Escolha serviço, profissional ou qualquer disponível, data e hora. **Entrar para confirmar** leva à entrada ou à criação de conta. A escolha fica apenas na memória dessa aba. Não recarregue nem feche a página durante a identificação. A consulta não bloqueia o horário. O sistema confere novamente disponibilidade, preço e duração antes da confirmação. Se a vaga for ocupada, escolha outra.

Após entrar, abra **Meus dados**. O nome pode ser editado diretamente. Para trocar telefone, e-mail ou senha, confirme a senha atual. O telefone é só para contato. A alteração de e-mail precisa de confirmação pelo serviço de autenticação. Depois da confirmação, entre com o novo endereço e abra Meus dados para sincronizar a ficha. A troca de senha encerra a sessão atual. As reservas continuam vinculadas à mesma ficha.

Na área da equipe, em **Clientes**, abra uma ficha sem conta e escolha **Corrigir cadastro**. A equipe autorizada só pode corrigir os dados dessa ficha. Fichas vinculadas à conta de um cliente não podem ser alteradas por essa opção.

### Cuidados na instalação de teste

A versão depende das funções de vagas e contato e da atualização de cadastros.sql. Para uma instalação anterior, valide as alterações primeiro em outra base, incluindo as versões anteriores da agenda. Não execute preparar.sh em uma instalação já utilizada. A consulta sem login exige uma única loja e só devolve dados comerciais e vagas. A função de leitura fica disponível ao visitante se a migração for aplicada, mesmo que o botão esteja oculto. Para desativá-la, revogue a execução de public.wv_vagas_publicas(text,jsonb) para anon e authenticated.

As verificações locais não substituem a configuração de confirmação segura de e-mail, limites de consultas públicas, proteção contra abuso e testes com contas e aparelhos reais. Valide a presença do método e do horário de autenticação por senha no token do Supabase. Teste as mensagens de confirmação nos dois endereços e a opção de redefinição antes do uso com clientes reais. O HTML avulso é uma demonstração e não oferece essas integrações.

## Piloto 05 • Métricas e relatórios

Em Minhas métricas, abra Ocupação, faltas e cancelamentos. O percentual divide os minutos ocupados pelos minutos disponíveis em todo o período, sem fazer média dos percentuais de cada dia. Cada faixa começa na hora cheia e considera só o trecho disponível. Contam os atendimentos concluídos e o preparo. Pausas e minutos sobrepostos são descontados ou contados uma única vez. As vendas permanecem integrais.

O painel conectado considera a última escala registrada para cada dia e as pausas vigentes. Alterar o turno no mesmo dia pode mudar o percentual. Se faltar histórico, o painel indica a cobertura e exclui os dias desconhecidos da ocupação. Sem tempo disponível, mostra um traço. Na demonstração, a escala fictícia vale desde o início. A ocupação é individual. Ver equipe mantém o resumo de produção e caixa da loja.

Para repetir a verificação com Chromium e Playwright disponíveis, execute em wv

    python3 build.py
    node test-ocupacao.cjs

## Piloto 06 • Segurança e recuperação

O piloto conectado inclui auditoria de dez tabelas a partir da instalação. A trilha interna registra horário, unidade, autor quando há sessão, operação, identificador e nomes dos campos alterados. Não guarda os valores anteriores ou novos. Um administrador do banco ainda pode alterar os registros. Restrinja e revise esse acesso.

Em uma base de teste que já recebeu todas as alterações do Piloto 05, confira a cópia restaurada e aplique apenas fase5/nuvem/auditoria.sql em uma transação e depois fase5/nuvem/privacidade.sql, que já contém sua própria transação. Não reaplique preparar.sh em bases existentes. Não há implantação automática.

No portal do cliente, abra Meus dados e depois Privacidade. O protocolo localiza um pedido para análise humana. Enviar o mesmo pedido em aberto devolve o mesmo protocolo. A fila é restrita ao operador autorizado do banco. Veja a [minuta e o procedimento de atendimento](fase5/nuvem/PRIVACIDADE.md). O arquivo HTML de demonstração não acessa a fila.

Para validar, use os testes locais em fase5/nuvem e o [ensaio de recuperação](fase5/backup/LEIA-ME.md). A publicação do código não habilita cópias externas, recuperação de contas ou tratamento de dados reais.

## Piloto 07 • Retirada de dados da ficha e recuperação

Para atualizar uma cópia de teste do Piloto 06, reaplique a versão atual de fase5/nuvem/cadastros.sql em uma transação e execute fase5/nuvem/descarte.sql uma única vez. A migração não descarta nenhuma ficha. Ela interrompe a instalação se encontrar uma regra de contato diferente da esperada. Valide em uma cópia antes de considerar outra base.

A retirada de dados é individual e administrativa. Consulte o [procedimento de privacidade](fase5/nuvem/PRIVACIDADE.md) e o [procedimento para restaurar](fase5/backup/LEIA-ME.md). A validação de recuperação exige uma lista independente dos descartes e o total de protocolos. A equipe não deve reabrir o serviço se faltar qualquer um deles. O aplicativo não bloqueia o acesso automaticamente durante a recuperação. Mantenha o ambiente isolado.

## Piloto 11 • WhatsApp da equipe

O vínculo do número pessoal é opcional e fica desligado por padrão. Consulte o [guia do assistente](fase5/whatsapp/LEIA-ME.md). A tela exige o painel conectado e a verificação em duas etapas. O HTML de demonstração não gera códigos válidos. A publicação no GitHub não instala as funções no Supabase nem conecta a conta da Meta.

Para repetir os testes locais na raiz, com os recursos do ambiente de desenvolvimento disponíveis, execute

    node --test fase5/whatsapp/teste.mjs fase5/whatsapp/teste-envio-avisos.mjs
    node fase5/whatsapp/teste-integracao.mjs
    node fase5/whatsapp/teste-avisos-banco.mjs
    node fase5/nuvem/teste-feedback-painel.mjs
    node wv/test-vinculo-whatsapp.cjs

## Piloto 12 • Preferências e limite de avisos

Na base de testes preparada conforme o [guia do WhatsApp](fase5/whatsapp/LEIA-ME.md), use WV_PREFERENCIAS_WHATSAPP=sim no servidor do painel para testar preferências sem ativar o envio. O dono pode acompanhar o valor estimado e ajustar o teto. A cota administrativa e o envio continuam desligados por padrão. Há consultas pessoais por semana, mês e data. As entregas da Meta foram simuladas. Consulte também os novos bloqueios de [recuperação](fase5/backup/LEIA-ME.md).

    node --test fase5/whatsapp/teste-entrega.mjs
    node wv/test-orcamento.cjs
    bash fase5/backup/teste.sh

## Piloto 13 • Confirmações da agenda

O botão de uma reserva permanece válido após reiniciar o assistente, dentro do prazo de cinco minutos e do mesmo dia. O cadastro de cliente precisa ser reenviado se ainda não foi confirmado. Consulte o [guia de atualização e limites](fase5/whatsapp/LEIA-ME.md). Para repetir o ensaio local com duas conexões ao banco, use o teste de integração do WhatsApp listado acima.

## Piloto 14 • Confiabilidade da confirmação

Atualize a função de banco e o receptor do WhatsApp em conjunto, conforme o [guia](fase5/whatsapp/LEIA-ME.md). O ensaio local de integração provoca uma falha ao criar o botão de desfazer, verifica a reversão do pagamento, disputa uma confirmação entre duas conexões e repete a mensagem após recriar o assistente. O uso com um número da Meta continua pendente.

## Piloto 15 • Conferência antes da implantação

Execute fase5/nuvem/conferir-piloto.sql na base isolada. A consulta de leitura confere as 29 assinaturas públicas usadas como referência no piloto completo. Estar presente não comprova que o conteúdo ou as permissões estão atualizados. Revise diferenças e ensaie as migrações em cópia restaurável antes de qualquer mudança remota. Teste acesso em dois aparelhos, perfis, reserva, recebimento, revogação e restauração antes da abertura. Consulte o [guia da fila opcional de respostas](fase5/whatsapp/LEIA-ME.md).

## Piloto 16 • Primeira unidade

A atualização privada da base antiga foi aplicada. Não reaplique o instalador em bases existentes. O arquivo fase5/nuvem/atualizar-privado.sh gera SQL para ensaio a partir dos quatro pacotes anteriores, sem conexão ou instalação. Execute somente dentro de uma transação e após testar recuperação. O gerador usa os arquivos da mesma versão. Consulte a tag piloto-16 para reproduzir essa atualização.

A consulta de vagas sem login fica fechada. A permissão de horários para contas autenticadas é intencional. O pacote de primeiro acesso usa somente a tela da equipe. O cadastro por e-mail no serviço de autenticação é uma configuração separada. Revise as permissões de cadastro antes de abrir a operação. Use apenas dados de teste até o aceite do proprietário, a revisão de privacidade e a validação da recuperação externa.

Para conferir a estrutura, use fase5/nuvem/conferir-piloto.sql. A contagem não substitui a validação do login, da agenda, dos recebimentos e da recuperação. A alteração de reserva pelo WhatsApp registra o autor em movimentos com o vínculo do profissional. O servidor não assume a sessão do usuário. A auditoria genérica sem sessão pode ter autor nulo.

## Piloto 17 • Revalidação e recuperação de senha

A equipe volta a confirmar a autorização ao retornar à janela e a cada minuto de uso visível, inclusive no pacote restrito. Uma conta com autenticador já verificado precisa confirmar o código antes de acessar a troca de senha por link. O painel não abre automaticamente após essa confirmação. O novo modo de entrada privada está descrito no [guia de HTTPS](fase5/nuvem/LEIA-ME.md). Nenhum endereço externo foi publicado.

## Piloto 18 • Agenda e recuperação

O painel recebe até 100 reservas na primeira consulta e até 500 nas seguintes quando o servidor sinaliza suporte. Versões anteriores continuam podendo consultar lotes de 100. O banco da WV já recebeu a atualização de leitura. Use o pacote 18 para aproveitar a mudança.

No ensaio local com 48.360 reservas fictícias, cada um dos três barbeiros recebeu as mesmas 1.550 reservas da janela consultada em quatro chamadas em vez de 16. A mediana do tempo de banco por leitura completa passou de 47,00 para 38,81 ms. O volume ficou próximo de 619 kB por profissional. Esses tempos excluem internet e renderização. Para repetir, execute `bash fase5/nuvem/teste-historico-longo.sh` na raiz, separado dos demais testes com Docker.

Consulte o [guia da unidade](fase5/nuvem/GUIA-PRIVACIDADE.md) e o [ensaio de recuperação](fase5/backup/LEIA-ME.md). Continue usando dados fictícios. Faltam o acesso real com autenticador, o aceite no celular, a cópia externa automática e a validação do WhatsApp oficial.

## Piloto 19 • Teste no tablet

O roteiro é opcional e exclusivo da demonstração. Na raiz do projeto, com Python 3, gere o arquivo com `python3 wv/tablet.py WV-Tablet.html`. Transfira somente esse HTML para o tablet. Abra em um navegador que execute scripts locais. A prévia do aplicativo de arquivos pode mostrar apenas uma página estática. Não é necessário reduzir as proteções do aparelho.

Toque em **Abrir roteiro**. Feche para usar a demonstração, volte ao topo e marque cada teste. Copie o resumo antes de fechar ou recarregar. Use apenas os dados fictícios. Não digite sua senha nem informações reais. As marcações são manuais e não saem da página. O roteiro não comprova o funcionamento da conta, dos perfis reais ou do servidor.

Com as ferramentas de teste do projeto disponíveis, execute `node wv/test-tablet.cjs WV-Tablet.html WV-Telas.pdf` para repetir os testes e gerar as seis telas estáticas. O PDF é opcional. O painel conectado do Piloto 18 permanece inalterado e escuta somente no computador onde foi iniciado.
