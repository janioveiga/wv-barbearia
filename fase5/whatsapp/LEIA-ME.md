# Assistente da equipe da WV

Piloto da [WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview). Nenhuma mensagem foi enviada à Meta durante o desenvolvimento deste módulo. O envio permanece desligado. Não use números ou clientes reais antes de concluir a validação de identidade, consentimento e orçamento.

## Vincular um número no piloto

Em **Ajustes → Meu WhatsApp**, escolha **Vincular número**, informe o telefone pessoal com DDD e gere o código. Envie a mensagem exibida no painel, por exemplo `Vincular 12345678`, desse mesmo número para o WhatsApp oficial da barbearia. Não compartilhe o código. Toque em **Verificar vínculo**. O painel mostra apenas os quatro últimos dígitos quando o vínculo está ativo.

A conta precisa pertencer à equipe e ter concluído o segundo fator. Cada código vale por cinco minutos e pode ser usado uma vez. Cinco tentativas incorretas invalidam o código. Há um intervalo mínimo de um minuto entre emissões. Sem correspondência exata do remetente, o assistente não responde. Não removemos nem acrescentamos automaticamente o nono dígito. Valide o formato enviado pela Meta ao testar com um número brasileiro.

Para trocar ou perder acesso ao aparelho, selecione **Desvincular** e confirme no aplicativo. Remover ou substituir a conta do profissional também cancela o vínculo e o código pendente. Uma nova autorização não aceita botões de uma autorização anterior. Uma mensagem já enviada ao celular não pode ser retirada por essa ação. A auditoria registra o profissional e a operação sem o telefone ou o código. A confirmação pelo servidor pode não ter um autor de sessão.

## O que o barbeiro pode pedir

| Mensagem | Resposta |
| --- | --- |
| O João das 15h faltou | Mostra primeiro nome, horário e preço. Só muda a reserva depois do toque em Confirmar. |
| Concluir às 15h30 | Oferece Recebi tudo, Ainda não recebi e Cancelar. |
| Novo cliente Ana, (38) 99999-0123 | Pede confirmação pelo nome e final do telefone antes de cadastrar. Aceita e-mail no lugar do número. |
| Cancelar | Descarta o botão pendente, sem cancelar o agendamento. |
| Métricas de hoje, de ontem, da semana, do mês ou de 15/03/2026 | Mostra atendimentos, faltas, cancelamentos, faturamento, recebimentos referentes aos serviços do dia e ticket médio daquele profissional. |

Faturamento soma serviços concluídos. Recebimentos são os valores pagos desses serviços, independentemente do dia do pagamento. Marcar uma falta em uma reserva aberta retira sua previsão de receita. Para corrigir serviços previamente concluídos, use o painel. Não há devolução de dinheiro pelo WhatsApp.

O sistema usa o horário de São Paulo. Só permite alterar reservas do próprio profissional, no dia da conversa e após o horário marcado. Aceita horário com minutos, como 15:30. Uma dúvida sobre horário ou homônimos impede a alteração. Um comando novo com confirmação substitui o botão anterior. O botão Desfazer de uma alteração recém-confirmada vale até cinco minutos, no mesmo dia. Uma edição posterior no aplicativo impede a reversão. Ao trocar de dia ou reiniciar o processo, abra o painel para conferir a agenda.

## Teste local

Na raiz do projeto execute `node --test fase5/whatsapp/teste.mjs`. O teste utiliza somente a rede local, mensagens fictícias, um banco simulado e respostas simuladas do envio. A execução não exige contas, chaves ou instalação de pacotes. O comando `node fase5/whatsapp/iniciar.mjs` deve encerrar com a indicação de integração desligada enquanto não houver autorização.

## Preparação para um piloto autorizado

1. Confirmar a propriedade e o vínculo de cada número pessoal de profissional. O cadastro no banco precisa ser validado por responsável autorizado. O canal é exclusivo da equipe. O servidor aceita apenas remetentes com DDI 55 e não usa texto da mensagem para determinar a identidade.
2. Configurar o adaptador de banco em ambiente seguro com os dados de acesso restritos ao servidor. Nunca compartilhar tokens, códigos de verificação ou chaves no chat, navegador ou repositório.
3. Usar um número de testes da Meta e configurar os segredos e identificadores da tabela abaixo. Confirmar tarifa comercial e limite de gasto antes de qualquer ativação. O teto estimado só controla os avisos iniciados pelo sistema.
4. Em servidor protegido, encaminhar por HTTPS somente `GET /webhook` e `POST /webhook` ao processo local. Não registrar parâmetros da URL de verificação, corpo das solicitações ou cabeçalhos de autorização. Preservar o corpo original para verificar a assinatura. Definir limite de requisições e tempo no servidor de entrada.
5. Somente após autorização, ativar o processo e assinar o evento `messages` da conta empresarial. Testar confirmação, revogação, novo envio, falha da rede e perda de acesso com dados fictícios. Para desativar, parar o processo e remover a variável de ativação.

| Variável de ambiente | Uso |
| --- | --- |
| SUPABASE_URL | Endereço HTTPS do projeto da WV. |
| WV_SUPABASE_SECRET_KEY | Chave privada do processo servidor. Nunca colocar no painel, aplicativo ou repositório. |
| WV_VINCULO_WHATSAPP | Defina como `sim` no servidor do painel e no receptor para habilitar o vínculo. O envio de avisos continua separado. |
| WV_WHATSAPP_ATIVO | Exige o valor `sim` para iniciar. |
| WV_WHATSAPP_PORTA | Porta local, por padrão 4184 em 127.0.0.1. |
| WV_META_WABA_ID | Identificador da conta empresarial da WV. |
| WV_META_PHONE_ID | Identificador do número comercial cadastrado na Meta. |
| WV_META_VERIFY_TOKEN | Segredo aleatório criado para o desafio inicial. |
| WV_META_APP_SECRET | Segredo do aplicativo da Meta, usado para validar cada aviso recebido. |
| WV_META_TOKEN | Token de envio do servidor, com a menor permissão necessária. |
| WV_META_GRAPH_VERSION | Versão da Graph API suportada na conta no momento da ativação. |

O receptor confere a assinatura HMAC-SHA256 sobre os bytes originais, a conta, o número de destino e o horário. Descarta mensagens com diferença superior a cinco minutos do relógio do servidor. O banco autoriza cada consulta e alteração. O receptor guarda por tempo limitado os identificadores dos eventos já tratados. O endereço de envio é fixo na Graph API oficial. Veja [eventos](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview), [mensagens](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages) e [preços](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing).

## Limites da versão

Use uma instância para o cadastro de clientes, que mantém o contato temporariamente em memória. Se a resposta ao barbeiro falhar depois da alteração, é preciso consultar o aplicativo para conferir o resultado. O protocolo ainda precisa de uma fila durável com processamento assíncrono para produção e conciliação com a fatura real. A resposta da API de envio representa aceite pela plataforma, sem comprovar entrega ao telefone.

Ainda faltam validação com a Meta e testes reais dos lembretes consentidos, dos avisos de mudança e dos resumos automáticos. O módulo não contrata intermediário ou inteligência artificial paga.

## Ligação com o banco

No banco de testes isolado atualizado conforme PILOTO-WV.md, confira as migrações de equipe e auditoria. Aplique a versão atual de `fase5/whatsapp/banco.sql` em transação e depois `fase5/whatsapp/vinculo.sql`, que tem transação própria. Há outro arquivo chamado vinculo.sql na pasta nuvem para convites de clientes. Não substitua um pelo outro. Atualize o receptor e o painel juntos. Um receptor antigo não inclui a identificação da autorização nas gravações.

A configuração opcional do painel não remove permissões do banco. Antes de habilitar, revise números antigos cadastrados manualmente e os acessos da equipe. Após restaurar uma cópia, mantenha o receptor desligado até reconciliar revogações e conferir novamente a posse dos números. O cadastro de cliente por mensagem não cria conta nem autoriza lembretes.

O identificador do evento de mudança de reserva é resumido no banco. O desfazer exige a mesma versão, o mesmo profissional e a última alteração feita pelo assistente nos cinco minutos anteriores. Para repetir o teste local, execute `node fase5/whatsapp/teste-integracao.mjs` na raiz. O PostgreSQL é real e temporário, o transporte HTTP é simulado. O teste usa apenas dados fictícios. A chave administrativa do Supabase tem acesso amplo. Antes da produção, isolar o processo e avaliar uma credencial restrita à função.

## Piloto 12 • Preferências e controle do dono

Em base isolada, depois de autoatendimento.sql e profissionais.sql da nuvem, aplique os arquivos desta pasta na ordem banco.sql, vinculo.sql e avisos.sql. Para atualizar o Piloto 11 com vínculo já instalado, teste primeiro em cópia e reaplique banco.sql e avisos.sql em transação. Pare o envio durante a atualização. O novo remetente recusa avisos sem custo reservado.

No painel conectado, defina apenas `WV_PREFERENCIAS_WHATSAPP=sim` para testar as preferências. Isso permite salvar horários, resumo e avisos de alterações. O cliente precisa de telefone confirmado e pode retirar o aceite de lembretes. A equipe precisa vincular o número para receber mensagens. Consultas de métricas usam o horário de São Paulo, semana a partir de segunda e mês até hoje. Datas sem ano usam o ano corrente. Só são retornados os totais do profissional.

O dono com segundo fator pode configurar até R$ 50 mensais e um valor máximo por tentativa, em reais. Antes de ativar, confira a [tarifa oficial](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/) para o destino e a categoria aprovados. Arredonde para cima considerando câmbio e encargos. Sem preço seguro, deixe em zero. A quantidade mensal administrativa em `wv_interno.limites_avisos.mensal` também começa em zero e o painel não pode aumentá-la. Vale o menor limite.

Para estimar 26 dias, multiplique 26 pela média diária de lembretes consentidos, avisos à equipe, resumos e alterações somados. Multiplique o resultado pelo valor máximo por aviso. A cada tentativa o banco reserva esse valor, inclusive se houver falha. Trocar a tarifa afeta só novas reservas. Um registro do mês sem valor pausa o envio. A reserva não inclui respostas aos comandos e não garante o total da fatura da Meta.

Após autorização separada, o remetente exige `WV_WHATSAPP_ATIVO=sim`, `WV_AVISOS_ATIVOS=sim` e quatro modelos aprovados em pt_BR. Use WV_MODELO_CLIENTE e WV_MODELO_BARBEIRO com data e hora, WV_MODELO_RESUMO com data, quantidade e hora e WV_MODELO_ALTERACAO com tipo de mudança, data e hora.

No receptor, `WV_RECIBOS_WHATSAPP=sim` permite processar [confirmações da Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/status/). Cada aviso leva um identificador aleatório em biz_opaque_callback_data. O recibo associa estado e identificador sem gravar o corpo da notificação. Leitura conta como entrega. Um recibo repetido ou atrasado não desfaz uma entrega nem altera a reserva. A ausência de recibo não confirma falha. Ainda é necessário validar com a Meta em ambiente autorizado.

## Piloto 13 • Confirmar após reinício

Pare o receptor e atualize banco.sql em transação na cópia isolada do Piloto 12 antes de trocar o processo. O receptor usa o banco para recuperar botões de falta, conclusão e desfazer. Um pedido substitui o anterior. O prazo é de cinco minutos ou até a virada do dia de São Paulo, o que vier primeiro. A reserva precisa continuar na mesma versão. O banco entrega a escolha uma única vez, mesmo com dois processos concorrentes.

A tabela interna conserva no máximo um pedido por profissional. Guarda identificadores, ações, opções de pagamento, data e validade. Não guarda a conversa, o nome, o telefone ou o e-mail. O vencimento impede o uso. A linha é retirada no consumo, cancelamento, próximo processamento de botões ou revogação do vínculo. Para cadastrar um cliente após reinício, repita o pedido, pois os dados de contato ainda não confirmados ficam só na memória.

## Piloto 14 • Confirmar e salvar juntos

Pare o receptor e valide a restauração em cópia de teste. Aplique banco.sql em transação e atualize o receptor e o adaptador juntos. As ações antigas de escolher e alterar diretamente deixam de funcionar com esta versão. Para reverter, pare o receptor e restaure o código e as funções do Piloto 13 em conjunto. Preserve os registros e a coluna adicional de comprovante.

Na agenda o banco agora verifica o botão, aplica a alteração e prepara o desfazer na mesma transação. Uma falha de gravação reverte as etapas juntas. Quando o mesmo evento chega de novo após a perda de uma resposta, o banco pode recuperar o resultado por cinco minutos para o mesmo vínculo, botão e versão atual. O reenvio não aumenta o prazo nem substitui um pedido posterior. Se houver dúvida sobre a entrega da resposta, confira a agenda antes de tentar novamente.

O cadastro com contato temporário e o envio de mensagens são processos separados. Ainda falta uma fila durável para processar as mensagens durante indisponibilidades. Os testes locais não comprovam a entrega pela Meta.

## Piloto 15 • Respostas de reservas pendentes

Com o receptor parado, valide banco.sql em transação na cópia de teste e atualize o código junto. A fila é opcional e exige WV_FILA_RESPOSTAS=sim no receptor autorizado. Se o banco ainda estiver na versão anterior, deixe a fila desligada. Antes de reverter, pause novas solicitações e confira respostas pendentes. Não exclua registros de agenda.

O banco grava na mesma operação a mudança de reserva e a referência da resposta. A fila não copia conversa, telefone ou nome. O receptor tenta retirar as respostas assim que o banco confirma a operação, ao iniciar e a cada minuto, até dez por ciclo. Esse intervalo gera aproximadamente 43.200 consultas de verificação em 30 dias contínuos, além das consultas por atividade. Considere o consumo do banco antes de ativar.

A fila reconfere o vínculo, a conta, a versão da reserva e o dia local. A validade é de até cinco minutos. A revogação apaga as referências. A limpeza de vencidas ocorre na próxima retirada. A resposta começa pendente, passa a incerta na retirada e vira aceita se a Meta reconhecer o pedido e o banco registrar o retorno. Aceite não prova entrega. Se houver interrupção depois da retirada, o envio pode ficar incerto. Confira a agenda e não repita automaticamente. Uma interrupção anterior à retirada permite recuperar o item no reinício.

O módulo não armazena solicitações recebidas durante uma queda do banco, nem coloca consultas, cadastro ou mensagens de texto na fila. Testes usaram apenas PostgreSQL local e transporte simulado. Repita com node --test fase5/whatsapp/teste-respostas.mjs e node fase5/whatsapp/teste-integracao.mjs.
