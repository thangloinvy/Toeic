-- ============================================================================
-- Migration 075: Audition 3D Shop, Coin Wallet & Equipped Accessories
-- Idempotent 100% · Zero-trust RLS · SET search_path = public, extensions
-- ============================================================================

-- 1) Bảng ví xu & tủ đồ Audition 3D của học sinh
create table if not exists public.student_audition_wallets (
  student_id uuid primary key references public.students(id) on delete cascade,
  coins_balance integer not null default 300 check (coins_balance >= 0),
  lifetime_coins_earned integer not null default 300 check (lifetime_coins_earned >= 0),
  owned_item_ids text[] not null default '{}',
  equipped_avatar_id text,
  equipped_accessories jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.student_audition_wallets enable row level security;

revoke all on table public.student_audition_wallets from public, anon, authenticated;
grant select on table public.student_audition_wallets to anon, authenticated;
grant all on table public.student_audition_wallets to service_role;

drop policy if exists "Students read own audition wallet" on public.student_audition_wallets;
create policy "Students read own audition wallet"
  on public.student_audition_wallets
  for select
  to anon, authenticated
  using (student_id = (select public.current_student_id()));

drop policy if exists "Teachers read own students audition wallets" on public.student_audition_wallets;
create policy "Teachers read own students audition wallets"
  on public.student_audition_wallets
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.students s
      where s.id = student_audition_wallets.student_id
        and s.teacher_id = (select auth.uid())
    )
  );

-- 2) Helper nội bộ đảm bảo ví xu được khởi tạo một lần kèm thưởng từ lịch sử chơi trước đó
create or replace function public.ensure_student_audition_wallet(
  p_student_id uuid
)
returns public.student_audition_wallets
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_wallet public.student_audition_wallets%rowtype;
  v_bonus integer := 0;
begin
  select *
  into v_wallet
  from public.student_audition_wallets
  where student_id = p_student_id;

  if found then
    return v_wallet;
  end if;

  select least(1500, coalesce(sum(greatest(20, round(coalesce(gs.score, 0) / 25.0)::integer)), 0))
  into v_bonus
  from public.vocab_game_sessions gs
  where gs.student_id = p_student_id;

  insert into public.student_audition_wallets (
    student_id,
    coins_balance,
    lifetime_coins_earned,
    owned_item_ids,
    equipped_avatar_id,
    equipped_accessories
  )
  values (
    p_student_id,
    300 + v_bonus,
    300 + v_bonus,
    '{}',
    null,
    '{}'::jsonb
  )
  on conflict (student_id) do nothing;

  select *
  into v_wallet
  from public.student_audition_wallets
  where student_id = p_student_id;

  return v_wallet;
end;
$$;

revoke all on function public.ensure_student_audition_wallet(uuid) from public, anon, authenticated;

-- 3) Helper bảng giá vật phẩm chuẩn server-side (8 món mặc định trên GitHub Release)
create or replace function public.lookup_audition_builtin_shop_price(
  p_item_id text
)
returns integer
language sql
immutable
set search_path = public
as $$
  select case p_item_id
    when 'head_neon_headphones' then 150
    when 'head_cyber_visor' then 180
    when 'hand_idol_lightstick' then 200
    when 'head_star_crown' then 220
    when 'aura_star_halo' then 300
    when 'back_crystal_wings' then 420
    when 'avatar_vita' then 500
    when 'avatar_victoria' then 600
    else null
  end;
$$;

revoke all on function public.lookup_audition_builtin_shop_price(text) from public, anon, authenticated;

-- 4) RPC: get_student_audition_shop_state
do $$
declare
  v_proc record;
begin
  for v_proc in
    select p.oid, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'get_student_audition_shop_state'
  loop
    execute format('drop function if exists public.get_student_audition_shop_state(%s) cascade;', v_proc.args);
  end loop;
end $$;

create or replace function public.get_student_audition_shop_state(
  p_pin text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid;
  v_wallet public.student_audition_wallets%rowtype;
begin
  v_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  if v_student_id is null then
    raise exception 'Không xác thực được học sinh.';
  end if;

  v_wallet := public.ensure_student_audition_wallet(v_student_id);

  return jsonb_build_object(
    'coins_balance', v_wallet.coins_balance,
    'lifetime_coins_earned', v_wallet.lifetime_coins_earned,
    'owned_item_ids', to_jsonb(coalesce(v_wallet.owned_item_ids, '{}')),
    'equipped_avatar_id', v_wallet.equipped_avatar_id,
    'equipped_accessories', coalesce(v_wallet.equipped_accessories, '{}'::jsonb)
  );
end;
$$;

revoke all on function public.get_student_audition_shop_state(text) from public;
grant execute on function public.get_student_audition_shop_state(text) to anon, authenticated;

-- 5) RPC: purchase_audition_shop_item
do $$
declare
  v_proc record;
begin
  for v_proc in
    select p.oid, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'purchase_audition_shop_item'
  loop
    execute format('drop function if exists public.purchase_audition_shop_item(%s) cascade;', v_proc.args);
  end loop;
end $$;

create or replace function public.purchase_audition_shop_item(
  p_item_id text,
  p_pin text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid;
  v_teacher_id uuid;
  v_item_id text := trim(coalesce(p_item_id, ''));
  v_price integer;
  v_teacher_avatar_id uuid := null;
  v_wallet public.student_audition_wallets%rowtype;
  v_owned text[];
begin
  v_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  if v_student_id is null then
    raise exception 'Không xác thực được học sinh.';
  end if;

  if v_item_id = '' then
    raise exception 'Thiếu mã vật phẩm.';
  end if;

  select s.teacher_id
  into v_teacher_id
  from public.students s
  where s.id = v_student_id
  limit 1;

  v_price := public.lookup_audition_builtin_shop_price(v_item_id);

  if v_price is null and v_item_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select av.id, av.price_coins
    into v_teacher_avatar_id, v_price
    from public.audition_avatars av
    where av.id = v_item_id::uuid
      and av.teacher_id = v_teacher_id
      and av.is_active = true
      and av.tier = 'shop_premium'
    limit 1;
  end if;

  if v_price is null then
    raise exception 'Vật phẩm không tồn tại hoặc chưa mở bán.';
  end if;

  perform public.ensure_student_audition_wallet(v_student_id);

  select *
  into v_wallet
  from public.student_audition_wallets
  where student_id = v_student_id
  for update;

  v_owned := coalesce(v_wallet.owned_item_ids, '{}');

  if v_item_id = any(v_owned) then
    return jsonb_build_object(
      'already_owned', true,
      'price_paid', 0,
      'coins_balance', v_wallet.coins_balance,
      'lifetime_coins_earned', v_wallet.lifetime_coins_earned,
      'owned_item_ids', to_jsonb(v_owned),
      'equipped_avatar_id', v_wallet.equipped_avatar_id,
      'equipped_accessories', coalesce(v_wallet.equipped_accessories, '{}'::jsonb)
    );
  end if;

  if v_wallet.coins_balance < v_price then
    raise exception 'Không đủ xu để mua vật phẩm này (cần % xu, hiện có % xu).', v_price, v_wallet.coins_balance;
  end if;

  v_owned := array_append(v_owned, v_item_id);

  update public.student_audition_wallets
  set
    coins_balance = coins_balance - v_price,
    owned_item_ids = v_owned,
    updated_at = now()
  where student_id = v_student_id
  returning * into v_wallet;

  if v_teacher_avatar_id is not null then
    update public.audition_avatars
    set
      unlocked_student_ids = case
        when v_student_id = any(coalesce(unlocked_student_ids, '{}')) then unlocked_student_ids
        else array_append(coalesce(unlocked_student_ids, '{}'), v_student_id)
      end,
      updated_at = now()
    where id = v_teacher_avatar_id;
  end if;

  return jsonb_build_object(
    'already_owned', false,
    'price_paid', v_price,
    'coins_balance', v_wallet.coins_balance,
    'lifetime_coins_earned', v_wallet.lifetime_coins_earned,
    'owned_item_ids', to_jsonb(coalesce(v_wallet.owned_item_ids, '{}')),
    'equipped_avatar_id', v_wallet.equipped_avatar_id,
    'equipped_accessories', coalesce(v_wallet.equipped_accessories, '{}'::jsonb)
  );
end;
$$;

revoke all on function public.purchase_audition_shop_item(text, text) from public;
grant execute on function public.purchase_audition_shop_item(text, text) to anon, authenticated;

-- 6) RPC: equip_audition_shop_items
do $$
declare
  v_proc record;
begin
  for v_proc in
    select p.oid, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'equip_audition_shop_items'
  loop
    execute format('drop function if exists public.equip_audition_shop_items(%s) cascade;', v_proc.args);
  end loop;
end $$;

create or replace function public.equip_audition_shop_items(
  p_equipped_avatar_id text default null,
  p_equipped_accessories jsonb default '{}'::jsonb,
  p_pin text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid;
  v_wallet public.student_audition_wallets%rowtype;
  v_owned text[];
  v_slot text;
  v_item_id text;
  v_clean_accessories jsonb := '{}'::jsonb;
  v_avatar_id text := nullif(trim(coalesce(p_equipped_avatar_id, '')), '');
begin
  v_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  if v_student_id is null then
    raise exception 'Không xác thực được học sinh.';
  end if;

  perform public.ensure_student_audition_wallet(v_student_id);

  select *
  into v_wallet
  from public.student_audition_wallets
  where student_id = v_student_id
  for update;

  v_owned := coalesce(v_wallet.owned_item_ids, '{}');

  foreach v_slot in array array['head', 'back', 'hand', 'aura']
  loop
    v_item_id := nullif(trim(coalesce(p_equipped_accessories ->> v_slot, '')), '');
    if v_item_id is not null then
      if not (v_item_id = any(v_owned)) then
        raise exception 'Bạn chưa sở hữu vật phẩm %.', v_item_id;
      end if;
      v_clean_accessories := jsonb_set(v_clean_accessories, array[v_slot], to_jsonb(v_item_id));
    end if;
  end loop;

  update public.student_audition_wallets
  set
    equipped_avatar_id = v_avatar_id,
    equipped_accessories = v_clean_accessories,
    updated_at = now()
  where student_id = v_student_id
  returning * into v_wallet;

  return jsonb_build_object(
    'coins_balance', v_wallet.coins_balance,
    'lifetime_coins_earned', v_wallet.lifetime_coins_earned,
    'owned_item_ids', to_jsonb(coalesce(v_wallet.owned_item_ids, '{}')),
    'equipped_avatar_id', v_wallet.equipped_avatar_id,
    'equipped_accessories', coalesce(v_wallet.equipped_accessories, '{}'::jsonb)
  );
end;
$$;

revoke all on function public.equip_audition_shop_items(text, jsonb, text) from public;
grant execute on function public.equip_audition_shop_items(text, jsonb, text) to anon, authenticated;

-- 7) RPC: award_audition_match_coins
do $$
declare
  v_proc record;
begin
  for v_proc in
    select p.oid, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'award_audition_match_coins'
  loop
    execute format('drop function if exists public.award_audition_match_coins(%s) cascade;', v_proc.args);
  end loop;
end $$;

create or replace function public.award_audition_match_coins(
  p_score integer,
  p_accuracy integer,
  p_is_completed boolean default true,
  p_beat_rival boolean default false,
  p_max_combo integer default 0,
  p_pin text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid;
  v_wallet public.student_audition_wallets%rowtype;
  v_score integer := greatest(0, coalesce(p_score, 0));
  v_accuracy integer := greatest(0, least(100, coalesce(p_accuracy, 0)));
  v_combo integer := greatest(0, coalesce(p_max_combo, 0));
  v_reward integer := 0;
begin
  v_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  if v_student_id is null then
    raise exception 'Không xác thực được học sinh.';
  end if;

  if not coalesce(p_is_completed, false) then
    if v_score > 0 then
      v_reward := greatest(10, least(40, round(v_score / 150.0)::integer));
    end if;
  else
    v_reward := 35 + least(120, round(v_score / 100.0)::integer);
    if v_accuracy >= 85 then
      v_reward := v_reward + 25;
    elsif v_accuracy >= 70 then
      v_reward := v_reward + 12;
    end if;
    if coalesce(p_beat_rival, false) then
      v_reward := v_reward + 30;
    end if;
    if v_combo >= 8 then
      v_reward := v_reward + 20;
    elsif v_combo >= 4 then
      v_reward := v_reward + 10;
    end if;
    v_reward := least(240, v_reward);
  end if;

  perform public.ensure_student_audition_wallet(v_student_id);

  update public.student_audition_wallets
  set
    coins_balance = coins_balance + v_reward,
    lifetime_coins_earned = lifetime_coins_earned + v_reward,
    updated_at = now()
  where student_id = v_student_id
  returning * into v_wallet;

  return jsonb_build_object(
    'coins_awarded', v_reward,
    'coins_balance', v_wallet.coins_balance,
    'lifetime_coins_earned', v_wallet.lifetime_coins_earned
  );
end;
$$;

revoke all on function public.award_audition_match_coins(integer, integer, boolean, boolean, integer, text) from public;
grant execute on function public.award_audition_match_coins(integer, integer, boolean, boolean, integer, text) to anon, authenticated;

notify pgrst, 'reload schema';
