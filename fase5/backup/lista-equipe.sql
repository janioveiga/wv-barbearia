-- Apenas na conexão administrativa da cópia isolada. Carregar de fonte independente.
create temporary table wv_equipe_aprovada (
 loja_id uuid not null,
 profissional_id uuid primary key,
 usuario_id uuid unique not null,
 dono boolean not null
);
