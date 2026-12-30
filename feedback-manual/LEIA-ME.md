# Feedback manual

1. Extraia o ZIP, abra index.html no navegador e escolha Dono → Feedback.
2. Selecione a barbearia ou um cliente e exporte o JSON. O arquivo reúne o histórico disponível no protótipo naquele momento. O filtro individual exclui despesas gerais. Esta demonstração não consulta o Supabase.
3. Para usar um agente externo, mantenha a identificação desmarcada. Mesmo sem nomes e contatos, horários e valores podem permitir identificar pessoas. Revise o conteúdo antes de compartilhar. Use dados fictícios no protótipo.
4. Forneça ao agente as instruções de agente.json e os dados exportados. O arquivo de instruções é um roteiro para copiar, não um plugin. Para testar sem agente, use modelo.json diretamente no próximo passo.
5. Importe o arquivo de resposta ou cole o JSON e clique em Revisar resposta. Confira os textos e selecione Aplicar feedback. A resposta aceita apenas versao igual a 1 e feedbacks com 1 a 10 textos de até 600 caracteres cada. Limite do arquivo de 32 KiB.
6. Para desfazer, escolha Restaurar orientações fixas e confirme. A importação substitui apenas as orientações gerais, mesmo ao analisar um cliente. Não altera reservas nem pagamentos.

Os textos ficam neste navegador. Se o armazenamento local estiver bloqueado, a alteração poderá ser perdida ao fechar ou recarregar. Guarde uma cópia da resposta. O seletor de perfil é demonstrativo e não oferece proteção de acesso real.

## Painel conectado do piloto

O painel iniciado pelo piloto exige o perfil de dono e verificação em duas etapas. A exportação geral inclui clientes, serviços, reservas de todos os profissionais, situação dos recebimentos e despesas desde o início do histórico disponível. A individual inclui o cadastro selecionado, seus atendimentos e os serviços relacionados. Os códigos internos do arquivo servem apenas para relacionar registros daquele arquivo. A exportação não contém credenciais nem substitui um backup.

As orientações são gerais da unidade. Se outro aparelho salvar primeiro, selecione Conferir alterações para ler as novas orientações mantendo seu rascunho. Os eventos de gravação, restauração e solicitação de exportação registram autor, hora, loja e revisão, sem duplicar os textos ou contatos. O registro da solicitação não garante que o navegador terminou o download.
