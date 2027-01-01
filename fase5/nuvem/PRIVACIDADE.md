# Privacidade da WV Barbearia

**Minuta para o piloto com dados fictícios.** Os prazos abaixo são propostas operacionais. O responsável precisa aprovar as finalidades, bases legais, fornecedores e prazos, preencher os campos entre colchetes, testar o atendimento e divulgar a versão aprovada antes de coletar dados reais. Este documento não ativa exclusão automática nem certifica conformidade.

## Aviso para clientes e profissionais

Quem decide como usar seus dados é **[nome empresarial da barbearia, identificação e endereço]**. Para falar com **[responsável por privacidade ou encarregado, quando aplicável]**, use **[canal privado verificado]** ou procure o responsável na loja. Versão **[número e data]**.

No piloto privado, a consulta de horários sem login está fechada. Para reservar, usamos seu nome, contato, identificação da conta, profissional, serviço, horário e histórico de atendimento. A equipe também pode abrir uma ficha com nome e telefone ou e-mail. Registramos valores e recebimentos presenciais. Não pedimos os dados do cartão. Não envie senhas, códigos de acesso ou informações de saúde à equipe.

Usamos esses registros para manter a agenda, conferir pagamentos e acompanhar o funcionamento da barbearia. A equipe usa contas individuais. Guardamos vínculos, turnos, alterações e dados de segurança para administrar acessos e investigar erros. Os profissionais podem consultar seus próprios indicadores e o dono acompanha a equipe. Evitamos registrar informações pessoais nos campos de texto livre.

Os lembretes pelo WhatsApp são opcionais. Quando disponíveis, você pode ativá-los ou desativá-los em **Lembretes pelo WhatsApp**. Recusar ou retirar a autorização não impede a reserva. No piloto, o envio está desligado.

O pessoal autorizado da unidade e os prestadores contratados para autenticação, hospedagem, mensagens e recuperação podem tratar os dados necessários à sua função. **[Informar fornecedores efetivos, países de tratamento, finalidade e garantias de eventuais transferências internacionais.]** Não envie a exportação de Feedback para um assistente externo sem análise e autorização específicas. Mesmo um arquivo sem nome pode revelar quem fez uma reserva.

Você pode pedir gratuitamente confirmação de uso, acesso, correção, informações sobre compartilhamento, portabilidade quando aplicável e revisão de decisões exclusivamente automatizadas que afetem seus interesses. Também pode retirar consentimento, se opor ao uso irregular, pedir bloqueio ou anonimização de dados excessivos e solicitar exclusão nos casos previstos em lei. Se precisarmos conservar algo, explicaremos o motivo e o prazo. Você pode recorrer à Autoridade Nacional de Proteção de Dados e aos órgãos de defesa do consumidor.

Se sua conta já está vinculada à ficha, abra **Meus dados → Privacidade**. Escolha acesso, correção, exclusão, portabilidade, revogação, oposição, informações ou bloqueio. Guarde o número de protocolo. A solicitação de exclusão abre um pedido de análise e não apaga dados automaticamente. Para pedidos sem conta ou para complementar informações, procure o canal privado da loja. O protocolo por si só não autoriza acesso aos dados.

## Regras internas propostas

Cada unidade deve identificar seu controlador e registrar quem opera o sistema em seu nome. O fornecedor do software só deve seguir instruções documentadas nos tratamentos em que for operador. O dono designa um titular e um substituto para receber solicitações, revisar permissões e fiscalizar o descarte.

| Finalidade e dados mínimos | Base a validar | Prazo proposto e ação |
|---|---|---|
| Reservar e prestar o serviço, ficha e agenda | Contrato ou providência solicitada pelo cliente | Revisar após 12 meses sem atividade e sem compromisso futuro. Excluir contatos sem uso e anonimizar o histórico quando possível. |
| Escala, vínculo e conta de trabalho | Contrato e obrigações aplicáveis | Revogar acesso na saída. Revisar o vínculo em até 30 dias e separar registros que precisem ser mantidos. |
| Valores, recebimentos e documentos fiscais | Contrato e obrigação legal específica | Definir com a contabilidade o prazo por documento e evento inicial antes do uso real. Separar comprovantes da ficha e apagar ao fim do prazo. |
| Indicadores de atendimento | Preferir totais anônimos. Documentar necessidade e equilíbrio se usar legítimo interesse com dados pessoais. | Apurar apenas o necessário. Revisar mensalmente dados identificáveis e evitar grupos pequenos que permitam reidentificação. |
| Telefone e preferência de lembretes | Consentimento específico | Interromper ao retirar a autorização e cancelar envios pendentes. Guardar só a prova mínima pelo prazo justificado. |
| Segurança, alterações e protocolos de direitos | Obrigação aplicável, exercício regular de direitos ou interesse legítimo documentado, conforme a finalidade | Revisar em 180 dias. Remover o que não for necessário e documentar exceções com nova data de revisão. |
| Arquivos de atendimento e exportações temporárias | Mesma finalidade autorizada que originou o arquivo | Apagar após entrega confirmada ou em até 7 dias, o que vier primeiro. |
| Cópias cifradas da aplicação | Continuidade das finalidades originais | No fluxo externo proposto, expirar em 7 dias e conferir o descarte. Tratar separadamente autenticação, arquivos e cópias do fornecedor. |

Uma vez por mês, listar vencimentos por unidade, conferir reservas em aberto e obrigações de guarda, obter revisão de outra pessoa autorizada e ensaiar a mudança em base isolada. Usar somente procedimento validado que preserve a integridade do caixa e dos vínculos. Registrar totais, data, justificativa e responsável em área privada. Quando houver impedimento, restringir o uso, abrir uma pendência e marcar nova revisão. Não apagar em bloco nem considerar a ocultação de nomes uma anonimização definitiva.

## Fila privada de pedidos

Somente o operador autorizado do banco deve consultar diretamente a tabela `wv_interno.pedidos_privacidade`. O protocolo é o identificador único `id` em formato UUID. Confira a unidade `loja_id` e a ficha `cliente_id` antes de qualquer atendimento. Consulte diariamente os pedidos em aberto, com `concluido_em` vazio, priorizando a data de entrada `criado_em` e o prazo aplicável ao `tipo`. O responsável pela privacidade acompanha a fila por canal restrito e registra separadamente os prazos, a verificação da identidade e a justificativa mínima.

Ao terminar o atendimento, o operador autorizado confere novamente o protocolo, a loja e a ficha. Registra, na mesma operação, a data de encerramento `concluido_em` e o `resultado` como `atendido`, `parcial` ou `negado`. Não encerrar pedidos em lote. Nunca registrar no protocolo senhas, códigos de autenticação ou o conteúdo da resposta. O envio de um pedido não executa automaticamente a medida solicitada.

## Atendimento de pedidos

1. **Receber e protocolar.** Registrar em canal privado o número do pedido, unidade, referência interna da pessoa, data de recebimento, tipo, prazo e responsável. Confirmar recebimento. Nunca usar uma questão pública no GitHub.
2. **Validar identidade.** Preferir a conta autenticada e reconfirmação para ações sensíveis. Sem acesso à conta, usar conferência privada proporcional ao risco, inclusive da representação legal quando couber. Um telefone informado, sozinho, não comprova identidade. Não pedir senha nem guardar cópias de documentos por padrão.
3. **Localizar.** Conferir unidade e identificador da ficha. Buscar cadastro, reservas, recebimentos, preferências, conta, registros da equipe, auditoria, arquivos exportados e operadores aplicáveis. Não misturar homônimos nem revelar terceiros. Uma conta pode ter vínculos em outras unidades.
4. **Responder.** Para confirmação ou acesso, oferecer resposta simplificada imediata ou declaração clara e completa em até 15 dias do requerimento, conforme o art. 19 da LGPD. Informar origem, critérios, finalidade, dados encontrados ou ausência de registro. Para os demais pedidos, conferir o prazo aplicável ao receber e acompanhar até o encerramento. Entregar por canal seguro escolhido com o titular, em formato acessível. O JSON de Feedback não substitui essa resposta.
5. **Corrigir ou limitar.** Em **Meus dados**, o cliente altera o nome e reconfirma a senha para trocar contatos. O novo e-mail exige confirmação e sincronização ao entrar novamente. Para fichas sem conta, a equipe usa **Clientes → Corrigir cadastro**. Registrar revogações de consentimento, revisar objeções e encaminhar pedidos de portabilidade ou revisão a quem possa decidir.
6. **Excluir quando cabível.** Separar os registros sujeitos a guarda justificada, limitar seu acesso e informar o motivo. Validar o procedimento na aplicação e no provedor de identidade antes de remover qualquer vínculo. Encerrar sessões quando necessário. Comunicar imediatamente correção, exclusão, anonimização ou bloqueio aos destinatários aplicáveis, documentar eventual impossibilidade ou esforço desproporcional e conferir a execução. Manter controle privado mínimo das exclusões para reaplicá-las após uma restauração, antes da reabertura.
7. **Conferir e encerrar.** Verificar o resultado como titular e como usuário de outra unidade. Informar medidas, destinatários, eventuais recusas fundamentadas e canal de contestação. Guardar apenas protocolo, decisão, datas e comprovante mínimo de atendimento. Apagar os arquivos temporários.

## Verificação antes da abertura

- [ ] Publicar o aviso preenchido antes do cadastro e disponibilizá-lo também para fichas abertas pela equipe. Informar os profissionais antes do primeiro acesso.
- [ ] Validar contratos de operadores, local de tratamento, regras para menores, prazos fiscais e acesso restrito ao registro de pedidos.
- [ ] Ensaiar com duas unidades fictícias e pessoas homônimas. Conferir acesso, correção, revogação, exclusão, exceção de guarda e recuperação sem reaparecimento de dados excluídos.
- [ ] Validar o descarte no banco, nas contas, nas cópias e nos arquivos baixados. A exclusão integral de conta e dados vinculados exige procedimento técnico validado antes do uso real.
- [ ] Em suspeita de vazamento, conter o acesso, preservar evidência mínima, avisar imediatamente o controlador e avaliar risco e obrigação de comunicar a ANPD e os titulares dentro do prazo aplicável.

### Referências para revisão

[Lei Geral de Proteção de Dados, especialmente arts. 6º a 10, 14 a 20, 33, 37, 41 e 46 a 49](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) · [ANPD](https://www.gov.br/anpd/pt-br) · [Cadastro e correção](../../PILOTO-WV.md) · [Cópias e limites da recuperação](../backup/LEIA-ME.md) · [Autorização de Feedback](feedback.sql) · [Preferência de lembretes](cliente.js)

## Retirada de dados de uma ficha no Piloto 07

O pedido feito no aplicativo continua exigindo análise humana. Não há expiração automática. A confirmação do operador é irreversível após a transação. O banco não verifica a aprovação jurídica.

1. Verificar a identidade e conferir unidade, ficha e protocolo de exclusão. Revisar reservas, pagamentos, outras solicitações, obrigações de guarda e o risco de reidentificação. Separar as informações necessárias para responder ao titular em canal restrito. Obter a aprovação de outro responsável.
2. Registrar a decisão em ambiente privado independente das cópias da aplicação. Manter uma linha por ficha com os três identificadores internos, na ordem loja, ficha, protocolo. Usar um registro protegido de integridade e um controle independente do total. Não publicar identificadores. Conservar a lista enquanto houver cópia recuperável e compatibilizar as revisões com a retirada das fichas históricas.
3. Em ambiente isolado, o operador de banco chama a função administrativa `wv_interno.descartar_ficha(unidade, ficha, protocolo)` com os três UUIDs conferidos, dentro de uma transação. Revisar o resultado antes de confirmar. Um impedimento mantém o pedido pendente. Reconciliar a lista externa com as decisões efetivamente aplicadas. Não incluir pedidos negados.
4. A função substitui o nome por “Cadastro removido”, apaga contatos, vínculo de login e referência ao cadastrante. Bloqueia a reutilização da ficha, preserva as vendas e o histórico e mantém o pedido aberto. A operação é recusada se houver reserva ativa, atendimento concluído sem recebimento ou outra solicitação em aberto. Não lançar pagamentos fictícios para liberar o procedimento.
5. Tratar separadamente conta de autenticação, sessões, exportações, mensagens, textos livres, registros de auditoria, cópias externas e operadores. Revisar outros vínculos antes de remover uma conta. A ficha continua com um identificador interno, portanto a medida é uma pseudonimização. Comunicar o resultado e as exceções ao titular e encerrar o protocolo conforme a fila privada. Após uma restauração, repetir a conferência antes de reabrir o serviço.
