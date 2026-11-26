-- 감정 일기장 DB 구조 (Supabase SQL Editor에서 한 번 실행)
-- 모든 읽기·쓰기는 FastAPI 서버가 service_role 키로 하고, 권한 확인은 서버 코드(permissions.py)가 한다.
-- 그래서 표마다 RLS를 켜고 anon·authenticated 정책은 만들지 않는다
-- → 화면의 공개 키(anon)로는 표를 직접 읽거나 쓸 수 없다.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[가-힣A-Za-z0-9_]{1,12}#[0-9]{4}$'),
  avatar_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.diaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  content text not null check (char_length(content) between 1 and 5000),
  image_url text,
  visibility text not null default 'private' check (visibility in ('private', 'friends')),
  created_at timestamptz not null default now()
);
create index if not exists diaries_user_created on public.diaries (user_id, created_at desc);

create table if not exists public.emotions (
  id uuid primary key default gen_random_uuid(),
  diary_id uuid not null references public.diaries (id) on delete cascade,
  label text not null check (label in ('기쁨', '슬픔', '분노', '평온', '불안')),
  score int not null check (score between 0 and 100),
  unique (diary_id, label)
);

create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,   -- 요청한 사람
  friend_id uuid not null references public.profiles (id) on delete cascade, -- 요청 받은 사람
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  check (user_id <> friend_id)
);
create unique index if not exists friendships_pair on public.friendships (least(user_id, friend_id), greatest(user_id, friend_id));

create table if not exists public.story_views (
  diary_id uuid not null references public.diaries (id) on delete cascade,
  viewer_id uuid not null references public.profiles (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (diary_id, viewer_id)
);

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 30),
  description text,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists public.group_diaries (
  group_id uuid not null references public.groups (id) on delete cascade,
  diary_id uuid not null references public.diaries (id) on delete cascade,
  posted_at timestamptz not null default now(),
  primary key (group_id, diary_id)
);

-- RLS 켜기 + 화면 키로는 접근 못 하게
do $$
declare t text;
begin
  foreach t in array array['profiles','diaries','emotions','friendships','story_views','groups','group_members','group_diaries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- 사진 저장소 (공개 버킷: 주소를 아는 사람만 볼 수 있게 무작위 파일 이름을 쓴다)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('diary-images', 'diary-images', true, 5242880, array['image/png','image/jpeg','image/gif','image/webp'])
on conflict (id) do nothing;
