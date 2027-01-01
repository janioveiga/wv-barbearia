# VEGA • Preparação privada de uma unidade

Uma base dedicada por barbearia. Não execute na WV nem na demonstração pública. Nenhum comando abaixo se conecta ao banco. Os arquivos gerados são privados. Não os salve no repositório. Requer o código completo, Python 3, Bash e as ferramentas padrão de Linux.

1. Abra implantacao.html localmente. Preencha o nome curto da loja, o profissional responsável e o catálogo. Sem identificador da conta, o arquivo serve apenas de rascunho. Não colete senhas.
2. Na raiz do código, gere uma prévia com o nome e as iniciais. O catálogo, os clientes, os gráficos e os horários são fictícios. Use um nome simples, sem caracteres especiais. A prévia não personaliza o servidor conectado nem instala o logotipo oficial.

```bash
umask 077
python3 fase5/nuvem/previa.py < ~/rascunho.json > ~/previa.html
```

3. Após autorização e em projeto novo, confirme a conta do dono e confira com ele a identidade e o identificador. O modelo pressupõe que o dono atende como profissional. No formulário, inclua o UUID da conta e baixe unidade.json. A instalação usa o turno inicial de 9h às 19h e 5 minutos de preparo. Valide cada dia e cada serviço antes da liberação.

```bash
python3 fase5/nuvem/unidade.py < ~/unidade.json > ~/instalacao.sql
```

4. Confirme a saída sem erros. Revise o SQL e o destino antes de aplicar por sessão administrativa aprovada. Execute integralmente em uma transação, com interrupção no primeiro erro. A codificação base64 não protege informações. A instalação exige Supabase Auth, funções e perfis compatíveis. Mantém a unidade fechada, consulta anônima bloqueada e cota de avisos zerada. Não use o exemplo como credencial. O script não é uma migração de bases existentes.
5. Antes do aceite, valide identidade visual completa, segundo fator, convites, recuperação de cópia, HTTPS, isolamento por perfil, privacidade, horários, acesso de clientes e Meta com número comercial. Mantenha a equipe em testes com dados fictícios até o aceite técnico. A cota local controla reservas de envio, não comprova o valor faturado pela Meta. Concilie tentativas, falhas e mensagens entregues antes de prometer quantidade exata. Não ligue envios sem orçamento aprovado.

Testes independentes na raiz, um por vez. O primeiro requer Chromium e Playwright. O segundo usa a imagem local postgres:17-alpine sem rede e contas simuladas.

```bash
node fase5/nuvem/teste-implantacao.cjs
bash fase5/nuvem/teste-unidade.sh
```
O formulário inclui as cores dos botões e da faixa da prévia. Personalização visual não altera a estrutura da base.
