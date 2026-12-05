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
      'aceita_marketing', c.aceita_marketing) order by c.criado_em desc)
    from analise_delivery_cadastros c), '[]'::jsonb);
end;
$$;
revoke all on function public.dash_analise_delivery(uuid) from public;
grant execute on function public.dash_analise_delivery(uuid) to anon;
