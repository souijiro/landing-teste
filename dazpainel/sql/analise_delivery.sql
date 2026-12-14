-- Respostas do fluxo "análise do delivery" (ManyChat → edge function analise-delivery).
-- Tabelas com RLS e sem policies: só a edge function (service role) grava e só a RPC abaixo lê.

create table if not exists public.analise_delivery_cadastros (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  nome_loja text,
  nome text,
  email text,
  telefone text,
  instagram text, -- perfil sem @ (PERFIL_INSTAGRAM do ManyChat)
  mensagem text,
  aceita_marketing boolean not null default false,
  payload jsonb
);
create index if not exists analise_delivery_cadastros_criado_em_idx on public.analise_delivery_cadastros (criado_em desc);
alter table public.analise_delivery_cadastros enable row level security;

-- SHA-256 das chaves aceitas pela edge function (cabeçalho x-api-key).
create table if not exists public.analise_delivery_chaves (
  hash text primary key,
  papel text not null check (papel in ('gravar','ler')),
  criado_em timestamptz not null default now()
);
alter table public.analise_delivery_chaves enable row level security;

-- Leitura pelo painel /daz/painel (mesmo token do painel 'diagdelivery').
create or replace function public.dash_analise_delivery(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform diag_token_ok(p_token);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'criado_em', c.criado_em, 'nome_loja', c.nome_loja, 'nome', c.nome,
      'email', c.email, 'telefone', c.telefone, 'instagram', c.instagram, 'mensagem', c.mensagem,
      'aceita_marketing', c.aceita_marketing, 'analise_feita_em', c.analise_feita_em) order by c.criado_em desc)
    from analise_delivery_cadastros c), '[]'::jsonb);
end;
$$;
revoke all on function public.dash_analise_delivery(uuid) from public;
grant execute on function public.dash_analise_delivery(uuid) to anon;

-- Marcação "análise feita" (botão no painel). A leitura acima passou a devolver 'analise_feita_em'
-- (migration analise_delivery_analise_feita, 11/12/2026).
alter table public.analise_delivery_cadastros add column if not exists analise_feita_em timestamptz;

create or replace function public.dash_analise_delivery_marcar(p_token uuid, p_id uuid, p_feita boolean)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare v timestamptz;
begin
  perform diag_token_ok(p_token);
  update analise_delivery_cadastros
     set analise_feita_em = case when p_feita then coalesce(analise_feita_em, now()) else null end
   where id = p_id
  returning analise_feita_em into v;
  if not found then raise exception 'resposta nao encontrada'; end if;
  return v;
end;
$$;
revoke all on function public.dash_analise_delivery_marcar(uuid, uuid, boolean) from public;
grant execute on function public.dash_analise_delivery_marcar(uuid, uuid, boolean) to anon;
