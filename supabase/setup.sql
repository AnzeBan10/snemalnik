-- SnemalniZapiski: tabela za profile (zapiski, pogovori, nastavitve, šifriran Gemini ključ).
-- Vsak uporabnik vidi in spreminja samo svoje vrstice (vrstična varnost).
create table if not exists public.docs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind    text   not null,                 -- 'note' | 'chat' | 'meta'
  id      text   not null,
  ts      bigint not null,                 -- čas zadnje spremembe (ms); novejši zmaga
  del     boolean not null default false,  -- izbrisano (nagrobnik)
  data    jsonb,
  primary key (user_id, kind, id)
);
alter table public.docs enable row level security;
drop policy if exists "own rows" on public.docs;
create policy "own rows" on public.docs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.docs to authenticated;
