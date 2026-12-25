-- WV • dinheiro em centavos, duração e preparo em minutos.
create extension if not exists btree_gist;
create schema wv_interno;
revoke all on schema wv_interno from public, anon, authenticated;

create table public.lojas (
    id uuid primary key default gen_random_uuid(),
    nome text not null check (btrim(nome) <> ''),
    aberta boolean not null default false
);

create table public.profissionais (
    id uuid primary key default gen_random_uuid(),
    loja_id uuid not null references public.lojas,
    usuario_id uuid not null,
    nome text not null check (btrim(nome) <> ''),
    dono boolean not null default false,
    unique (loja_id,usuario_id), unique (loja_id,id)
);
create index on public.profissionais(usuario_id);

create table public.clientes (
    id uuid primary key default gen_random_uuid(),
    loja_id uuid not null references public.lojas,
    nome text not null check (btrim(nome) <> ''),
    email text check (email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
    telefone text check (telefone ~ '^[+]55[1-9][0-9][2-9][0-9]{7,8}$'),
    usuario_id uuid,
    cadastrado_por uuid default auth.uid(),
    check (num_nonnulls(email,telefone) >= 1),
    unique (loja_id,id), unique (loja_id,email), unique (loja_id,telefone),
    unique (loja_id,usuario_id)
);
create index on public.clientes(usuario_id);

create function wv_interno.normalizar() returns trigger
language plpgsql set search_path = '' as $$
begin
    new.email := nullif(lower(btrim(new.email)),'');
    new.telefone := nullif(btrim(new.telefone),'');
    if new.telefone is not null then
        new.telefone := regexp_replace(new.telefone,'[ ().-]','','g');
        if new.telefone ~ '^[0-9]{10,11}$' then
            new.telefone := '+55' || new.telefone;
        elsif new.telefone ~ '^55[0-9]{10,11}$' then
            new.telefone := '+' || new.telefone;
        end if;
    end if;
    return new;
end $$;
create trigger normalizar before insert or update on public.clientes
for each row execute function wv_interno.normalizar();

create table public.servicos (
    id uuid primary key default gen_random_uuid(),
    loja_id uuid not null references public.lojas,
    nome text not null check (btrim(nome) <> ''),
    preco integer not null check(preco >= 0),
    duracao integer not null check(duracao between 1 and 1440),
    preparo integer not null default 0 check(preparo between 0 and 1440),
    unique (loja_id,id)
);

-- O indicador de funcionamento não bloqueia reservas. Sobreposições são
-- barradas no próprio banco, inclusive quando dois pedidos chegam juntos.
create table public.reservas (
    id uuid primary key default gen_random_uuid(),
    loja_id uuid not null references public.lojas,
    profissional_id uuid not null,
    cliente_id uuid not null,
    servico_id uuid not null,
    inicio timestamptz not null check(isfinite(inicio)),
    status text not null default 'agendado' check(status in
        ('agendado','iniciado','concluido','falta','cancelado')),
    preco integer not null, duracao integer not null, preparo integer not null,
    periodo tstzrange not null,
    foreign key (loja_id,profissional_id) references public.profissionais(loja_id,id),
    foreign key (loja_id,cliente_id) references public.clientes(loja_id,id),
    foreign key (loja_id,servico_id) references public.servicos(loja_id,id),
    exclude using gist (profissional_id with =, periodo with &&)
        where (status not in ('cancelado','falta'))
);
create index on public.reservas(loja_id,profissional_id,inicio);
create index on public.reservas(loja_id,cliente_id);
create index on public.reservas(loja_id,servico_id);

create table public.historico (
    id uuid primary key default gen_random_uuid(),
    reserva_id uuid not null references public.reservas,
    autor uuid, anterior text, novo text not null,
    alterado_em timestamptz not null default clock_timestamp()
);
create index on public.historico(reserva_id,alterado_em);

create table public.recebimentos (
    reserva_id uuid primary key references public.reservas,
    recebido_em timestamptz not null default now() check(isfinite(recebido_em))
);

create function wv_interno.reservar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if tg_op='INSERT' then
        select preco,duracao,preparo into strict new.preco,new.duracao,new.preparo
          from public.servicos where loja_id=new.loja_id and id=new.servico_id;
    end if;
    new.periodo := tstzrange(new.inicio,new.inicio + make_interval(mins => new.duracao+new.preparo),'[)');
    return new;
end $$;
create trigger reservar before insert or update on public.reservas
for each row execute function wv_interno.reservar();

create function wv_interno.registrar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if tg_op='INSERT' or old.status is distinct from new.status then
        insert into public.historico(reserva_id,autor,anterior,novo)
        values (new.id,auth.uid(),old.status,new.status);
    end if;
    return new;
end $$;
create trigger registrar after insert or update on public.reservas
for each row execute function wv_interno.registrar();

create function wv_interno.receber() returns trigger
language plpgsql set search_path = '' as $$
begin
    if not exists(select 1 from public.reservas r where r.id=new.reserva_id
                  and r.status='concluido' for update) then
        raise exception 'Somente atendimentos concluídos podem ser recebidos.' using errcode='23514';
    end if;
    return new;
end $$;
create trigger receber before insert on public.recebimentos
for each row execute function wv_interno.receber();

create table public.despesas (
    id uuid primary key default gen_random_uuid(),
    loja_id uuid not null references public.lojas,
    categoria text not null check(categoria in ('Aluguel','Água e energia','Internet',
        'Produtos','Equipamentos','Manutenção','Impostos','Outras despesas')),
    descricao text,
    valor integer not null check(valor>0),
    data date not null default (now() at time zone 'America/Sao_Paulo')::date
);
create index on public.despesas(loja_id,data);
create table public.metas (
    loja_id uuid not null references public.lojas,
    mes date not null check(extract(day from mes)=1),
    valor integer not null check(valor>=0),
    primary key(loja_id,mes)
);

-- As consultas abaixo evitam que as políticas consultem a si mesmas.
create function wv_interno.equipe(loja uuid, profissional uuid default null, somente_dono boolean default false)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists(select from public.profissionais p where p.loja_id=loja
        and p.usuario_id=auth.uid()
        and (p.dono or (not somente_dono and (profissional is null or profissional=p.id))))
$$;
create function wv_interno.cliente(loja uuid, pessoa uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists(select from public.clientes c where c.loja_id=loja
        and c.usuario_id=auth.uid() and (pessoa is null or pessoa=c.id))
$$;
revoke all on all functions in schema wv_interno from public, anon, authenticated;
grant usage on schema wv_interno to authenticated;
grant execute on function wv_interno.equipe(uuid,uuid,boolean),wv_interno.cliente(uuid,uuid) to authenticated;

-- Apenas a própria conta com telefone ou e-mail já confirmado pelo Supabase.
create function public.vincular_cliente(cadastro uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
    update public.clientes c set usuario_id=u.id
      from auth.users u
     where u.id=auth.uid() and c.id=cadastro and c.usuario_id is null
       and ((u.email_confirmed_at is not null and c.email=lower(btrim(u.email)))
         or (u.phone_confirmed_at is not null and c.telefone='+'||ltrim(u.phone,'+')));
    return found;
end $$;
revoke all on function public.vincular_cliente(uuid) from public,anon,authenticated;
grant execute on function public.vincular_cliente(uuid) to authenticated;

alter table public.lojas enable row level security;
alter table public.profissionais enable row level security;
alter table public.clientes enable row level security;
alter table public.servicos enable row level security;
alter table public.reservas enable row level security;
alter table public.historico enable row level security;
alter table public.recebimentos enable row level security;
alter table public.despesas enable row level security;
alter table public.metas enable row level security;

revoke all on public.lojas,public.profissionais,public.clientes,public.servicos,public.reservas,
    public.historico,public.recebimentos,public.despesas,public.metas from public,anon,authenticated;
grant select on public.lojas,public.profissionais,public.clientes,public.servicos,public.reservas,
    public.historico,public.recebimentos,public.despesas,public.metas to authenticated;
grant update(aberta,nome) on public.lojas to authenticated;
grant insert(id,loja_id,nome,telefone,email),update(nome,telefone,email) on public.clientes to authenticated;
grant insert,update(nome,preco,duracao,preparo) on public.servicos to authenticated;
grant insert(id,loja_id,profissional_id,cliente_id,servico_id,inicio,status),update(status) on public.reservas to authenticated;
grant insert on public.recebimentos,public.despesas,public.metas to authenticated;
grant update(valor) on public.metas to authenticated;

create policy ver on public.lojas for select to authenticated
    using (wv_interno.equipe(id) or wv_interno.cliente(id));
create policy editar on public.lojas for update to authenticated
    using (wv_interno.equipe(id,null,true));
create policy ver on public.profissionais for select to authenticated
    using (wv_interno.equipe(loja_id,id));
create policy ver on public.clientes for select to authenticated
    using (usuario_id=auth.uid() or wv_interno.equipe(loja_id,null,true)
        or (wv_interno.equipe(loja_id) and (cadastrado_por=auth.uid() or exists (
          select from public.reservas r where r.cliente_id=clientes.id
            and wv_interno.equipe(r.loja_id,r.profissional_id)))));
create policy criar on public.clientes for insert to authenticated
    with check (wv_interno.equipe(loja_id) and usuario_id is null);
create policy editar on public.clientes for update to authenticated
    using (wv_interno.equipe(loja_id,null,true) and usuario_id is null);
create policy ver on public.servicos for select to authenticated
    using (wv_interno.equipe(loja_id) or wv_interno.cliente(loja_id));
create policy gerenciar on public.servicos for all to authenticated
    using (wv_interno.equipe(loja_id,null,true));
create policy ver on public.reservas for select to authenticated
    using (wv_interno.equipe(loja_id,profissional_id) or wv_interno.cliente(loja_id,cliente_id));
create policy criar on public.reservas for insert to authenticated
    with check (status='agendado' and (wv_interno.equipe(loja_id,profissional_id)
        or wv_interno.cliente(loja_id,cliente_id)));
create policy alterar on public.reservas for update to authenticated
    using (wv_interno.equipe(loja_id,profissional_id));
create policy ver on public.historico for select to authenticated
    using (exists(select from public.reservas r where r.id=reserva_id
        and wv_interno.equipe(r.loja_id,r.profissional_id)));
create policy acessar on public.recebimentos for all to authenticated
    using (exists(select from public.reservas r where r.id=reserva_id
        and wv_interno.equipe(r.loja_id,r.profissional_id)));
create policy gerenciar on public.despesas for all to authenticated
    using (wv_interno.equipe(loja_id,null,true));
create policy gerenciar on public.metas for all to authenticated
    using (wv_interno.equipe(loja_id,null,true));

-- Reversões preservam o lançamento original para conciliação.
-- Os valores só entram nos totais enquanto a reserva estiver concluída.
create view public.relatorio_diario with (security_invoker=true) as
select loja_id,profissional_id,dia,
    count(*) filter(where status='concluido') atendimentos,
    count(*) filter(where status='falta') faltas,
    count(*) filter(where status='cancelado') cancelamentos,
    coalesce(sum(preco) filter(where status='concluido'),0) faturamento,
    coalesce(sum(preco) filter(where status='recebido'),0) caixa
from (
    select loja_id,profissional_id,(inicio at time zone 'America/Sao_Paulo')::date dia,status,preco
      from public.reservas where wv_interno.equipe(loja_id,profissional_id)
    union all
    select r.loja_id,r.profissional_id,(p.recebido_em at time zone 'America/Sao_Paulo')::date,'recebido'::text as status,r.preco
      from public.recebimentos p join public.reservas r on r.id=p.reserva_id
     where r.status='concluido'
) movimentos group by loja_id,profissional_id,dia;
revoke all on public.relatorio_diario from public,anon,authenticated;
grant select on public.relatorio_diario to authenticated;

-- Para contas vinculadas, só copiamos o contato já confirmado no provedor.
-- Mantemos o outro contato e o identificador que preserva as reservas.
create function public.atualizar_contato(cadastro uuid, campo text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
    update public.clientes c set
        email = case when campo='email' then u.email else c.email end,
        telefone = case when campo='telefone' then u.phone else c.telefone end
      from auth.users u
     where u.id=auth.uid() and c.id=cadastro and c.usuario_id=u.id
       and ((campo='email' and u.email_confirmed_at is not null and btrim(u.email)<>'')
         or (campo='telefone' and u.phone_confirmed_at is not null and btrim(u.phone)<>''));
    return found;
end $$;
revoke all on function public.atualizar_contato(uuid,text) from public,anon,authenticated;
grant execute on function public.atualizar_contato(uuid,text) to authenticated;
