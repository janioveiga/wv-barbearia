"""Produz SQL para um projeto novo, sem abrir conexão ou armazenar credenciais."""
import json,sys,uuid,re,base64,subprocess
from pathlib import Path
from decimal import Decimal
base=Path(__file__).resolve().parent

def texto(v,n):
    if not isinstance(v,str) or not v.strip() or len(v)>n or not v.isprintable():
        raise ValueError('Nome vazio, longo ou com caracteres de controle.')
    return ' '.join(v.split())

def gerar(cfg,*,inicio=540,fim=1140):
    if not isinstance(cfg,dict) or set(cfg)-{'cor','faixa'}!={'barbearia','responsavel','conta','servicos'}:
        raise ValueError('Informe apenas barbearia, responsavel, conta e servicos.')
    loja=texto(cfg['barbearia'],60)
    dono=texto(cfg['responsavel'],40)
    conta=uuid.UUID(texto(cfg['conta'],36))
    if not isinstance(cfg['servicos'],list) or not 1<=len(cfg['servicos'])<=50:
        raise ValueError('Informe de 1 a 50 serviços iniciais.')
    if type(inicio)!=int or type(fim)!=int or not 0<=inicio<fim<=1439:
        raise ValueError('Confira início e fim do turno.')
    catalogo={}
    for item in cfg['servicos']:
        if not isinstance(item,dict) or set(item)!={'nome','minutos','valor'}:
            raise ValueError('Confira os campos do serviço.')
        nome=texto(item['nome'],40)
        dur=item['minutos']
        preco=item['valor']
        if type(dur)!=int or not 1<=dur<=fim-inicio-5:
            raise ValueError('O serviço precisa caber no turno inicial com 5 minutos de preparo.')
        if not isinstance(preco,str) or not re.fullmatch(r'[0-9]{1,7}[.,][0-9]{2}',preco):
            raise ValueError('Informe o preço como texto em reais, por exemplo 45,00.')
        centavos=int(Decimal(preco.replace(',','.'))*100)
        if not centavos or nome.casefold() in catalogo:
            raise ValueError('Confira serviços repetidos ou preço zero.')
        catalogo[nome.casefold()]=dict(nome=nome,minutos=dur,centavos=centavos)
    dados=base64.b64encode(json.dumps(dict(loja=loja,dono=dono,turno=dict(start=inicio,end=fim,step=10,prep=5,lead=0,cancel=2),servicos=list(catalogo.values()))).encode()).decode()
    partes=["""begin;
set local lock_timeout='5s';
do $$ begin
 if to_regclass('public.lojas') is not null or to_regnamespace('wv_interno') is not null then
 raise exception 'VEGA_BASE_EXISTENTE'; end if;
end $$;"""]
    for f in sorted((base/'../../fase4/supabase/migrations').glob('00[1-5]_*.sql'))+[base/'piloto.sql',base/'mfa.sql']:
        partes.append(f.read_text())
    partes.append(subprocess.check_output(['bash',str(base/'completar-privado.sh')],text=True))
    partes.append(f"""do $$
declare
 cfg jsonb:=convert_from(decode('{dados}','base64'),'UTF8')::jsonb;
 titular uuid:='{conta}';
 unidade uuid;
begin
 perform 1 from auth.users where id=titular and email_confirmed_at is not null for share;
 if not found then raise exception 'VEGA_CONTA_NAO_CONFIRMADA'; end if;
 insert into public.lojas(nome,aberta) values(cfg->>'loja',false) returning id into unidade;
 insert into public.profissionais(loja_id,usuario_id,nome,dono) values(unidade,titular,cfg->>'dono',true);
 insert into wv_interno.turnos(loja_id,profissional_id,dados,alterado_por)
 select unidade,id,cfg->'turno',titular from public.profissionais where loja_id=unidade and dono;
 insert into public.servicos(loja_id,nome,duracao,preco)
 select unidade,nome,minutos,centavos from jsonb_to_recordset(cfg->'servicos') as s(nome text,minutos int,centavos int);
end $$;
commit;""")
    script='\n'.join(partes)
    if len(re.findall(r'(?im)^(?:begin|commit);\s*$',script))!=2:
        raise ValueError('Transação inesperada. Revise os arquivos de instalação.')
    return script

if __name__=='__main__':
    try:
        print(gerar(json.load(sys.stdin)))
    except ValueError as erro:
        sys.exit(str(erro))
