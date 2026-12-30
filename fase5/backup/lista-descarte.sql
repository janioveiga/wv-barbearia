-- A lista externa aprovada vale somente para a conexão atual.
create temporary table wv_descartes (
 loja_id uuid not null,
 cliente_id uuid not null,
 protocolo uuid primary key,
 unique(loja_id,cliente_id)
);
