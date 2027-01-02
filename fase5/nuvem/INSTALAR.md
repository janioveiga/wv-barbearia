# VEGA | Preparar uma barbearia

Ferramenta interna para uma instalação por domínio, com um banco novo por unidade. A geração local não publica nem faz chamadas externas. Requer Python 3.10+, Pillow, Bash e Node 24 para servir. Use uma pasta privada fora do repositório. Execute a partir da raiz do pacote.

1. Copie fase5/nuvem/exemplo-instalacao.json para um local privado. O exemplo é fictício. Use o identificador UUID de uma conta com e-mail confirmado no projeto da unidade. Nunca coloque senha ou chave no arquivo. Para usar um logotipo, inclua o campo opcional "logo" com caminho de um PNG ou JPEG local. Sem imagem, são usadas as iniciais. Cores em hexadecimal. Use 55 e DDD, horário de Brasília e valores como "45,00". A franquia é uma referência para configuração posterior, sem autorização de envio.
2. Para testar o exemplo execute em uma pasta de destino ainda inexistente

    python3 fase5/nuvem/instalar.py "$HOME/horizonte-piloto" < fase5/nuvem/exemplo-instalacao.json

3. Revise operacao.txt e banco.sql. Ambos são privados. O SQL é para uma base nova com conta já confirmada. Cria a unidade fechada, dono, catálogo e turno com preparo de cinco minutos. Não aplique em produção sem ensaio isolado de instalação e recuperação. Não reutilize este SQL para atualizar lojas existentes.
4. Para testar localmente defina SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY de um ambiente de teste no processo, nunca a chave administrativa. Rode

    node "$HOME/horizonte-piloto/site/fase5/nuvem/unidade.mjs" --local

5. Abra http://127.0.0.1:3000/ para a equipe ou /cliente para o teste local de reservas. Em um navegador compatível, use Instalar aplicativo. A instalação não guarda a agenda sem conexão. No iPhone use Safari e Compartilhar. A sessão pode exigir novo login.
6. Sem --local o servidor aceita só a equipe pelo domínio exato informado. Configure PORT diferente para cada processo, DNS, certificado e um proxy privado na mesma máquina que valide acesso e substitua Host e X-Forwarded-Proto. Não exponha a pasta como site estático. O acesso público de clientes exige validação separada. Não confunda domínio configurado com domínio registrado.
7. Verifique marca, ícones, login, MFA, turno, preço, reserva, autorização dos perfis, recuperação e consentimentos antes de abrir. O servidor registra categorias de erro no console sem coletar as mensagens ou nomes. O monitor não cobre o interior do painel isolado nem indisponibilidade total do servidor. Não há envio de alertas.
8. Para atualizar a interface gere em nova pasta, preserve a anterior e substitua somente site após testes. Não reaplique banco.sql. Para voltar, restaure o site anterior e reinicie o processo.

Para conferir o gerador no ambiente de desenvolvimento com Playwright e Chromium execute python3 fase5/nuvem/teste-instalar.py. Não há instalação automática de dependências.
