-- ==========================================================================
--  祝问问生日快乐 · 千禧年博客 —— Supabase 数据结构
--  在 Supabase Dashboard → SQL Editor → 新建查询 → 粘贴本文件 → Run
--  执行一次即可（全部语句都是幂等的，可重复执行）
-- ==========================================================================

-- 1) 留言表 ----------------------------------------------------------------
create table if not exists public.messages (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  face       text default '😀',
  tag        text default '生日快乐',
  body       text not null,
  author_id  text,
  created_at timestamptz not null default now()
);

-- 2) 照片表（留言配图 / 相片簿共用）-----------------------------------------
create table if not exists public.photos (
  id         uuid primary key default gen_random_uuid(),
  path       text,                      -- Storage 里的对象路径（首选）
  data_url   text,                      -- 兜底：直接存 data URL
  kind       text not null default 'msg',  -- msg = 留言配图 / album = 相片簿
  message_id uuid references public.messages(id) on delete cascade,
  author_id  text,                      -- 上传者标识（只有本人能删）
  created_at timestamptz not null default now()
);

alter table public.photos add column if not exists author_id text;

-- 3) 访问计数器（单行）-----------------------------------------------------
create table if not exists public.visit_counter (
  id          int primary key default 1,
  visits      bigint not null default 0,
  today       text,
  today_count bigint not null default 0,
  constraint visit_counter_singleton check (id = 1)
);

insert into public.visit_counter (id, visits, today, today_count)
values (1, 0, current_date::text, 0)
on conflict (id) do nothing;

-- 4) 开启 RLS 并放行「任何人可读、可写」------------------------------------
alter table public.messages      enable row level security;
alter table public.photos        enable row level security;
alter table public.visit_counter enable row level security;

drop policy if exists "messages_public_read"   on public.messages;
drop policy if exists "messages_public_insert" on public.messages;
drop policy if exists "messages_public_update" on public.messages;
drop policy if exists "messages_public_delete" on public.messages;
create policy "messages_public_read"   on public.messages for select to anon, authenticated using (true);
create policy "messages_public_insert" on public.messages for insert to anon, authenticated with check (true);
create policy "messages_public_update" on public.messages for update to anon, authenticated using (true) with check (true);
-- 删除只允许「作者本人」：浏览器会带一个自定义头 x-author-id（自己浏览器里的随机标识）
drop policy if exists "messages_public_delete" on public.messages;
create policy "messages_public_delete" on public.messages for delete to anon, authenticated
  using (author_id = coalesce(nullif(current_setting('request.headers', true), '')::json->>'x-author-id', ''));

drop policy if exists "photos_public_read"   on public.photos;
drop policy if exists "photos_public_insert" on public.photos;
drop policy if exists "photos_public_update" on public.photos;
drop policy if exists "photos_public_delete" on public.photos;
create policy "photos_public_read"   on public.photos for select to anon, authenticated using (true);
create policy "photos_public_insert" on public.photos for insert to anon, authenticated with check (true);
create policy "photos_public_update" on public.photos for update to anon, authenticated using (true) with check (true);
drop policy if exists "photos_public_delete" on public.photos;
create policy "photos_public_delete" on public.photos for delete to anon, authenticated
  using (author_id = coalesce(nullif(current_setting('request.headers', true), '')::json->>'x-author-id', ''));

drop policy if exists "counter_public_read"   on public.visit_counter;
drop policy if exists "counter_public_insert" on public.visit_counter;
drop policy if exists "counter_public_update" on public.visit_counter;
create policy "counter_public_read"   on public.visit_counter for select to anon, authenticated using (true);
create policy "counter_public_insert" on public.visit_counter for insert to anon, authenticated with check (true);
create policy "counter_public_update" on public.visit_counter for update to anon, authenticated using (true) with check (true);

-- 5) 计数自增函数 ----------------------------------------------------------
create or replace function public.bump_counter(p_today text default null)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.visit_counter (id, visits, today, today_count)
  values (1, 1, coalesce(p_today, current_date::text), 1)
  on conflict (id) do update set
    visits      = public.visit_counter.visits + 1,
    today_count = case
                   when public.visit_counter.today = coalesce(p_today, current_date::text)
                     then public.visit_counter.today_count + 1
                   else 1
                 end,
    today       = coalesce(p_today, current_date::text);
$$;

grant execute on function public.bump_counter(text) to anon, authenticated;

-- 6) 照片存储桶（公开读，方便所有人看到照片）------------------------------
insert into storage.buckets (id, name, public)
values ('birthday-photos', 'birthday-photos', true)
on conflict (id) do nothing;

drop policy if exists "photos_storage_read"   on storage.objects;
drop policy if exists "photos_storage_insert" on storage.objects;
drop policy if exists "photos_storage_update" on storage.objects;
drop policy if exists "photos_storage_delete" on storage.objects;
create policy "photos_storage_read"   on storage.objects for select to anon, authenticated using (bucket_id = 'birthday-photos');
create policy "photos_storage_insert" on storage.objects for insert to anon, authenticated with check (bucket_id = 'birthday-photos');
create policy "photos_storage_update" on storage.objects for update to anon, authenticated using (bucket_id = 'birthday-photos') with check (bucket_id = 'birthday-photos');
-- 存储对象路径统一以「上传者标识/」开头，所以只有本人能删自己的照片
create policy "photos_storage_delete" on storage.objects for delete to anon, authenticated
  using (bucket_id = 'birthday-photos'
         and name like coalesce(nullif(current_setting('request.headers', true), '')::json->>'x-author-id', '') || '/%');

-- 7) 表级授权（RLS 策略之外，anon 角色还需要这些 GRANT 才能访问表）--------
grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on table public.messages to anon, authenticated;
grant select, insert, update, delete on table public.photos   to anon, authenticated;
grant select, insert, update         on table public.visit_counter to anon, authenticated;

grant usage, select on all sequences in schema public to anon, authenticated;
grant execute on function public.bump_counter(text) to anon, authenticated;

