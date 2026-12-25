# WV Barbearia • Guia do protótipo • Fase 3

Esta demonstração serve para avaliar o desenho das telas e a facilidade de uso no celular. Os nomes, horários, valores e resultados são exemplos fictícios.

## Como abrir

1. Abra o arquivo `index.html` desta pasta em um navegador. A demonstração está inteira nesse arquivo e dispensa instalação.
2. Explore as telas com dados fictícios. Observe se consegue identificar o profissional, o serviço e o horário antes de confirmar uma ação.
3. Para voltar aos exemplos iniciais, recarregue a página. As alterações se perdem ao recarregar ou fechar a página.

## Limites da demonstração

- As ações só simulam a operação. Nenhum horário é reservado de verdade, nenhum pagamento é processado e nenhuma mensagem é enviada.
- O protótipo funciona sem integração com o WhatsApp, bancos de dados ou outros serviços. O que aparece em um aparelho não se atualiza em outro.
- Não há proteção real de contas ou controle de acesso. Qualquer pessoa com o arquivo pode ver os exemplos. Nunca informe dados pessoais reais, senhas ou códigos de verificação.
- Os indicadores ilustram a apresentação dos números. Use os registros reais da barbearia para fechar o caixa.

## Como dar retorno

Informe qual tela abriu, o que tentou fazer e o que esperava encontrar. Se algo ficar cortado ou difícil de tocar, indique também o aparelho e o navegador usados.

## Roteiro rápido

- Use o seletor no alto para alternar entre Dono, Barbeiro e Cliente. Na demonstração, Lucas é o único profissional.
- Em Cliente, selecione um serviço e horário. A verificação usa um botão com código fictício. Para testar remarcação, escolha uma reserva para amanhã.
- Em Dono, abra Detalhes para iniciar o atendimento ou registrar falta. Use Concluir para finalizar diretamente. Em Agenda, toque no registro para receber um valor pendente ou desfazer a última mudança de situação.
- No ícone de conexão, simule a queda e a volta da rede. As mudanças ficam apenas na memória da aba. A troca de perfil fica bloqueada durante a simulação.
- Em Métricas, alterne os períodos, simule uma meta ou adicione um gasto. O exemplo de meta usa dias corridos e uma duração de 40 minutos. Os históricos fictícios distinguem clientes por nome. Os ajustes refletem um profissional e um turno.
- O arquivo identidade.html mostra a paleta e a tipografia. A pasta assets reúne as marcas, fontes e licenças.

## Para desenvolvimento

index.html funciona sozinho. A montagem dos fontes de demonstração usa python3 build.py com Node e lucide disponíveis, a partir da pasta wv. Para reproduzir os testes no ambiente preparado com Playwright e Chromium, execute node test-reservas.cjs, node test-painel.cjs e node screens.cjs. O último gera capturas em /tmp e a imagem de identidade. O código de produção em React, TypeScript e Vite pertence às fases seguintes.

## Revisão em preto e branco

O atalho Primeira vaga seleciona o primeiro horário livre do dia para o serviço escolhido. Selecione o perfil Cliente para usá-lo. No painel da equipe, os recebimentos pendentes de hoje aparecem abaixo do próximo atendimento. Em Hoje, use Ver anteriores para consultar o histórico do dia. Em Métricas, toque nos títulos para abrir os dados de ocupação, serviços, retorno e meta. Execute node test-ux.cjs para conferir os atalhos e o foco em três tamanhos de tela simulados.

## Revisão de temas, clientes e previsões

- Use o sol ou a lua na barra superior. O navegador guarda somente a preferência de tema quando o armazenamento local está disponível. O modo padrão é escuro.
- No perfil Barbeiro, abra Clientes e escolha Novo cliente. Informe um nome e um e-mail ou telefone brasileiro com código de área. Use dados fictícios. Contatos repetidos são recusados e homônimos têm históricos independentes. O contato aparece parcialmente na lista e por inteiro na ficha.
- Em Métricas, abra Escolher dia para consultar a data atual ou até 65 dias anteriores. O perfil Dono ainda pode registrar uma despesa, escolher uma das oito categorias e consultar os totais do período.
- A previsão de sete dias sempre começa amanhã. Cada valor é a soma das reservas ativas do dia multiplicada pela proporção de reservas concluídas nos últimos 30 dias fechados. Não inclui clientes que ainda podem marcar e não garante recebimento. Faltas e cancelamentos entram no denominador. Sem histórico, aparece apenas o valor agendado.
- O relatório de retorno tem período próprio para que todos os clientes tenham tido a oportunidade de voltar. A ocupação desconta bloqueios tanto no resumo quanto por horário.

Os testes adicionais estão em test-revisao.cjs. Para executá-los no ambiente preparado, use node test-revisao.cjs. O teste usa uma página local simulada e verificações automáticas. Nenhum e-mail ou mensagem é enviado.

## Painel de métricas atualizado

Selecione Hoje, Semana, Mês ou uma data específica. A variação compara o faturamento com o intervalo imediatamente anterior de mesma duração. As datas ficam ao lado da porcentagem. O dia corrente pode estar incompleto. Toque ou arraste sobre a linha para consultar cada valor, ou use as setas do teclado.

- O lucro exibido é o valor dos serviços concluídos menos as despesas registradas no período. Só reflete os custos informados. A margem divide esse resultado pelo faturamento.
- O saldo em caixa usa os valores efetivamente recebidos na data de pagamento, menos as despesas. Os valores a receber se referem aos serviços do período.
- Em caso de prejuízo, a primeira pizza divide o total das despesas entre a parte coberta pelas vendas e o prejuízo. A segunda mostra as categorias de despesa. Sem movimento, o painel explica a ausência de dados.
- Azul identifica clientes novos e cinza identifica recorrentes. Cada pessoa conta uma vez por intervalo. Verde e vermelho vêm acompanhados de números, sinais ou palavras.
- Os gráficos estão cobertos pelo teste test-graficos.cjs. A prévia de celular usa lançamentos de exemplo adicionais em três categorias para ilustrar a distribuição.

Para testar a versão local com gravação dos cadastros, despesas, meta e funcionamento, veja ../fase5/LEIA-ME.md.
