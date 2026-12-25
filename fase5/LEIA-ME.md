# WV Barbearia • Demonstração local com banco

Este primeiro recorte grava o estado de funcionamento, a meta mensal, as despesas e os novos cadastros de clientes. A abertura e o fechamento não retiram reservas do calendário. Os demais dados, inclusive faturamento, atendimentos e horários, permanecem simulados no navegador. Use exclusivamente dados fictícios.

## Como iniciar

É preciso ter o Node.js 24, o Docker em funcionamento e a imagem oficial `postgres:17-alpine` já disponível. Esses recursos foram usados no ambiente de desenvolvimento. O servidor não baixa imagens nem instala programas.

1. No diretório do projeto, execute `node fase5/servidor.mjs`.
2. Aguarde a mensagem de inicialização e abra [a demonstração local](http://127.0.0.1:4177/) no mesmo computador.
3. Cadastre um cliente fictício em Clientes. Em Ajustes, altere o funcionamento. Em Métricas, registre uma despesa fictícia e salve outra meta mensal. Recarregue a página para conferir.
4. Para interromper o servidor e parar o banco, use Ctrl+C. Reiniciar com o mesmo comando preserva os dados no volume Docker `wv-fase5-dados`.

Abrir diretamente o arquivo `wv/index.html` continua disponível para demonstrar as telas sem conexão com o banco.

## Dados e limites

- O ambiente local usa a estrutura da fase 4 e uma identidade fictícia de dono. Os dois primeiros lançamentos de exemplo são criados apenas na inicialização do banco vazio, pelo horário de Brasília.
- A meta é do mês corrente no fuso de São Paulo. Começa em R$ 12.000 se ainda não houver valor salvo naquele mês. As alterações substituem a meta do próprio mês e preservam os meses anteriores. Ao iniciar o banco, inclusive em volumes da primeira versão, o servidor aplica a permissão da migração `002_meta.sql`. Só o dono pode ler e atualizar a meta da própria unidade.
- O perfil de demonstração não comprova identidade. Qualquer pessoa com acesso local ao computador pode abrir a página como dono. O servidor aceita apenas conexões pelo endereço local, verifica origem, sessão e perfil e recebe dados somente nos formatos previstos. Não publique, não encaminhe a porta e não use dados reais.
- O PostgreSQL fica isolado da rede. O processo chama o banco por meio do Docker. As consultas da aplicação usam o papel autenticado com as restrições de acesso da fase 4. O acesso ao Docker exige uma máquina de desenvolvimento confiável. Para produção será necessária uma conexão própria do servidor com o banco, sem acesso ao Docker.
- O servidor guarda valores em centavos. Repetir uma despesa com o mesmo identificador e os mesmos dados retorna o registro anterior. Reutilizar o identificador com dados diferentes retorna conflito. A data precisa estar entre hoje e 65 dias atrás, no horário de Brasília.
- A gravação requer o servidor local acessível. Não há sincronização de alterações entre dispositivos, cópia automática externa ou autenticação real nesta demonstração.
- O volume persistente é exclusivo desta versão local. Mudanças futuras na estrutura precisam de migração antes de reutilizar volumes antigos.

## Verificação

Execute `node fase5/teste.mjs`. O teste cria seu próprio PostgreSQL temporário sem porta pública e usa uma porta local livre para o servidor. Verifica perfil, sessão, origem, tipos, categorias, datas, valores, criação e alteração de meta, duas solicitações simultâneas com o mesmo identificador e persistência após reiniciar o banco. Ao final, remove somente o contêiner de testes e seu volume temporário.

Com Playwright e Chromium já disponíveis no ambiente Linux de desenvolvimento, `node fase5/teste-telas.mjs` percorre as telas em 390 e 1366 pixels. Confere a mudança de funcionamento nos dois perfis, o registro da despesa, o ajuste da meta, a recarga, o histórico e o valor no banco temporário. É uma simulação em navegador, sem aparelho físico.

## Cadastro de clientes

Em Clientes ou em Novo horário, informe nome e um e-mail ou telefone brasileiro com DDD. O sistema usa um identificador fixo para cada pessoa. O dono pode consultar todos os novos cadastros. O barbeiro consulta os que criou. O cliente não acessa a lista. As mensagens de conflito não incluem o nome de outra pessoa. A seleção de homônimos mostra o contato completo apenas se as máscaras coincidirem.

Os clientes de exemplo que já aparecem na agenda são gerados pelo protótipo. Os novos cadastros ficam no PostgreSQL. Se você cadastrar alguém ao marcar um horário, o cadastro permanece depois da recarga. O horário ainda é simulado e se perde na recarga. Na demonstração, a troca de perfil é livre e não autentica ninguém.

Para conferir os cadastros e as permissões em um banco descartável, execute `node fase5/teste-clientes.mjs` a partir da raiz do projeto.
