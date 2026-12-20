-- ============================================================================
-- Migration 076: Standardized "Sao Từ Vựng (★)" Economy & Anti-Farming Caps
-- - Starter gift: 40 ★ + retroactive history bonus capped at 150 ★ (max 190 ★)
-- - 3-Tier prices: 350 / 420 / 480 / 780 / 1050 / 1600 / 2000 / 2400 ★
-- - Daily caps (Asia/Ho_Chi_Minh): Flashcard SRS 60 ★ + Vocab Games 60 ★
-- - Recall multipliers (Audition): full_visible 0.45 / warmup_hint 1.0 / battle_recall 1.5
-- - Streak bonus: +15 ★ (Day 3x) / +35 ★ (Day 7x) when daily total >= 30 ★
-- Idempotent 100% · Zero-trust RLS · SET search_path = public, extensions
-- ============================================================================

-- 1) Mở rộng bảng ví Sao Từ Vựng (giữ tên bảng cũ để không phá dữ liệu/migration 075)
alter table public.student_audition_wallets
  add column if not exists daily_cap_date text not null default '',
  add column if not exists daily_srs_earned integer not null default 0 check (daily_srs_earned >= 0),
  add column if not exists daily_game_earned integer not null default 0 check (daily_game_earned >= 0),
  add column if not exists daily_srs_card_ids text[] not null default '{}',
  add column if not exists study_streak_days integer not null default 0 check (study_streak_days >= 0),
  add column if not exists last_streak_date text not null default '';

alter table public.student_audition_wallets
  alter column coins_balance set default 40,
  alter column lifetime_coins_earned set default 40;

-- Chuẩn hóa lại các ví cũ chưa mua đồ & chưa áp dụng cap ngày của bản 075 về tối đa 190 ★
update public.student_audition_wallets
set
  coins_balance = least(coins_balance, 190),
  lifetime_coins_earned = least(lifetime_coins_earned, 190),
  updated_at = now()
where coalesce(array_length(owned_item_ids, 1), 0) = 0
  and daily_cap_date = ''
  and coins_balance > 190;

-- 2) Cập nhật bảng giá 3 tầng chuẩn server-side (Sao Từ Vựng ★)
create or replace function public.lookup_audition_builtin_shop_price(
  p_item_id text
)
returns integer
language sql
immutable
set search_path = public
as $$
  select case p_item_id
    -- Tier 1 · Khởi đầu (~3–4 ngày học đều)
    when 'head_neon_headphones' then 350
    when 'head_cyber_visor' then 420
    when 'hand_idol_lightstick' then 480
    -- Tier 2 · Trung cấp (~7–10 ngày học đều)
    when 'head_star_crown' then 780
    when 'aura_star_halo' then 1050
    -- Tier 3 · Cực phẩm / VIP (~2–3 tuần học đều)
    when 'back_crystal_wings' then 1600
    when 'avatar_vita' then 2000
    when 'avatar_victoria' then 2400
    else null
  end;
$$;

revoke all on function public.lookup_audition_builtin_shop_price(text) from public, anon, authenticated;

-- 3) Helper ngày Việt Nam (Asia/Ho_Chi_Minh)
create or replace function public.vocab_star_vn_today()
returns text
language sql
stable
set search_path = public
as $$
  select to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD');
$$;

revoke all on function public.vocab_star_vn_today() from public, anon, authenticated;

-- 4) Helper khởi tạo ví: 40 ★ quà làm quen + thưởng hồi tố lịch sử tối đa 150 ★ (max 190 ★)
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
  v_game_bonus integer := 0;
  v_srs_bonus integer := 0;
  v_retro_bonus integer := 0;
  v_today text := public.vocab_star_vn_today();
begin
  select *
  into v_wallet
  from public.student_audition_wallets
  where student_id = p_student_id;

  if found then
    return v_wallet;
  end if;

  select coalesce(sum(greatest(5, least(20, round(coalesce(gs.score, 0) / 250.0)::integer))), 0)
  into v_game_bonus
  from public.vocab_game_sessions gs
  where gs.student_id = p_student_id;

  select coalesce(count(*) * 3, 0)
  into v_srs_bonus
  from public.vocab_cards vc
  where vc.student_id = p_student_id
    and vc.mastery_level >= 1;

  v_retro_bonus := least(150, v_game_bonus + v_srs_bonus);

  insert into public.student_audition_wallets (
    student_id,
    coins_balance,
    lifetime_coins_earned,
    owned_item_ids,
    equipped_avatar_id,
    equipped_accessories,
    daily_cap_date,
    daily_srs_earned,
    daily_game_earned,
    daily_srs_card_ids,
    study_streak_days,
    last_streak_date
  )
  values (
    p_student_id,
    40 + v_retro_bonus,
    40 + v_retro_bonus,
    '{}',
    null,
    '{}'::jsonb,
    v_today,
    0,
    0,
    '{}',
    0,
    ''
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

-- 5) Helper rollover giới hạn ngày (reset SRS/Game/card dedupe khi sang ngày mới theo giờ VN)
create or replace function public.rollover_vocab_star_wallet_day(
  p_student_id uuid
)
returns public.student_audition_wallets
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_today text := public.vocab_star_vn_today();
  v_wallet public.student_audition_wallets%rowtype;
begin
  v_wallet := public.ensure_student_audition_wallet(p_student_id);

  if v_wallet.daily_cap_date is distinct from v_today then
    update public.student_audition_wallets
    set
      daily_cap_date = v_today,
      daily_srs_earned = 0,
      daily_game_earned = 0,
      daily_srs_card_ids = '{}',
      updated_at = now()
    where student_id = p_student_id
    returning * into v_wallet;
  end if;

  return v_wallet;
end;
$$;

revoke all on function public.rollover_vocab_star_wallet_day(uuid) from public, anon, authenticated;

-- 6) Helper tính thưởng chuỗi ngày học (1 lần/ngày khi tổng ngày >= 30 ★)
create or replace function public.maybe_apply_vocab_star_streak(
  p_student_id uuid
)
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_today text := public.vocab_star_vn_today();
  v_yesterday text := to_char((now() at time zone 'Asia/Ho_Chi_Minh') - interval '1 day', 'YYYY-MM-DD');
  v_wallet public.student_audition_wallets%rowtype;
  v_next_streak integer := 1;
  v_bonus integer := 0;
begin
  select *
  into v_wallet
  from public.student_audition_wallets
  where student_id = p_student_id
  for update;

  if not found then
    return 0;
  end if;

  if v_wallet.last_streak_date = v_today then
    return 0;
  end if;

  if (coalesce(v_wallet.daily_srs_earned, 0) + coalesce(v_wallet.daily_game_earned, 0)) < 30 then
    return 0;
  end if;

  if v_wallet.last_streak_date = v_yesterday then
    v_next_streak := coalesce(v_wallet.study_streak_days, 0) + 1;
  else
    v_next_streak := 1;
  end if;

  if v_next_streak % 7 = 0 then
    v_bonus := 35;
  elsif v_next_streak % 3 = 0 then
    v_bonus := 15;
  else
    v_bonus := 0;
  end if;

  update public.student_audition_wallets
  set
    study_streak_days = v_next_streak,
    last_streak_date = v_today,
    coins_balance = coins_balance + v_bonus,
    lifetime_coins_earned = lifetime_coins_earned + v_bonus,
    updated_at = now()
  where student_id = p_student_id;

  return v_bonus;
end;
$$;

revoke all on function public.maybe_apply_vocab_star_streak(uuid) from public, anon, authenticated;

-- 7) Helper format JSON trả về thống nhất
create or replace function public.format_vocab_star_wallet_json(
  p_wallet public.student_audition_wallets
)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select jsonb_build_object(
    'coins_balance', p_wallet.coins_balance,
    'lifetime_coins_earned', p_wallet.lifetime_coins_earned,
    'owned_item_ids', to_jsonb(coalesce(p_wallet.owned_item_ids, '{}')),
    'equipped_avatar_id', p_wallet.equipped_avatar_id,
    'equipped_accessories', coalesce(p_wallet.equipped_accessories, '{}'::jsonb),
    'daily_cap_date', coalesce(p_wallet.daily_cap_date, ''),
    'daily_srs_earned', coalesce(p_wallet.daily_srs_earned, 0),
    'daily_srs_cap', 60,
    'daily_game_earned', coalesce(p_wallet.daily_game_earned, 0),
    'daily_game_cap', 60,
    'study_streak_days', coalesce(p_wallet.study_streak_days, 0)
  );
$$;

revoke all on function public.format_vocab_star_wallet_json(public.student_audition_wallets) from public, anon, authenticated;

-- 8) Cập nhật RPC get_student_audition_shop_state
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

  v_wallet := public.rollover_vocab_star_wallet_day(v_student_id);
  return public.format_vocab_star_wallet_json(v_wallet);
end;
$$;

revoke all on function public.get_student_audition_shop_state(text) from public;
grant execute on function public.get_student_audition_shop_state(text) to anon, authenticated;

-- 9) Cập nhật RPC purchase_audition_shop_item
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

  perform public.rollover_vocab_star_wallet_day(v_student_id);

  select *
  into v_wallet
  from public.student_audition_wallets
  where student_id = v_student_id
  for update;

  v_owned := coalesce(v_wallet.owned_item_ids, '{}');

  if v_item_id = any(v_owned) then
    return public.format_vocab_star_wallet_json(v_wallet) || jsonb_build_object(
      'already_owned', true,
      'price_paid', 0
    );
  end if;

  if v_wallet.coins_balance < v_price then
    raise exception 'Không đủ Sao Từ Vựng để mua vật phẩm này (cần % ★, hiện có % ★).', v_price, v_wallet.coins_balance;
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

  return public.format_vocab_star_wallet_json(v_wallet) || jsonb_build_object(
    'already_owned', false,
    'price_paid', v_price
  );
end;
$$;

revoke all on function public.purchase_audition_shop_item(text, text) from public;
grant execute on function public.purchase_audition_shop_item(text, text) to anon, authenticated;

-- 10) Cập nhật RPC equip_audition_shop_items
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

  perform public.rollover_vocab_star_wallet_day(v_student_id);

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

  return public.format_vocab_star_wallet_json(v_wallet);
end;
$$;

revoke all on function public.equip_audition_shop_items(text, jsonb, text) from public;
grant execute on function public.equip_audition_shop_items(text, jsonb, text) to anon, authenticated;

-- 11) Cập nhật RPC award_audition_match_coins (drop overload 6 tham số cũ phòng PGRST203)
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
  p_prompt_mode text default 'warmup_hint',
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
  v_accuracy integer := greatest(0, least(100, coalesce(p_accuracy, 0)));
  v_combo integer := greatest(0, coalesce(p_max_combo, 0));
  v_mode text := coalesce(nullif(trim(p_prompt_mode), ''), 'warmup_hint');
  v_mult numeric := 1.0;
  v_base integer := 12;
  v_raw integer := 0;
  v_remaining integer := 0;
  v_reward integer := 0;
  v_streak_bonus integer := 0;
  v_capped boolean := false;
  v_reason text := null;
begin
  v_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  if v_student_id is null then
    raise exception 'Không xác thực được học sinh.';
  end if;

  perform public.rollover_vocab_star_wallet_day(v_student_id);

  select *
  into v_wallet
  from public.student_audition_wallets
  where student_id = v_student_id
  for update;

  v_remaining := greatest(0, 60 - coalesce(v_wallet.daily_game_earned, 0));

  if not coalesce(p_is_completed, false) then
    v_reason := 'incomplete';
  elsif v_accuracy < 60 then
    v_reason := 'low_accuracy';
  elsif v_remaining <= 0 then
    v_capped := true;
    v_reason := 'daily_cap';
  else
    if v_accuracy >= 90 then
      v_base := v_base + 10;
    elsif v_accuracy >= 75 then
      v_base := v_base + 6;
    else
      v_base := v_base + 2;
    end if;

    if coalesce(p_beat_rival, false) then
      v_base := v_base + 5;
    end if;

    if v_combo >= 8 then
      v_base := v_base + 5;
    elsif v_combo >= 4 then
      v_base := v_base + 2;
    end if;

    v_mult := case v_mode
      when 'full_visible' then 0.45
      when 'battle_recall' then 1.5
      else 1.0
    end;

    v_raw := greatest(1, round(v_base * v_mult)::integer);
    v_reward := least(v_remaining, v_raw);
    if v_reward < v_raw then
      v_capped := true;
      v_reason := 'daily_cap';
    end if;

    update public.student_audition_wallets
    set
      coins_balance = coins_balance + v_reward,
      lifetime_coins_earned = lifetime_coins_earned + v_reward,
      daily_game_earned = daily_game_earned + v_reward,
      updated_at = now()
    where student_id = v_student_id
    returning * into v_wallet;

    v_streak_bonus := public.maybe_apply_vocab_star_streak(v_student_id);

    select *
    into v_wallet
    from public.student_audition_wallets
    where student_id = v_student_id;
  end if;

  return jsonb_build_object(
    'coins_awarded', v_reward,
    'streak_bonus', v_streak_bonus,
    'coins_balance', v_wallet.coins_balance,
    'lifetime_coins_earned', v_wallet.lifetime_coins_earned,
    'daily_srs_earned', v_wallet.daily_srs_earned,
    'daily_srs_cap', 60,
    'daily_game_earned', v_wallet.daily_game_earned,
    'daily_game_cap', 60,
    'study_streak_days', v_wallet.study_streak_days,
    'capped_out', v_capped,
    'reason', v_reason
  );
end;
$$;

revoke all on function public.award_audition_match_coins(integer, integer, boolean, boolean, integer, text, text) from public;
grant execute on function public.award_audition_match_coins(integer, integer, boolean, boolean, integer, text, text) to anon, authenticated;

-- 12) RPC MỚI: award_vocab_srs_stars (Flashcard SRS, khử trùng lặp thẻ/ngày, trần 60 ★/ngày)
do $$
declare
  v_proc record;
begin
  for v_proc in
    select p.oid, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'award_vocab_srs_stars'
  loop
    execute format('drop function if exists public.award_vocab_srs_stars(%s) cascade;', v_proc.args);
  end loop;
end $$;

create or replace function public.award_vocab_srs_stars(
  p_card_id uuid,
  p_grade_choice text,
  p_typed_correct boolean default false,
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
  v_card_key text := p_card_id::text;
  v_choice text := lower(trim(coalesce(p_grade_choice, '')));
  v_remaining integer := 0;
  v_raw integer := 0;
  v_reward integer := 0;
  v_streak_bonus integer := 0;
  v_capped boolean := false;
  v_reason text := null;
begin
  v_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  if v_student_id is null then
    raise exception 'Không xác thực được học sinh.';
  end if;

  perform public.rollover_vocab_star_wallet_day(v_student_id);

  select *
  into v_wallet
  from public.student_audition_wallets
  where student_id = v_student_id
  for update;

  v_remaining := greatest(0, 60 - coalesce(v_wallet.daily_srs_earned, 0));

  if v_card_key = any(coalesce(v_wallet.daily_srs_card_ids, '{}')) then
    v_reason := 'duplicate';
  elsif v_choice not in ('hard', 'good', 'easy') then
    v_reason := 'forgot';
  elsif v_remaining <= 0 then
    v_capped := true;
    v_reason := 'daily_cap';
  else
    v_raw := case when v_choice = 'hard' then 2 else 3 end;
    if coalesce(p_typed_correct, false) then
      v_raw := v_raw + 1;
    end if;

    v_reward := least(v_remaining, v_raw);
    if v_reward < v_raw then
      v_capped := true;
      v_reason := 'daily_cap';
    end if;

    update public.student_audition_wallets
    set
      coins_balance = coins_balance + v_reward,
      lifetime_coins_earned = lifetime_coins_earned + v_reward,
      daily_srs_earned = daily_srs_earned + v_reward,
      daily_srs_card_ids = array_append(coalesce(daily_srs_card_ids, '{}'), v_card_key),
      updated_at = now()
    where student_id = v_student_id
    returning * into v_wallet;

    v_streak_bonus := public.maybe_apply_vocab_star_streak(v_student_id);

    select *
    into v_wallet
    from public.student_audition_wallets
    where student_id = v_student_id;
  end if;

  return jsonb_build_object(
    'coins_awarded', v_reward,
    'streak_bonus', v_streak_bonus,
    'coins_balance', v_wallet.coins_balance,
    'lifetime_coins_earned', v_wallet.lifetime_coins_earned,
    'daily_srs_earned', v_wallet.daily_srs_earned,
    'daily_srs_cap', 60,
    'daily_game_earned', v_wallet.daily_game_earned,
    'daily_game_cap', 60,
    'study_streak_days', v_wallet.study_streak_days,
    'capped_out', v_capped,
    'reason', v_reason
  );
end;
$$;

revoke all on function public.award_vocab_srs_stars(uuid, text, boolean, text) from public;
grant execute on function public.award_vocab_srs_stars(uuid, text, boolean, text) to anon, authenticated;

-- 13) RPC MỚI: award_vocab_game_stars (4 game từ vựng còn lại, chung trần 60 ★/ngày)
do $$
declare
  v_proc record;
begin
  for v_proc in
    select p.oid, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'award_vocab_game_stars'
  loop
    execute format('drop function if exists public.award_vocab_game_stars(%s) cascade;', v_proc.args);
  end loop;
end $$;

create or replace function public.award_vocab_game_stars(
  p_game_type text,
  p_accuracy numeric,
  p_duration_seconds integer,
  p_source_mode text default 'due_or_weak',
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
  v_game text := lower(trim(coalesce(p_game_type, '')));
  v_acc numeric := case when p_accuracy is null then 100 else greatest(0, least(100, p_accuracy)) end;
  v_dur integer := greatest(0, coalesce(p_duration_seconds, 0));
  v_is_typing boolean := false;
  v_remaining integer := 0;
  v_raw integer := 0;
  v_reward integer := 0;
  v_streak_bonus integer := 0;
  v_capped boolean := false;
  v_reason text := null;
begin
  v_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  if v_student_id is null then
    raise exception 'Không xác thực được học sinh.';
  end if;

  if v_game not in ('word_search', 'match', 'gravity', 'word_scramble') then
    raise exception 'Loại trò chơi không hợp lệ.';
  end if;

  perform public.rollover_vocab_star_wallet_day(v_student_id);

  select *
  into v_wallet
  from public.student_audition_wallets
  where student_id = v_student_id
  for update;

  v_remaining := greatest(0, 60 - coalesce(v_wallet.daily_game_earned, 0));

  if v_dur < 15 then
    v_reason := 'too_short';
  elsif v_acc < 60 then
    v_reason := 'low_accuracy';
  elsif v_remaining <= 0 then
    v_capped := true;
    v_reason := 'daily_cap';
  else
    v_is_typing := v_game in ('gravity', 'word_scramble');
    v_raw := case when v_is_typing then 18 else 12 end;

    if v_acc >= 90 then
      v_raw := v_raw + case when v_is_typing then 8 else 6 end;
    elsif v_acc >= 75 then
      v_raw := v_raw + case when v_is_typing then 4 else 3 end;
    end if;

    if coalesce(p_source_mode, 'due_or_weak') = 'due_or_weak' then
      v_raw := v_raw + case when v_is_typing then 4 else 3 end;
    end if;

    v_reward := least(v_remaining, v_raw);
    if v_reward < v_raw then
      v_capped := true;
      v_reason := 'daily_cap';
    end if;

    update public.student_audition_wallets
    set
      coins_balance = coins_balance + v_reward,
      lifetime_coins_earned = lifetime_coins_earned + v_reward,
      daily_game_earned = daily_game_earned + v_reward,
      updated_at = now()
    where student_id = v_student_id
    returning * into v_wallet;

    v_streak_bonus := public.maybe_apply_vocab_star_streak(v_student_id);

    select *
    into v_wallet
    from public.student_audition_wallets
    where student_id = v_student_id;
  end if;

  return jsonb_build_object(
    'coins_awarded', v_reward,
    'streak_bonus', v_streak_bonus,
    'coins_balance', v_wallet.coins_balance,
    'lifetime_coins_earned', v_wallet.lifetime_coins_earned,
    'daily_srs_earned', v_wallet.daily_srs_earned,
    'daily_srs_cap', 60,
    'daily_game_earned', v_wallet.daily_game_earned,
    'daily_game_cap', 60,
    'study_streak_days', v_wallet.study_streak_days,
    'capped_out', v_capped,
    'reason', v_reason
  );
end;
$$;

revoke all on function public.award_vocab_game_stars(text, numeric, integer, text, text) from public;
grant execute on function public.award_vocab_game_stars(text, numeric, integer, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
