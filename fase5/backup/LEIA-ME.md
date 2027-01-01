# Cópia diária externa da WV

A automação diária fica fora deste repositório público. Não publique cópias, chaves nem configurações de acesso. O fluxo descrito a seguir é uma opção para um ambiente privado separado e permanece desligado. Exige um repositório privado, a versão do código da ramificação principal e os controles abaixo. A cópia sai do Supabase por conexão protegida com certificado verificado. O executor temporário do GitHub lê os dados em memória e envia o resultado do PostgreSQL diretamente ao GPG. O GitHub guarda o arquivo cifrado e uma soma de verificação por sete dias. A chave privada de recuperação permanece com o responsável.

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

## Conferência de recuperação do piloto

A cópia de dados da aplicação não basta para restabelecer o acesso. Em uma instalação isolada do piloto, depois de recuperar as identidades originais por um processo autorizado e separado, execute com acesso administrativo de leitura e conexão já configurada para o destino de recuperação

    psql -X -v ON_ERROR_STOP=1 -f fase5/backup/lista-descarte.sql \
      -c "\copy pg_temp.wv_descartes from 'descartes.csv' with csv" \
      -c "set wv.total_descartes='TOTAL_CONFERIDO'" \
      -f fase5/backup/conferir-recuperacao.sql

Na versão 07, substitua TOTAL_CONFERIDO pelo número de fichas retiradas segundo o controle externo independente. Use o caminho privado do CSV, sem cabeçalho, com loja, ficha e protocolo de exclusão, nessa ordem. Não grave o arquivo no projeto. A sessão requer permissão para criar tabela temporária. Lista vazia e total zero só são válidos quando não houve descartes, após conferência independente. O teste não prova a autenticidade da lista nem do total. Se a lista não for confiável, não prossiga.

Se uma ficha voltar em uma cópia antiga, valide a decisão com o responsável e recupere o protocolo aprovado do registro externo, inclusive se a cópia for anterior ao pedido. Reaplique individualmente a retirada na base isolada conforme [Privacidade](../nuvem/PRIVACIDADE.md). Revise divergências de protocolos, reservas pendentes e fichas inexistentes sem fabricar registros para passar na verificação. Repita o teste completo em uma sessão nova antes de liberar o serviço.

O arquivo abre uma transação de leitura, informa problemas sem imprimir contatos e não altera contas. Saída com erro interrompe a conferência. Não reabra o acesso até investigar cada problema. Nunca associe contas automaticamente por nome ou apenas por e-mail. A equipe deve recuperar ou cadastrar o segundo fator por um fluxo seguro.

A conferência procura unidades sem dono único, mais de três profissionais, vínculos ambíguos, identidades ausentes, confirmações pendentes, ausência de segundo fator verificado e permissões indevidas nas tabelas essenciais. Clientes ainda sem conta e profissionais já desvinculados são permitidos. Uma conferência bem-sucedida não substitui a validação dos titulares e testes reais de login.

Para repetir o ensaio local, execute `bash fase5/backup/teste.sh` com Python 3, Docker, GPG e a imagem postgres:17-alpine disponíveis. As chaves são temporárias. O teste cria uma cópia cifrada, restaura em outro banco, compara as estruturas, reproduz falhas de acesso e verifica perfis com identidades fictícias. Não se conecta ao Supabase ou ao GitHub.

## Conferência adicional do Piloto 06

A conferência de restauração pressupõe também a auditoria, a consulta de vagas, a edição de contatos e os pedidos de privacidade. Uma cópia anterior à versão 06 precisa ser restaurada primeiro em ambiente isolado e atualizada de acordo com a versão de origem. Verifique as dez trilhas de auditoria, os protocolos e o isolamento por perfil antes da liberação. O ensaio automatizado recusa também uma trilha desativada.

No ambiente privado, após gravar a cópia, baixe o resultado da mesma execução e compare o arquivo e a soma com a origem antes de considerar a entrega concluída. Se a comparação falhar, preserve a última cópia verificada, investigue o motivo e repita o envio. Esta comparação não comprova que o banco pode ser restaurado. Repita o ensaio completo em ambiente separado e confirme os acessos com contas de teste. Registre o horário da última cópia válida e o tempo de recuperação sem anotar dados pessoais.

## Estimativa de execução em 30/12/2026

A [tabela do GitHub Free](https://docs.github.com/en/billing/concepts/product-billing/github-actions) informa 500 MB compartilhados entre artefatos e Packages e US$ 12 de execução por ciclo. O [Linux padrão de dois núcleos](https://docs.github.com/en/billing/reference/actions-runner-pricing) custa US$ 0,006 por minuto. Uma execução diária de até dez minutos em 31 dias representa até 310 minutos ou US$ 1,86 de consumo equivalente, antes de outras execuções. Sete arquivos de até 32 MiB ocupam até 224 MiB, fora sobreposição de expiração e auxiliares. Isto não é medição da conta. Conferir tráfego do Supabase separadamente. Sem forma de pagamento válida, ao esgotar a franquia de execução o GitHub bloqueia o uso adicional. Com pagamento cadastrado pode haver cobrança. Não ativar sem conferir orçamento com bloqueio e autorizações. A migração de destino exige transferir apenas as cópias cifradas com seus manifestos e testar a restauração antes de desativar a origem.

## Piloto 08 • Conferência do arquivo

A exportação usa Python 3 para conferir se o início do arquivo é compatível com o formato personalizado do PostgreSQL e se há pelo menos 512 bytes antes de aceitar a gravação. O fluxo segue direto para a criptografia. Um banco incompleto ainda pode passar nessa verificação inicial. Para validar o conteúdo é preciso restaurar a cópia.

O ensaio local empacota o arquivo cifrado e o manifesto em ZIP e restaura o que foi extraído em outra pasta. O teste não acessa o GitHub. No destino privado, use uma pasta nova para a devolução. A conferência deve rejeitar a própria origem, links, arquivos inesperados, ausência de qualquer um dos dois arquivos ou diferenças em relação à origem. Não use uma pasta compartilhada com outros dados.

## Conferir disponibilidade antes de depender da cópia

O repositório privado de recuperação está preparado. A rotina de cópia continua fora do diretório de execução. A consulta manual de disponibilidade fica apenas no repositório privado. Ela utiliza informações do GitHub sobre a execução e o arquivo, sem baixar o banco. A ausência de uma execução agendada válida não pode ser compensada por um ensaio manual.

Confira a última tentativa, o horário da última cópia que ainda consta como disponível e o resultado do último ensaio de recuperação. São três informações diferentes. A consulta considera uma cópia atrasada após 26 horas da criação do arquivo. Esse limite dá duas horas de tolerância ao horário diário previsto. Não há garantia de disponibilidade durante esse intervalo. Se a última tentativa falhar, preserve a última cópia válida e investigue antes da expiração. Se a consulta for inconclusiva, confira as permissões e a conexão.

## Piloto 10 • Conferência financeira

O ensaio local agora mantém um serviço pago e outro ainda a receber, além de falta, cancelamento e despesa. Rode `bash fase5/backup/teste.sh` na raiz. O teste falha se houver divergência entre os estados ou valores esperados e o banco restaurado. O valor faturado considera os dois serviços concluídos. O caixa considera o único recebimento e a despesa.

O ensaio externo pontual de 30/12/2026 usou apenas dados fictícios. A passagem por tabelas temporárias comprovou a integridade do transporte e permitiu comparar a amostra financeira no Supabase. O arquivo não foi guardado para recuperação futura. O banco completo foi restaurado em PostgreSQL local. Não use o editor SQL para transportar dados reais, pois consultas podem constar de registros operacionais. Uma validação de produção ainda exige destino privado durável, restauração integral em ambiente isolado e verificação de autenticação.

## WhatsApp após uma restauração

Mantenha o receptor, o remetente e o painel desconectados da base restaurada. Uma cópia pode anteceder a revogação de um acesso ou consentimento. A conferência bloqueia a liberação se encontrar números da equipe, desafios pendentes, aceites antigos, cota administrativa positiva ou funções de servidor acessíveis ao público. A conferência apenas verifica, sem apagar dados.

Na cópia isolada, após autorização, invalide os vínculos e códigos restaurados, retire os aceites antigos e zere a quantidade mensal administrativa. Preserve o histórico de tentativas e reconcilie o consumo posterior à cópia com o provedor. Corrija permissões, repita a conferência completa e só depois reabra o painel para novos vínculos e consentimentos. Mantenha envios pausados até validar o saldo e obter autorização.

## Recuperação do piloto privado

Na mesma sessão de conferência, antes de executar conferir-recuperacao.sql, use `set wv.modo_vagas='privado';` se a unidade ainda não liberou horários para visitantes. Nessa configuração uma permissão de consulta anônima impede a aprovação. O modo padrão continua conferindo a configuração com vagas públicas. Não habilite o acesso anônimo apenas para passar no teste.

No banco isolado de destino confira também os privilégios padrão de execução de funções para anon e authenticated antes da restauração. Concessões herdadas do destino podem liberar rotinas restritas. Compare os privilégios efetivos após restaurar. Não altere os privilégios do projeto em uso para executar o ensaio.

### Ensaio técnico de uma cópia recebida

Em uma máquina privada com Linux, Docker, imagem local postgres:17-alpine, OpenSSL e GnuPG com a chave privada disponível, execute na raiz do projeto

```bash
bash fase5/backup/ensaiar.sh /pasta/extraida "$SHA256_CONFERIDO"
```

Obtenha os 64 caracteres hexadecimais minúsculos do arquivo criptografado por um canal independente e confiável. Nunca use o próprio manifesto recebido como única prova de origem. A cópia não tem assinatura digital. Restaure somente arquivos de origem conhecida. Não envie chaves, cópias ou dados de equipe pelo chat.

A pasta deve conter wv.dump.gpg de até 32 MiB e SHA256SUMS. O ensaio usa uma instância temporária sem rede, com armazenamento em memória. Confira a remoção da instância se a máquina desligar durante o teste. O resultado confirma a leitura da cópia e verificações técnicas. As contas de acesso são recuperadas separadamente. O ensaio não agenda cópias diárias nem autoriza reabrir o serviço.

### Antes de reabrir a unidade

1. Mantenha o destino isolado. Confira as contas recuperadas e o autenticador verificado de cada integrante. Reconcilie os pedidos de exclusão com lista-descarte.sql e wv.total_descartes.
2. Na mesma sessão administrativa, para o piloto privado, defina o modo privado acima e execute lista-equipe.sql. Preencha a tabela temporária wv_equipe_aprovada com unidade, profissional, conta e indicação de dono, usando a relação atual autorizada pelo titular, guardada separadamente. Nunca copie essa lista da base restaurada.
3. Execute conferir-recuperacao.sql com interrupção em caso de erro. Divergências na equipe e convites antigos ainda utilizáveis precisam ser resolvidos antes de prosseguir. Revogue convites na cópia isolada sob autorização e emita novos somente após validar os destinatários. Repita a conferência desde o início e teste o acesso de cada perfil.
