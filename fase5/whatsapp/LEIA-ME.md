# Assistente da equipe da WV

Piloto da [WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview). Nenhuma mensagem foi enviada à Meta durante o desenvolvimento deste módulo. O envio permanece desligado. Não use números ou clientes reais antes de concluir a validação de identidade, consentimento e orçamento.

## O que o barbeiro pode pedir

| Mensagem | Resposta |
| --- | --- |
| O João das 15h faltou | Mostra primeiro nome, horário e preço. Só muda a reserva depois do toque em Confirmar. |
| Concluir às 15h30 | Oferece Recebi tudo, Ainda não recebi e Cancelar. |
| Novo cliente Ana, (38) 99999-0123 | Pede confirmação pelo nome e final do telefone antes de cadastrar. Aceita e-mail no lugar do número. |
| Cancelar | Descarta o botão pendente, sem cancelar o agendamento. |
| Métricas de hoje ou Métricas de ontem | Mostra atendimentos, faltas, cancelamentos, faturamento, recebimentos referentes aos serviços do dia e ticket médio daquele profissional. |

Faturamento soma serviços concluídos. Recebimentos são os valores pagos desses serviços, independentemente do dia do pagamento. Marcar uma falta em uma reserva aberta retira sua previsão de receita. Para corrigir serviços previamente concluídos, use o painel. Não há devolução de dinheiro pelo WhatsApp.

O sistema usa o horário de São Paulo. Só permite alterar reservas do próprio profissional, no dia da conversa e após o horário marcado. Aceita horário com minutos, como 15:30. Uma dúvida sobre horário ou homônimos impede a alteração. Um comando novo com confirmação substitui o botão anterior. O botão Desfazer de uma alteração recém-confirmada vale até cinco minutos, no mesmo dia. Uma edição posterior no aplicativo impede a reversão. Ao trocar de dia ou reiniciar o processo, abra o painel para conferir a agenda.

## Teste local

Na raiz do projeto execute `node --test fase5/whatsapp/teste.mjs`. O teste utiliza somente a rede local, mensagens fictícias, um banco simulado e respostas simuladas do envio. A execução não exige contas, chaves ou instalação de pacotes. O comando `node fase5/whatsapp/iniciar.mjs` deve encerrar com a indicação de integração desligada enquanto não houver autorização.

## Preparação para um piloto autorizado

1. Confirmar a propriedade e o vínculo de cada número pessoal de profissional. O cadastro no banco precisa ser validado por responsável autorizado. O canal é exclusivo da equipe. O servidor aceita apenas remetentes com DDI 55 e não usa texto da mensagem para determinar a identidade.
2. Configurar o adaptador de banco em ambiente seguro com os dados de acesso restritos ao servidor. Nunca compartilhar tokens, códigos de verificação ou chaves no chat, navegador ou repositório.
3. Usar um número de testes da Meta e configurar os segredos e identificadores da tabela abaixo. Confirmar tarifa comercial e limite de gasto antes de qualquer ativação. O piloto ainda não calcula consumo mensal nem bloqueia cobranças.
4. Em servidor protegido, encaminhar por HTTPS somente `GET /webhook` e `POST /webhook` ao processo local. Não registrar parâmetros da URL de verificação, corpo das solicitações ou cabeçalhos de autorização. Preservar o corpo original para verificar a assinatura. Definir limite de requisições e tempo no servidor de entrada.
5. Somente após autorização, ativar o processo e assinar o evento `messages` da conta empresarial. Testar confirmação, revogação, novo envio, falha da rede e perda de acesso com dados fictícios. Para desativar, parar o processo e remover a variável de ativação.

| Variável de ambiente | Uso |
| --- | --- |
| SUPABASE_URL | Endereço HTTPS do projeto da WV. |
| WV_SUPABASE_SECRET_KEY | Chave privada do processo servidor. Nunca colocar no painel, aplicativo ou repositório. |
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

Uma única instância mantém as confirmações em memória. Se a resposta ao barbeiro falhar depois da alteração, é preciso consultar o aplicativo para conferir o resultado. O protocolo ainda precisa de uma fila durável com processamento assíncrono para produção, rastreio de falhas de entrega e limites de custo e consumo. A resposta da API de envio representa aceite pela plataforma, sem comprovar entrega ao telefone.

Ainda faltam validação com a Meta, cadastro e confirmação de posse do telefone pelo aplicativo, lembretes consentidos, avisos de mudança e resumos automáticos. O módulo não contrata intermediário ou inteligência artificial paga.

## Ligação com o banco

O arquivo `banco.sql` ainda não foi aplicado ao Supabase. Ele cria uma lista privada de números e uma função reservada ao servidor. Conferir a posse e o vínculo com um profissional antes de inserir o telefone com DDI e DDD, apenas dígitos, em `wv_interno.numeros_equipe`. Remover a autorização ao trocar o número. O código confere o vínculo ativo a cada operação. A confirmação guarda os dados do novo cliente em memória por até cinco minutos. O cadastro não cria uma conta nem autoriza lembretes.

O identificador do evento de mudança de reserva é resumido no banco. O desfazer exige a mesma versão, o mesmo profissional e a última alteração feita pelo assistente nos cinco minutos anteriores. Para repetir o teste local, execute `node fase5/whatsapp/teste-integracao.mjs` na raiz. O PostgreSQL é real e temporário, o transporte HTTP é simulado. O teste usa apenas dados fictícios. A chave administrativa do Supabase tem acesso amplo. Antes da produção, isolar o processo e avaliar uma credencial restrita à função.
