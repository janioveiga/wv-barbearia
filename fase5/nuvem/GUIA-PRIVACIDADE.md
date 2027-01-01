# WV Barbearia • Preparação da primeira unidade

**Uso interno.** Faça uma cópia privada para preencher. O repositório é público. Deixe aqui somente o modelo vazio. Até validar o atendimento dos pedidos, a segurança e a recuperação, use dados fictícios. Este guia complementa o [procedimento de privacidade](PRIVACIDADE.md).

## Aviso curto para o balcão

> A WV Barbearia usa seu nome, telefone ou e-mail para cuidar da agenda. Registramos serviço, profissional, horário, comparecimento, valor e recebimento presencial. Não precisamos do número do seu cartão. Não envie senhas ou códigos de acesso.
>
> Para saber quais dados temos, corrigir seu cadastro ou pedir a exclusão, procure [responsável] em [canal privado], mesmo sem conta. O atendimento é gratuito. Se precisarmos manter algum registro, explicaremos por quê e por quanto tempo.
>
> [Identificação do controlador] · Aviso completo em [endereço ou local de consulta] · [versão e data]

Antes de usar o aviso, preencha os campos e disponibilize a versão completa. Adeque o texto de [PRIVACIDADE.md](PRIVACIDADE.md) à operação real. Enquanto a consulta sem login e o WhatsApp estiverem desligados, retire as instruções que pressuponham acesso a esses serviços. O pacote da equipe não inclui a área de clientes.

## Registro das operações

O dono deve confirmar quem decide cada finalidade, quem só executa instruções e quais fornecedores de fato participam. Para cada linha, complete os campos da ficha abaixo em ambiente privado. Os nomes de arquivos indicam onde conferir o comportamento.

| Operação e pessoas envolvidas | Dados necessários e destino a conferir | Decisão pendente |
|---|---|---|
| Marcar e realizar atendimento de cliente | Nome, contato, horários e serviço no banco da unidade. Ver [agenda](agenda.sql) e [cadastros](cadastros.sql). | Definir acesso da equipe, atendimento de menores e critério de retirada de fichas inativas. |
| Registrar recebimento e calcular indicadores | Reserva, profissional, valor e recebimento. Ver [financeiro](financeiro.sql). | Separar guarda fiscal de cadastro e limitar relatórios identificáveis. |
| Administrar conta e vínculo de trabalho | Identificação da conta no Supabase, perfil, turnos e alterações. Ver [equipe](profissionais.sql) e [auditoria](auditoria.sql). | Designar quem remove acessos e como recuperar conta sem expor o autenticador. |
| Responder a pedidos sobre dados | Unidade, ficha, tipo, protocolo, datas e resultado. Ver [fila privada](privacidade.sql). | Definir responsável, substituto e canal de resposta. |
| Recuperar a operação e revisar exportações | Cópias da aplicação e arquivos baixados. Ver [recuperação](../backup/LEIA-ME.md) e [Feedback](feedback.sql). | Aprovar destino, acesso, expiração e descarte. Não encaminhar arquivos a ferramentas externas sem análise. |
| Enviar lembretes opcionais, se ativados | Número confirmado, aceite e referência de envio. Ver [avisos](../whatsapp/avisos.sql). | Antes de liberar, validar a finalidade, o fornecedor e a retirada da autorização. |

**Ficha por operação** — [finalidade e origem dos dados] · [categorias de pessoas e dados] · [controlador, operador e instruções] · [base legal e justificativa] · [destinatários, países e garantias para transferências] · [prazo ou critério de guarda, início da contagem e descarte] · [controles de acesso e proteção] · [responsável e data de revisão]. Os prazos propostos no procedimento anterior ainda precisam de aprovação.

## Canal de direitos

Disponibilize [canal privado testado] além do aplicativo. Quando a área de clientes estiver habilitada, a pessoa com ficha vinculada poderá usar **Meus dados → Privacidade → Enviar solicitação**. O [formulário](meus-dados.js) devolve um protocolo. Pedidos iguais em aberto para a mesma ficha usam o mesmo número. Não há exclusão automática.

**Resposta inicial sugerida**

> Recebemos seu pedido em [data]. Guarde o protocolo [referência]. Para proteger seus dados, vamos confirmar sua identidade pelo canal combinado. Nunca pediremos sua senha ou o código do autenticador. Acompanhe a resposta por [canal].

O responsável deve conferir a identidade antes de fornecer dados. Use a [fila privada e o roteiro de descarte](PRIVACIDADE.md) para decidir e registrar o resultado. Para confirmação ou acesso, a regra geral do art. 19 da LGPD prevê resposta simplificada imediata ou declaração completa em até 15 dias do requerimento. Confira a norma aplicável a cada direito e eventual regime diferenciado.

## Em caso de incidente

1. **Conter.** Interrompa a exposição, suspenda o acesso comprometido e preserve evidências mínimas em local restrito. Se atuar como operador, comunique o controlador sem demora injustificada. Registre quando ele soube que dados pessoais foram afetados.
2. **Avaliar.** O controlador deve verificar impacto significativo sobre direitos ou interesses e a presença de ao menos um critério do art. 5º do regulamento, como credenciais, dados financeiros, dados sensíveis, dados de crianças, adolescentes ou idosos, sigilo legal, judicial ou profissional, ou grande escala. Documente a decisão.
3. **Comunicar quando exigido.** Se houver risco ou dano relevante, o controlador comunica a ANPD pelo canal oficial e as pessoas afetadas diretamente, em linguagem simples. A regra geral é de três dias úteis desde a ciência de que o incidente afetou dados pessoais. Confira regras específicas e eventual prazo em dobro antes de aplicá-lo. O porte da loja por si só não comprova o enquadramento. Siga os arts. 6º e 9º quanto ao conteúdo, comprovação e alternativas se o contato direto for inviável.
4. **Registrar e corrigir.** Registre data de ciência, circunstâncias, categorias de dados, quantidade de pessoas afetadas, riscos, ações corretivas e comunicações ou motivos para não comunicar. Guarde o registro por no mínimo cinco anos desde sua criação, inclusive quando não houver comunicação, observando obrigações de guarda maiores. Não copie fichas para o registro. Reteste o acesso e documente a autorização de reabertura.

## Aceite do responsável da WV

- [ ] Identificar controlador, operadores, contato privado e substituto. Testar um pedido sem conta e outro com conta fictícia.
- [ ] Aprovar as fichas, o aviso completo, a versão curta e as orientações da equipe. Conferir contratos e regras para menores.
- [ ] Validar o segundo fator, a retirada de acesso, a restauração e o descarte em todos os destinos, inclusive exportações.
- [ ] Simular um incidente com dados fictícios e indicar quem decide, quem comunica e onde ficam as evidências.
- [ ] Registrar [responsável], [data], [versão], [evidência privada] e [pendências que impedem a abertura].

## Fontes oficiais

[LGPD, arts. 9º, 18, 19, 37 e 46 a 49](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) · [Resolução CD/ANPD nº 15/2024, arts. 4º a 10](https://www.in.gov.br/en/web/dou/-/resolucao-cd/anpd-n-15-de-24-de-abril-de-2024-556243024) · [Procedimento de comunicação à ANPD](https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis).
