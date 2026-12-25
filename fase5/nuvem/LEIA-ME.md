# WV · Piloto de turnos no Supabase

**Banco remoto ativo em São Paulo.** Em 25/12/2026, o projeto WV Barbearia recebeu as duas migrações em evidencias/supabase-remoto.json. As 12 tabelas têm proteção por linha. O ensaio com identidade simulada foi desfeito e não deixou registros. Primeira conta de proprietário vinculada e e-mail confirmado. Definição de senha pendente. O piloto é separado da demonstração com seletor de perfis. Só cobre acesso da equipe por e-mail e senha e leitura e gravação do próprio turno. Dados fictícios apenas.

## Fluxo

O servidor Node em 127.0.0.1 entrega a página, o endereço do projeto e a chave publicável. A página usa HTTPS para entrar no Supabase Auth. Mantém o código temporário de acesso somente na memória da aba e pede nova entrada ao expirar. A senha não é enviada ao servidor Node. Sair solicita o encerramento da sessão local e limpa a tela. Não há renovação automática, segundo fator ou recuperação de conta nesta etapa.

O banco identifica o perfil por auth.uid(), exige e-mail confirmado e exatamente um vínculo profissional. As funções públicas wv_meu_perfil, wv_turno e wv_salvar_turno permitem acessar somente o turno vinculado. A tabela guarda o último autor e a última data. Ainda falta um histórico completo e proteção contra duas edições simultâneas do mesmo turno. Este piloto restringe a consulta direta às tabelas inclusive para o dono. Clientes, despesas, pagamentos, catálogo, reservas e WhatsApp não estão ligados à nuvem.

## Estado de ativação

O projeto já existe. Não execute de novo a instalação. O conector não altera o cadastro público do Supabase Auth e o navegador compartilhado não iniciou. Em Authentication → Sign In / Providers, desative Allow new users to sign up e salve antes de convidar mais pessoas. O cadastro anônimo já está desativado e a confirmação de e-mail está habilitada. A API recusou acesso ao perfil sem login. O servidor neste ambiente pode ser iniciado em fase5/nuvem com `node --env-file=.env servidor.mjs`. A configuração fica fora do pacote por segurança.

## Referência para instalação em ambiente novo

1. Conferir custo zero na organização escolhida. Usar somente projeto novo de teste em São Paulo. Verificar que o banco está vazio. Desabilitar cadastro aberto e anônimo, exigir e-mail confirmado e manter somente public exposto na API de dados. Nunca expor wv_interno.
2. Na pasta fase5/nuvem, gerar o SQL com `bash preparar.sh > /tmp/wv-piloto.sql`. Conferir e executar uma vez em uma única transação no projeto vazio. Ele reúne as cinco migrações, as restrições do piloto e os ajustes de desempenho. Na nuvem a extensão btree_gist foi criada no esquema extensions. Não usar o envio automático das migrações isoladas, nem perfis-teste.sql, nem as cargas fictícias do servidor local. Para voltar atrás antes da confirmação, desfazer a transação. Em projeto preenchido, não reaplicar.
3. Com autorização para a conta, o administrador vincula um usuário de teste com e-mail já confirmado. Usar uma cópia de vincular-dono.sql e substituir apenas o valor nulo de conta pelo identificador desse usuário. O arquivo original recusa execução sem esse dado. Não compartilhar senha ou chave secreta.
4. Configurar SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY no ambiente do processo. Usar só a chave sb_publishable_ do projeto. Com Node 24, executar `node servidor.mjs` nesta pasta e abrir http://localhost:3000. Não publicar a porta. Entrar, gravar 19 minutos de preparo, sair, entrar em outra sessão, conferir a leitura e restaurar o valor inicial.
5. Antes de produção, revisar acessos e logs, exigir autenticação forte, testar migração e restauração externa, definir descarte de dados e eliminar os perfis simulados no aplicativo principal. Não há cópia automática entre o Docker e o Supabase.

## Evidências locais

- `bash teste-banco.sh` usa PostgreSQL 17 descartável com identidades fictícias. Verifica o SQL de instalação, permissões, isolamento, escrita e vínculo inicial.
- `node teste.mjs` usa Chromium com respostas simuladas em 360 e 1366 pixels. O teste não usa um servidor Supabase real.

## Custo e saída

Consulta de 25/12/2026 à [tabela oficial](https://supabase.com/pricing). O Free anuncia banco de 500 MB, 5 GB de tráfego de saída e 50 mil usuários ativos mensais. O Pro começa em US$ 25 por mês, acima do teto de R$ 50. Não há contratação aprovada. [Baixa atividade por sete dias pode levar a pausa](https://supabase.com/docs/guides/platform/going-into-prod). [Ao esgotar o espaço, a escrita pode ser bloqueada](https://supabase.com/docs/guides/platform/database-size). Acompanhar o consumo no painel e interromper a expansão antes do limite. Para migrar, exportar com pg_dump, restaurar no PostgreSQL de destino e tratar as identidades do Auth separadamente. A restauração testada até agora foi local.

## Primeiro acesso privado

O botão Criar ou redefinir senha inicia a recuperação no navegador do titular em http://localhost:3000/. Use o mesmo navegador para abrir a mensagem. O piloto usa PKCE, remove o código do endereço e confere e-mail e vínculo antes da alteração. O verificador e um resumo do e-mail são mantidos no armazenamento local por até 15 minutos com a página aberta, ou descartados na próxima abertura se vencidos. Senhas e sessões não são gravadas pelo aplicativo em armazenamento persistente. O retorno exige novo login após a troca.

Execute `python3 pacote.py` para gerar WV-Acesso.zip com os dados públicos do navegador. Ver ACESSO.txt. O roteiro `node teste-senha.mjs` simula as respostas do provedor. A entrega do link de recuperação e a alteração real permanecem sem validação.
