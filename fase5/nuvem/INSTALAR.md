# VEGA | Preparar uma barbearia

Ferramenta interna para uma instalação por domínio, com um banco novo por unidade. A geração local não publica nem faz chamadas externas. Requer Python 3.10+, Pillow, Bash e Node 24 para servir. Use uma pasta privada fora do repositório. Execute a partir da raiz do pacote.

1. Copie fase5/nuvem/exemplo-instalacao.json para um local privado. O exemplo é fictício. Use o identificador UUID de uma conta com e-mail confirmado no projeto da unidade. Nunca coloque senha ou chave no arquivo. Para usar um logotipo, inclua o campo opcional "logo" com caminho de um PNG ou JPEG local. Sem imagem, são usadas as iniciais. Cores em hexadecimal. Use 55 e DDD, horário de Brasília e valores como "45,00". A franquia é uma referência para configuração posterior, sem autorização de envio.
2. Para testar o exemplo execute em uma pasta de destino ainda inexistente

    python3 fase5/nuvem/instalar.py "$HOME/horizonte-piloto" < fase5/nuvem/exemplo-instalacao.json

3. Revise operacao.txt e banco.sql. Ambos são privados. O SQL é para uma base nova com conta já confirmada. Cria a unidade fechada, dono, catálogo e turno com preparo de cinco minutos. Não aplique em produção sem ensaio isolado de instalação e recuperação. Não reutilize este SQL para atualizar lojas existentes.
4. Para testar localmente defina SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY de um ambiente de teste no processo, nunca a chave administrativa. Rode

    node "$HOME/horizonte-piloto/site/fase5/nuvem/unidade.mjs" --local

5. Abra http://127.0.0.1:3000/ para a equipe ou /cliente para o teste local de reservas. Em um navegador compatível, use Instalar aplicativo. A instalação não guarda a agenda sem conexão. No iPhone use Safari e Compartilhar. A sessão pode exigir novo login.
6. Nos pacotes novos, o modo padrão --equipe exige HTTPS em equipe.DOMINIO, com acesso restrito pela hospedagem. Para testar o portal de reservas em DOMINIO, inicie um segundo processo com PORT diferente e --reservas. Separe os dois endereços no proxy local, valide o nome recebido, substitua Host e X-Forwarded-Proto e encaminhe para as portas corretas em 127.0.0.1. Use DNS e certificados próprios para ambos. Confira as URLs de retorno autorizadas no Supabase, com / para equipe e /cliente para reservas. Nunca publique a pasta inteira. O portal expõe a página de cadastro e exige login para os dados. Não libera a consulta anônima de horários. O isolamento de rotas não substitui as permissões do banco.

   Atenção durante a migração. Se a equipe já usava o domínio principal, preserve a versão anterior até testar o subdomínio, atualizar os endereços de retorno e reinstalar o aplicativo no novo endereço. O modo local continua em 127.0.0.1.
7. Verifique marca, ícones, login, MFA, turno, preço, reserva, autorização dos perfis, recuperação e consentimentos antes de abrir. O servidor registra categorias de erro no console sem coletar as mensagens ou nomes. O monitor não cobre o interior do painel isolado nem indisponibilidade total do servidor. Não há envio de alertas.
8. Para atualizar a interface gere em nova pasta, preserve a anterior e substitua somente site após testes. Não reaplique banco.sql. Para voltar, restaure o site anterior e reinicie o processo.

Para conferir o gerador no ambiente de desenvolvimento com Playwright e Chromium execute python3 fase5/nuvem/teste-instalar.py. Não há instalação automática de dependências.

## Verificação independente

Com PostgreSQL 17, GPG e OpenSSL locais, rode bash fase5/nuvem/teste-ciclo.sh. O ensaio cria uma instância temporária sem porta de rede e usa contas fictícias. As mensagens WV_CONTAS_AUSENTES e WV_FATOR_AUSENTE são rejeições esperadas antes de simular a recuperação de identidade. Execute node fase5/nuvem/teste-dominios.mjs para testar o isolamento das rotas. O arquivo demonstracao.py é destinado apenas a uma prévia privada com exemplos descartáveis, sem conexão com o Supabase.
