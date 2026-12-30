# WV Barbearia • Piloto comercial em preparação

O arquivo index.html do pacote completo abre a demonstração local. Os dados são fictícios. A aba Feedback dessa demonstração guarda textos no navegador.

## Painel conectado de teste

O ponto de entrada é fase5/nuvem/piloto.mjs. Ele reúne o cadastro de clientes, a equipe, a verificação em duas etapas e o Feedback do dono. O servidor escuta apenas em 127.0.0.1. Os avisos do WhatsApp ficam desligados. A demonstração HTML e o pacote antigo de equipe continuam independentes.

O piloto pressupõe uma base de teste separada, já configurada com dados fictícios. Não execute scripts de criação de banco em uma instalação existente. Para uma base de teste vazia, consulte fase5/nuvem/LEIA-ME.md. A ordem de referência é a saída de preparar.sh, seguida de autoatendimento.sql, vinculo.sql, primeiro-cliente.sql, profissionais.sql, historico-feedback.sql e feedback.sql. Antes de aplicar qualquer mudança em uma base já usada, confira as versões instaladas e valide a restauração de uma cópia. Nunca carregue os testes SQL no serviço real.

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
