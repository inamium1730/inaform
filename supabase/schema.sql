-- Inaform Supabase Schema & RLS Policies
-- Supabase SQL Editor でそのまま実行してください。

create extension if not exists pgcrypto;

-- JWT の user_metadata から Discord Snowflake ID を取得するヘルパー
create or replace function public.current_discord_id()
returns text
language sql
stable
as $$
    select coalesce(
        auth.jwt() -> 'user_metadata' ->> 'provider_id',
        auth.jwt() -> 'user_metadata' ->> 'sub'
    );
$$;

-- 1. Discord ユーザープロフィール管理テーブル
create table if not exists public.users (
    discord_id varchar(24) primary key,
    display_name varchar(64) not null,
    avatar_url text,
    updated_at timestamptz not null default timezone('utc', now())
);

alter table public.users enable row level security;

drop policy if exists "Allow public read access on users" on public.users;
create policy "Allow public read access on users"
    on public.users
    for select
    using (true);

drop policy if exists "Allow own user insert" on public.users;
create policy "Allow own user insert"
    on public.users
    for insert
    with check (
        auth.uid() is not null
        and discord_id = public.current_discord_id()
    );

drop policy if exists "Allow own user update" on public.users;
create policy "Allow own user update"
    on public.users
    for update
    using (
        auth.uid() is not null
        and discord_id = public.current_discord_id()
    )
    with check (
        auth.uid() is not null
        and discord_id = public.current_discord_id()
    );

-- 2. 公開フォームテーブル（最大有効期限 30 日・公開後編集不可）
create table if not exists public.forms (
    id text primary key,
    creator_discord_id varchar(24) not null references public.users(discord_id),
    title varchar(120) not null,
    description text not null default '',
    fields jsonb not null,
    allow_edit boolean not null default true,
    result_visibility text not null default 'creator'
        check (result_visibility in ('creator', 'respondents', 'public')),
    created_at timestamptz not null default timezone('utc', now()),
    expires_at timestamptz not null,
    check (expires_at > created_at and expires_at <= created_at + interval '30 days')
);

create index if not exists idx_forms_creator on public.forms (creator_discord_id, expires_at);
create index if not exists idx_forms_expires_at on public.forms (expires_at);

alter table public.forms enable row level security;

-- 有効期限内のフォームのみ参照可能（期限切れはアクセス不可）
drop policy if exists "Allow read active forms" on public.forms;
create policy "Allow read active forms"
    on public.forms
    for select
    using (expires_at > timezone('utc', now()));

-- ログインユーザー本人のフォームのみ公開可能（最大30日間）
drop policy if exists "Allow insert own active forms" on public.forms;
create policy "Allow insert own active forms"
    on public.forms
    for insert
    with check (
        auth.uid() is not null
        and creator_discord_id = public.current_discord_id()
        and expires_at > timezone('utc', now())
        and expires_at <= timezone('utc', now()) + interval '30 days'
    );

-- 公開後の編集禁止のため UPDATE ポリシーは作成しない

-- 作成者による手動終了（削除）のみ許可
drop policy if exists "Allow delete own forms" on public.forms;
create policy "Allow delete own forms"
    on public.forms
    for delete
    using (
        auth.uid() is not null
        and creator_discord_id = public.current_discord_id()
    );

-- 3. フォーム回答テーブル（1人1回答を UNIQUE 制約で強制）
create table if not exists public.responses (
    id uuid primary key default gen_random_uuid(),
    form_id text not null references public.forms(id) on delete cascade,
    respondent_discord_id varchar(24) not null references public.users(discord_id),
    answers jsonb not null,
    created_at timestamptz not null default timezone('utc', now()),
    updated_at timestamptz not null default timezone('utc', now()),
    unique (form_id, respondent_discord_id)
);

create index if not exists idx_responses_form_id on public.responses (form_id);

alter table public.responses enable row level security;

-- responses の RLS 無限再帰を防ぐための SECURITY DEFINER 関数
create or replace function public.has_user_responded(target_form_id text, target_discord_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.responses r
        where r.form_id = target_form_id
          and r.respondent_discord_id = target_discord_id
    );
$$;

-- 有効期限内のフォームに対してのみ1件目の回答を挿入可能
drop policy if exists "Allow insert response on active form" on public.responses;
create policy "Allow insert response on active form"
    on public.responses
    for insert
    with check (
        auth.uid() is not null
        and respondent_discord_id = public.current_discord_id()
        and exists (
            select 1
            from public.forms f
            where f.id = form_id
              and f.expires_at > timezone('utc', now())
        )
    );

-- allow_edit = true かつ有効期限内のフォームに対して本人の回答のみ更新可能
drop policy if exists "Allow update own response when allowed" on public.responses;
create policy "Allow update own response when allowed"
    on public.responses
    for update
    using (
        auth.uid() is not null
        and respondent_discord_id = public.current_discord_id()
        and exists (
            select 1
            from public.forms f
            where f.id = form_id
              and f.expires_at > timezone('utc', now())
              and f.allow_edit = true
        )
    )
    with check (
        auth.uid() is not null
        and respondent_discord_id = public.current_discord_id()
        and exists (
            select 1
            from public.forms f
            where f.id = form_id
              and f.expires_at > timezone('utc', now())
              and f.allow_edit = true
        )
    );

-- 有効期限内フォームについて、本人・作成者・公開設定に応じて回答閲覧を許可
drop policy if exists "Allow read responses by visibility" on public.responses;
create policy "Allow read responses by visibility"
    on public.responses
    for select
    using (
        exists (
            select 1
            from public.forms f
            where f.id = form_id
              and f.expires_at > timezone('utc', now())
              and (
                  respondent_discord_id = public.current_discord_id()
                  or f.creator_discord_id = public.current_discord_id()
                  or f.result_visibility = 'public'
                  or (
                      f.result_visibility = 'respondents'
                      and public.has_user_responded(form_id, public.current_discord_id())
                  )
              )
        )
    );

-- 期限切れフォームの自動削除関数（クライアント起動時または pg_cron から呼び出し）
create or replace function public.purge_expired_forms()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    deleted_count integer;
begin
    delete from public.forms
    where expires_at <= timezone('utc', now());

    get diagnostics deleted_count = row_count;
    return deleted_count;
end;
$$;

grant execute on function public.purge_expired_forms() to anon, authenticated;

-- ロール権限付与（SQL Editor 作成テーブルに対する anon / authenticated のアクセス許可）
grant usage on schema public to anon, authenticated;
grant select on public.users to anon, authenticated;
grant insert, update on public.users to authenticated;
grant select on public.forms to anon, authenticated;
grant insert, delete on public.forms to authenticated;
grant select, insert, update on public.responses to authenticated;
grant execute on function public.current_discord_id() to anon, authenticated;
grant execute on function public.has_user_responded(text, text) to anon, authenticated;
