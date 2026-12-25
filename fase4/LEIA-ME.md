# Banco local da WV Barbearia

A estrutura da aplicação está nos arquivos 001_wv.sql e 002_meta.sql em supabase/migrations. Aplique na ordem numérica. Os outros arquivos SQL usam identidades e dados fictícios. Não executar esses testes em produção.

## Repetir a verificação

Com Bash, Docker, imagem oficial postgres:17-alpine já baixada, OpenSSL, GnuPG e diff, execute `bash verificar.sh` nesta pasta. O teste cria dois bancos temporários sem acesso à rede, simula as contas e remove os bancos e a chave de teste ao terminar. O erro 23P01 da segunda tentativa de ocupar o mesmo horário é esperado. A restauração só passa se as exportações coincidirem e as verificações dos perfis passarem nos dois bancos.

A cópia é protegida com chave temporária. Não serve como cópia permanente. Em produção serão necessários armazenamento separado, guarda segura da chave e teste periódico. A autenticação real, os códigos pelo WhatsApp e a cópia automática na nuvem não foram testados. A imagem completa do Supabase 17.12.0.012 não coube no ambiente de 7,9 GB com armazenamento Docker vfs. A ferramenta local foi instalada mas o teste não depende dela.

## Carga sintética medida

Uma pessoa por unidade, 26 dias, 12 reservas por dia, com o mesmo cliente fictício por loja. Tempos de inserção de lotes locais em uma execução, com registros de histórico e verificação de conflitos. A carga usou o administrador do banco, sem simular tráfego de clientes pela internet.

| Unidades | Reservas | Inserção |
|---|---|---|
| 1 | 312 | 35 ms |
| 5 | 1.560 | 187 ms |
| 20 | 6.240 | 796 ms |

Essas medições não determinam o limite do plano gratuito. A estimativa comercial depende dos acessos, armazenamento, cópias e mensagens. Não houve contratação. Verificar preços novamente antes de contratar.

## Pendências para a versão real

Integrar as telas, substituir perfis simulados por autenticação forte e validar permissões no Supabase completo. A escolha pública de profissionais e a conferência de turnos, pausas e antecedência no banco precisam estar prontas antes de aceitar reservas reais. Completar histórico de contatos, funcionamento e pagamentos. O relatório atual separa faturamento por data do serviço e caixa por data do recebimento. Uma correção para falta exclui o valor dos totais, preservando o lançamento para conferência.

Referências oficiais consultadas em 24/12/2026, data do ambiente local. [Desenvolvimento local](https://supabase.com/docs/guides/local-development/cli/getting-started) e [mudanças do Supabase](https://supabase.com/changelog.md). [Imagem oficial do PostgreSQL](https://hub.docker.com/_/postgres).
