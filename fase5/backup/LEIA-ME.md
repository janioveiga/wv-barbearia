# Cópia diária externa da WV

O fluxo `.github/workflows/copia-wv.yml` começa desligado. Exige um repositório privado, a versão do código da ramificação principal e os controles abaixo. A cópia sai do Supabase por conexão protegida com certificado verificado. O executor temporário do GitHub lê os dados em memória e envia o resultado do PostgreSQL diretamente ao GPG. O GitHub guarda o arquivo cifrado e uma soma de verificação por sete dias. A chave privada de recuperação permanece com o responsável.

## O que é recuperável

São exportados todos os dados, tabelas, funções e permissões dos esquemas `public` e `wv_interno` do projeto, inclusive os de outras unidades que compartilhem o banco. Use um projeto dedicado. Não são copiados as contas e sessões de autenticação, arquivos do Storage, segredos, configurações da plataforma ou funções externas. É necessário manter um plano separado para recuperar contas e vínculos com seus identificadores originais. A recuperação de toda a operação ainda depende disso.

O GitHub vê os dados durante a execução. Antes de usar dados reais, aprovar o fornecedor e o tratamento de dados segundo a LGPD, limitar o acesso de colaboradores e proteger o fluxo e a ramificação principal contra alterações indevidas. Quem puder editar um fluxo pode tentar acessar os segredos da automação. Não inserir credenciais no chat, no código ou no navegador do cliente.

## Preparação e custo

1. Verificar as cotas compartilhadas da conta e bloquear cobranças além do plano antes da ativação. Conforme a [documentação oficial do GitHub](https://docs.github.com/en/billing/concepts/product-billing/github-actions) consultada pela coordenação em 26/12/2026, GitHub Free informa 500 MB de armazenamento e crédito de US$ 12 para execução. Conferir a conta e a tabela vigente antes de usar. Não há garantia de gratuidade. Verificar também o tráfego de saída e os limites do Supabase. Se atingir o limite com cobranças bloqueadas, a execução ou o envio pode falhar. Sem bloqueio, o excedente pode gerar custo. Não ativar cobrança sem aprovação.
2. Cada execução dura no máximo dez minutos. O script rejeita arquivos acima de 32 MiB. Sete arquivos diários no limite ocupariam 224 MiB, fora arquivos auxiliares, reenvios, execuções manuais e possível atraso na expiração. A redução do prazo de retenção ou a migração para outro destino exige revisão e novo teste de recuperação. O arquivo PostgreSQL criptografado pode ser transferido sem descriptografá-lo.
3. Gerar em computador confiável uma chave GPG para criptografia, com senha forte e cópia protegida da chave privada em outro local. Registrar a impressão digital de 40 caracteres em maiúsculas. Exportar apenas a parte pública em texto com `gpg --armor --export IMPRESSAO`. Se a chave for perdida, os arquivos ficam inacessíveis.
4. Em **Settings → Secrets and variables → Actions** do repositório privado, cadastrar os segredos da tabela. Usar o painel de conexão do projeto. A porta é 5432, no banco postgres. A conexão direta pode depender de IPv6. Como alternativa, usar o endereço de sessão do pool compartilhado do Supabase. Não usar modo de transação. O executor precisa ter GPG e um pg_dump compatível com a versão do servidor. Não há instalação automática.

| Segredo | Conteúdo |
|---|---|
| WV_PGHOST | Nome do servidor, sem URL, porta ou senha |
| WV_PGUSER | postgres na conexão direta ou postgres.REFERENCIA na conexão de sessão |
| WV_PGPASSWORD | Senha de banco, com acesso privilegiado, exclusiva deste projeto |
| WV_CERTIFICADO | Certificado raiz em PEM para o endereço escolhido, validado com o provedor |
| WV_CHAVE_PUBLICA | Chave GPG pública exportada em texto |
| WV_IMPRESSAO | Impressão digital conferida separadamente |

5. Após autorização, cadastrar as variáveis `WV_BACKUP_REPOSITORIO` com `proprietário/repositório` e `WV_BACKUP_MODO` com `manual`. Usar **Actions → Cópia protegida da WV → Run workflow** em uma base piloto. Conferir o resultado e realizar a restauração. Só então alterar o modo para `diario`. A previsão de início é 06h17 UTC, normalmente 03h17 em São Paulo. O GitHub pode atrasar ou pular execuções. Remover a variável do modo desliga novas execuções.
6. Conferir a data da última cópia concluída, ativar notificações de falha e verificar a recuperação mensalmente. A operação pode perder as alterações desde o último arquivo válido. Uma falha por sete dias consecutivos pode deixar o projeto sem nenhum arquivo recente. O destino não protege contra exclusão por administradores da conta.

## Recuperar em ambiente isolado

1. Baixar o artefato de uma execução confiável e verificar a origem e a data. Abrir o pacote numa pasta protegida, fora do repositório, com espaço para o banco. Executar `sha256sum -c SHA256SUMS` para detectar corrupção. Essa soma sozinha não comprova a origem.
2. Usar `umask 077` e `gpg --output base.dump --decrypt wv.dump.gpg`. Interromper em caso de erro. Conferir a lista com `pg_restore --list base.dump > lista`. Preparar um banco descartável com os papéis originais, autenticação compatível e extensões necessárias, inclusive btree_gist. Nunca apontar para o banco ativo.
3. Revisar os privilégios padrão antes de restaurar. No teste local, os padrões de criação concederam acesso extra a anon e authenticated. O ensaio remove essas concessões antes da restauração. Conferir a propriedade de cada objeto e os acessos efetivos no destino escolhido. Se public já existir, retirar da lista apenas a entrada de criação desse esquema. Manter os registros de permissões.
4. Com a conexão segura do ambiente de recuperação configurada, executar `pg_restore --exit-on-error --single-transaction --use-list=lista --dbname=recuperado base.dump`. Validar clientes, agendamentos, escalas, caixa, usuários e restrições entre perfis e lojas. Restaurar contas e arquivos à parte. Apagar as cópias locais decifradas após a validação segundo a política de proteção de dados.

## Evidência local

Em 26/12/2026, `bash fase5/backup/teste.sh` passou com PostgreSQL 17 em contêiner sem rede e chave descartável RSA de 3072 bits. O teste rejeitou endereço e impressão digital inválidos, simulou falha de exportação, cifrou a cópia, decifrou e restaurou em outro banco local e comparou a exportação dos dois esquemas, inclusive permissões. A conexão externa foi substituída pelo transporte local. O YAML foi analisado localmente. A execução no GitHub, o certificado real, a publicação do arquivo e a restauração no Supabase continuam pendentes.
