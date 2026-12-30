# WV Barbearia

Agenda, cadastro de clientes, controle de atendimentos e métricas de uma barbearia com até três profissionais.

## Ver a demonstração

Baixe e abra [wv/index.html](wv/index.html) em um navegador. A demonstração usa dados fictícios e funciona sem conta. Não insira dados de clientes.

## Desenvolver

- Para alterar a interface, edite os arquivos de origem em [wv](wv/) e execute `python3 build.py` nessa pasta. Os arquivos HTML gerados acompanham o código.
- Consulte [o guia do piloto](fase5/nuvem/LEIA-ME.md) para o ambiente com banco e os testes locais. A demonstração independente não grava no Supabase.
- Consulte o [roteiro do piloto integrado](PILOTO-WV.md) e os [resultados de testes locais](evidencias/piloto-comercial.txt).
- Confira a [recuperação de uma cópia em ambiente isolado](fase5/backup/LEIA-ME.md). Este repositório público não executa cópias de dados reais.

## Segurança

Use apenas exemplos fictícios. Não inclua credenciais, arquivos de configuração privados, exportações ou cadastros reais em commits, chamados ou capturas de tela. Os testes de banco pressupõem PostgreSQL descartável. Nunca execute os arquivos de teste em uma base em uso.

O piloto ainda requer validação de acesso em ambiente real antes de operar com clientes.
