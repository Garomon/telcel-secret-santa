// Esquema del intercambio (Postgres 15+). Es la ÚNICA fuente de la lógica:
// lo usan igual la API (api/rpc.js), el modo demo del navegador y las pruebas.
// Es idempotente: se puede correr varias veces sin perder datos.
//
// Reglas de diseño:
//  - Nadie lee tablas: todo pasa por funciones ix.* que devuelven jsonb.
//  - Las funciones nunca lanzan errores esperados: devuelven {ok:false,error}.
//    (Así los contadores de intentos fallidos no se deshacen con un rollback.)
//  - Ninguna función devuelve a quién le tocó quién, salvo ix.me (sólo lo tuyo)
//    e ix.admin_party (el día del intercambio; deja huella pública).

export const SCHEMA_VERSION = '2026.4';

const SQL = String.raw`
create schema if not exists ix;

-- Las funciones se recrean completas en cada instalación: así no sobreviven
-- versiones viejas con otra lista de argumentos.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'ix'
  loop
    execute 'drop function if exists ' || r.sig || ' cascade';
  end loop;
end $$;

create table if not exists ix.meta (
  k text primary key,
  v text not null
);

create table if not exists ix.event (
  id                 int primary key default 1 check (id = 1),
  cfg                jsonb not null default '{}'::jsonb,
  join_code          text not null,
  admin_hash         text,
  admin_salt         text,
  drawn_at           timestamptz,
  draw_count         int not null default 0,
  party_opened_at    timestamptz,
  created_at         timestamptz not null default now()
);

create table if not exists ix.participant (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  name_key      text not null unique,
  pin_hash      text,
  pin_salt      text,
  pin_reset_at  timestamptz,
  confirmed_at  timestamptz,
  ficha         jsonb not null default '{}'::jsonb,
  ficha_at      timestamptz,
  assigned_to   uuid references ix.participant(id) on delete set null,
  revealed_at   timestamptz,
  gift_ready_at timestamptz,
  created_at    timestamptz not null default now()
);

create table if not exists ix.session (
  token_hash     text primary key,
  participant_id uuid not null references ix.participant(id) on delete cascade,
  created_at     timestamptz not null default now()
);

create table if not exists ix.exclusion (
  a uuid not null references ix.participant(id) on delete cascade,
  b uuid not null references ix.participant(id) on delete cascade,
  primary key (a, b),
  check (a < b)
);

create table if not exists ix.question (
  id          bigint generated always as identity primary key,
  giver_id    uuid not null references ix.participant(id) on delete cascade,
  receiver_id uuid not null references ix.participant(id) on delete cascade,
  q           text not null,
  a           text,
  asked_at    timestamptz not null default now(),
  answered_at timestamptz
);

-- Sesiones de quien organiza (se guarda sólo la huella de la ficha).
create table if not exists ix.admin_session (
  token_hash text primary key,
  created_at timestamptz not null default now()
);

-- Intentos fallidos por persona y por red (la API manda una huella de la IP).
create table if not exists ix.throttle (
  k            text primary key,
  fails        int not null default 0,
  lockouts     int not null default 0,
  locked_until timestamptz,
  updated_at   timestamptz not null default now()
);

alter table ix.event       add column if not exists draw_count int not null default 0;
alter table ix.participant add column if not exists pin_reset_at timestamptz;

alter table ix.admin_session enable row level security;
alter table ix.throttle      enable row level security;
alter table ix.meta        enable row level security;
alter table ix.event       enable row level security;
alter table ix.participant enable row level security;
alter table ix.session     enable row level security;
alter table ix.exclusion   enable row level security;
alter table ix.question    enable row level security;

-- ───────────────────────── utilidades ─────────────────────────

create or replace function ix._h(t text) returns text
language sql immutable as $$
  select encode(sha256(convert_to(t, 'UTF8')), 'hex')
$$;

create or replace function ix._rand() returns text
language sql volatile as $$
  select replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
$$;

create or replace function ix._new_code() returns text
language sql volatile as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
  from generate_series(1, 6)
$$;

create or replace function ix._uuid(t text) returns uuid
language plpgsql immutable as $$
begin
  return t::uuid;
exception when others then
  return null;
end $$;

create or replace function ix._err(code text) returns jsonb
language sql immutable as $$
  select jsonb_build_object('ok', false, 'error', code)
$$;

create or replace function ix._name(t text) returns text
language sql immutable as $$
  select left(trim(regexp_replace(coalesce(t, ''), '\s+', ' ', 'g')), 30)
$$;

create or replace function ix._weak_pin(p text) returns boolean
language sql immutable as $$
  select p ~ '^(.)\1\1\1$'
      or p in ('1234', '4321', '2580', '0852', '0123', '1212', '6969', '2025', '2026', '2027')
$$;

create or replace function ix._clean_arr(a jsonb, max_n int, max_len int) returns jsonb
language plpgsql immutable as $$
declare r jsonb;
begin
  if a is null or jsonb_typeof(a) <> 'array' then
    return '[]'::jsonb;
  end if;
  select coalesce(jsonb_agg(v order by o), '[]'::jsonb) into r
  from (
    select left(trim(x), max_len) as v, o
    from jsonb_array_elements_text(a) with ordinality as t(x, o)
    where length(trim(coalesce(x, ''))) > 0
    order by o
    limit max_n
  ) s;
  return r;
end $$;

create or replace function ix._clean_ficha(f jsonb) returns jsonb
language plpgsql immutable as $$
declare link text;
begin
  if f is null or jsonb_typeof(f) <> 'object' then
    return '{}'::jsonb;
  end if;
  link := trim(coalesce(f->>'link', ''));
  if link !~* '^https?://' then
    link := '';
  end if;
  return jsonb_build_object(
    'tipos',  ix._clean_arr(f->'tipos', 10, 40),
    'colors', ix._clean_arr(f->'colors', 14, 24),
    'drinks', ix._clean_arr(f->'drinks', 8, 24),
    'size',   left(trim(coalesce(f->>'size', '')), 24),
    'avoid',  left(trim(coalesce(f->>'avoid', '')), 240),
    'note',   left(trim(coalesce(f->>'note', '')), 400),
    'link',   left(link, 400)
  );
end $$;

create or replace function ix._ficha_ok(f jsonb) returns boolean
language sql immutable as $$
  select coalesce(jsonb_array_length(case when jsonb_typeof(f->'tipos') = 'array' then f->'tipos' else '[]'::jsonb end), 0) > 0
      or length(coalesce(f->>'note', '')) > 0
      or length(coalesce(f->>'size', '')) > 0
$$;

create or replace function ix._default_cfg() returns jsonb
language sql immutable as $$
  select jsonb_build_object(
    'name', 'Intercambio MarTech 2026',
    'theme', 'Termos',
    'emoji', '☕',
    'desc', 'Este año el regalo es un termo o algo parecido: vaso térmico, taza o botella.',
    'budget_min', null,
    'budget_max', null,
    'date', null,
    'place', '',
    'rules', '',
    'tipos', jsonb_build_array('Termo para café', 'Vaso con popote', 'Botella para agua', 'Taza térmica', 'Termo para comida', 'Sorpréndeme'),
    'ask_size', true,
    'ask_colors', true,
    'ask_drinks', true
  )
$$;

create or replace function ix._clean_cfg(base jsonb, p jsonb) returns jsonb
language plpgsql stable as $$
declare
  r jsonb := base;
  k text;
  d timestamptz;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    return r;
  end if;
  foreach k in array array['name', 'theme', 'emoji', 'desc', 'place', 'rules'] loop
    if p ? k then
      r := r || jsonb_build_object(k, left(trim(coalesce(p->>k, '')),
        case k when 'name' then 60 when 'theme' then 40 when 'emoji' then 8
               when 'desc' then 300 when 'place' then 120 else 1200 end));
    end if;
  end loop;
  foreach k in array array['budget_min', 'budget_max'] loop
    if p ? k then
      if jsonb_typeof(p->k) = 'number' and (p->>k)::numeric between 0 and 100000 then
        r := r || jsonb_build_object(k, round((p->>k)::numeric));
      else
        r := r || jsonb_build_object(k, null);
      end if;
    end if;
  end loop;
  if p ? 'date' then
    if jsonb_typeof(p->'date') = 'null' or length(coalesce(p->>'date', '')) = 0 then
      r := r || jsonb_build_object('date', null);
    else
      begin
        d := (p->>'date')::timestamptz;
        if d >= timestamptz '2000-01-01' and d < timestamptz '2100-01-01' then
          r := r || jsonb_build_object('date', to_char(d at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
        end if;
      exception when others then
        null;
      end;
    end if;
  end if;
  foreach k in array array['ask_size', 'ask_colors', 'ask_drinks'] loop
    if p ? k and jsonb_typeof(p->k) = 'boolean' then
      r := r || jsonb_build_object(k, p->k);
    end if;
  end loop;
  if p ? 'tipos' then
    r := r || jsonb_build_object('tipos', ix._clean_arr(p->'tipos', 10, 40));
  end if;
  if length(coalesce(r->>'name', '')) = 0 then
    r := r || jsonb_build_object('name', base->>'name');
  end if;
  if length(coalesce(r->>'theme', '')) = 0 then
    r := r || jsonb_build_object('theme', base->>'theme');
  end if;
  return r;
end $$;

create or replace function ix._code_ok(p_code text) returns boolean
language sql stable as $$
  select exists (
    select 1 from ix.event
    where id = 1 and join_code = upper(trim(coalesce(p_code, '')))
  )
$$;

create or replace function ix._who(p_session text) returns uuid
language sql stable as $$
  select participant_id from ix.session where token_hash = ix._h(coalesce(p_session, ''))
$$;

create or replace function ix._new_session(pid uuid) returns text
language plpgsql volatile as $$
declare tok text := ix._rand();
begin
  delete from ix.session where participant_id = pid and created_at < now() - interval '90 days';
  insert into ix.session (token_hash, participant_id) values (ix._h(tok), pid);
  return tok;
end $$;

create or replace function ix._ipkey(p_ip text) returns text
language sql immutable as $$
  select coalesce(nullif(left(regexp_replace(coalesce(p_ip, ''), '[^0-9a-zA-Z]', '', 'g'), 40), ''), '-')
$$;

-- Segundos de bloqueo que le faltan a una llave (0 = libre).
create or replace function ix._thr_wait(p_k text) returns int
language sql stable as $$
  select coalesce((
    select greatest(0, ceil(extract(epoch from (t.locked_until - now())))::int)
    from ix.throttle t
    where t.k = p_k and t.locked_until is not null
  ), 0)
$$;

-- Anota una falla. Al llegar a p_max bloquea, y cada bloqueo dura 4 veces más
-- que el anterior (tope: 24 h). Devuelve {left} o, si ya bloqueó, {wait}.
create or replace function ix._thr_fail(p_k text, p_max int, p_base_secs int) returns jsonb
language plpgsql volatile as $$
declare
  t ix.throttle;
  secs int;
begin
  delete from ix.throttle where updated_at < now() - interval '3 days';
  insert into ix.throttle (k) values (p_k) on conflict (k) do nothing;
  select * into t from ix.throttle where k = p_k for update;
  if t.fails + 1 >= p_max then
    secs := least(86400, p_base_secs * (4 ^ least(t.lockouts, 6))::int);
    update ix.throttle
       set fails = 0, lockouts = lockouts + 1,
           locked_until = now() + make_interval(secs => secs), updated_at = now()
     where k = p_k;
    return jsonb_build_object('wait', secs);
  end if;
  update ix.throttle set fails = fails + 1, updated_at = now() where k = p_k;
  return jsonb_build_object('left', p_max - (t.fails + 1));
end $$;

create or replace function ix._thr_ok(p_k text) returns void
language sql volatile as $$
  delete from ix.throttle where k = p_k
$$;

-- Devuelve null si la ficha de quien organiza es válida; si no, el código de error.
-- De paso toma el candado del evento: dos acciones de organizador no se cruzan.
create or replace function ix._admin(p_tok text) returns text
language plpgsql volatile as $$
declare e ix.event;
begin
  select * into e from ix.event where id = 1 for update;
  if e.admin_hash is null then
    return 'no_admin';
  end if;
  if not exists (
    select 1 from ix.admin_session
    where token_hash = ix._h(coalesce(p_tok, ''))
      and created_at > now() - interval '30 days'
  ) then
    return 'bad_pass';
  end if;
  return null;
end $$;

-- Sorteo: un solo círculo (A→B→C→…→A). Nadie se regala a sí mismo, no hay
-- parejas cruzadas y la entrega del día sale en cadena. Respeta exclusiones.
create or replace function ix._draw(p_ids uuid[]) returns boolean
language plpgsql volatile as $$
declare
  n int := coalesce(array_length(p_ids, 1), 0);
  v uuid[];
  i int;
  ok boolean;
  attempt int;
  x uuid;
  y uuid;
begin
  if n < 2 then
    return false;
  end if;
  for attempt in 1..4000 loop
    select array_agg(u order by gen_random_uuid()) into v from unnest(p_ids) as t(u);
    ok := true;
    for i in 1..n loop
      x := v[i];
      y := v[(i % n) + 1];
      if exists (select 1 from ix.exclusion e where e.a = least(x, y) and e.b = greatest(x, y)) then
        ok := false;
        exit;
      end if;
    end loop;
    if ok then
      for i in 1..n loop
        update ix.participant set assigned_to = v[(i % n) + 1] where id = v[i];
      end loop;
      return true;
    end if;
  end loop;
  return false;
end $$;

-- ───────────────────────── participantes ─────────────────────────

create or replace function ix.state(p_code text) returns jsonb
language plpgsql stable as $$
declare e ix.event;
begin
  if not ix._code_ok(p_code) then
    return ix._err('bad_code');
  end if;
  select * into e from ix.event where id = 1;
  return jsonb_build_object(
    'ok', true,
    'now', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'event', e.cfg || jsonb_build_object(
      'drawn', e.drawn_at is not null,
      'draws', e.draw_count,
      'party_opened_at', e.party_opened_at
    ),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'claimed', p.pin_hash is not null,
        'confirmed', p.confirmed_at is not null,
        'in_draw', p.assigned_to is not null,
        'ready', p.gift_ready_at is not null,
        'pin_reset_at', p.pin_reset_at
      ) order by p.name_key)
      from ix.participant p
    ), '[]'::jsonb),
    'exclusions', coalesce((
      select jsonb_agg(jsonb_build_array(q.n1, q.n2) order by q.k1, q.k2)
      from (
        select case when pa.name_key <= pb.name_key then pa.name else pb.name end as n1,
               case when pa.name_key <= pb.name_key then pb.name else pa.name end as n2,
               least(pa.name_key, pb.name_key) as k1,
               greatest(pa.name_key, pb.name_key) as k2
        from ix.exclusion x
        join ix.participant pa on pa.id = x.a
        join ix.participant pb on pb.id = x.b
      ) q
    ), '[]'::jsonb)
  );
end $$;

create or replace function ix.claim(p_code text, p_id text, p_pin text) returns jsonb
language plpgsql volatile as $$
declare
  p ix.participant;
  salt text;
begin
  if not ix._code_ok(p_code) then
    return ix._err('bad_code');
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    return ix._err('pin_format');
  end if;
  if ix._weak_pin(p_pin) then
    return ix._err('pin_weak');
  end if;
  select * into p from ix.participant where id = ix._uuid(p_id) for update;
  if not found then
    return ix._err('not_found');
  end if;
  if p.pin_hash is not null then
    return ix._err('taken');
  end if;
  salt := ix._rand();
  update ix.participant
     set pin_salt = salt, pin_hash = ix._h(salt || ':' || p_pin)
   where id = p.id;
  delete from ix.throttle where k like 'pin:' || p.id::text || ':%';
  return jsonb_build_object('ok', true, 'session', ix._new_session(p.id), 'id', p.id);
end $$;

create or replace function ix.login(p_code text, p_id text, p_pin text, p_ip text) returns jsonb
language plpgsql volatile as $$
declare
  p ix.participant;
  k text;
  w int;
  r jsonb;
begin
  if not ix._code_ok(p_code) then
    return ix._err('bad_code');
  end if;
  select * into p from ix.participant where id = ix._uuid(p_id) for update;
  if not found then
    return ix._err('not_found');
  end if;
  if p.pin_hash is null then
    return ix._err('unclaimed');
  end if;
  k := 'pin:' || p.id::text || ':' || ix._ipkey(p_ip);
  w := ix._thr_wait(k);
  if w > 0 then
    return jsonb_build_object('ok', false, 'error', 'locked', 'wait', w);
  end if;
  if p_pin is null or ix._h(p.pin_salt || ':' || p_pin) <> p.pin_hash then
    r := ix._thr_fail(k, 5, 300);
    if r ? 'wait' then
      return jsonb_build_object('ok', false, 'error', 'locked', 'wait', r->'wait');
    end if;
    return jsonb_build_object('ok', false, 'error', 'bad_pin', 'left', r->'left');
  end if;
  perform ix._thr_ok(k);
  return jsonb_build_object('ok', true, 'session', ix._new_session(p.id), 'id', p.id);
end $$;

create or replace function ix.logout(p_code text, p_session text) returns jsonb
language plpgsql volatile as $$
begin
  delete from ix.session where token_hash = ix._h(coalesce(p_session, ''));
  return jsonb_build_object('ok', true);
end $$;

create or replace function ix.me(p_code text, p_session text) returns jsonb
language plpgsql stable as $$
declare
  pid uuid;
  p ix.participant;
  m ix.participant;
  e ix.event;
  v_match jsonb := null;
  v_out jsonb := '[]'::jsonb;
  v_in jsonb;
begin
  if not ix._code_ok(p_code) then
    return ix._err('bad_code');
  end if;
  pid := ix._who(p_session);
  if pid is null then
    return ix._err('bad_session');
  end if;
  select * into p from ix.participant where id = pid;
  select * into e from ix.event where id = 1;
  if e.drawn_at is not null and p.assigned_to is not null then
    select * into m from ix.participant where id = p.assigned_to;
    v_match := jsonb_build_object('name', m.name, 'ficha', m.ficha, 'ficha_at', m.ficha_at);
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', q.id, 'q', q.q, 'a', q.a, 'asked_at', q.asked_at, 'answered_at', q.answered_at
           ) order by q.id), '[]'::jsonb)
      into v_out
      from ix.question q
     where q.giver_id = pid and q.receiver_id = p.assigned_to;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', q.id, 'q', q.q, 'a', q.a, 'asked_at', q.asked_at, 'answered_at', q.answered_at
         ) order by q.id), '[]'::jsonb)
    into v_in
    from ix.question q
   where q.receiver_id = pid;
  return jsonb_build_object(
    'ok', true,
    'me', jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'confirmed', p.confirmed_at is not null,
      'ficha', p.ficha,
      'in_draw', p.assigned_to is not null,
      'revealed', p.revealed_at is not null,
      'ready', p.gift_ready_at is not null
    ),
    'match', v_match,
    'outbox', v_out,
    'inbox', v_in
  );
end $$;

-- p_confirm: true = participo · false = ya no participo · null = sólo guardo la ficha
create or replace function ix.save_ficha(p_code text, p_session text, p_ficha jsonb, p_confirm boolean) returns jsonb
language plpgsql volatile as $$
declare
  pid uuid;
  p ix.participant;
  e ix.event;
begin
  if not ix._code_ok(p_code) then
    return ix._err('bad_code');
  end if;
  pid := ix._who(p_session);
  if pid is null then
    return ix._err('bad_session');
  end if;
  select * into e from ix.event where id = 1 for share;
  select * into p from ix.participant where id = pid for update;
  if e.drawn_at is not null then
    if p_confirm is false and p.assigned_to is not null then
      return ix._err('drawn');
    end if;
    if p_confirm is true and p.assigned_to is null then
      return ix._err('drawn');
    end if;
  end if;
  update ix.participant
     set ficha = case when p_ficha is null then ficha else ix._clean_ficha(p_ficha) end,
         ficha_at = case when p_ficha is null then ficha_at else now() end,
         confirmed_at = case
           when p_confirm is true then coalesce(confirmed_at, now())
           when p_confirm is false then null
           else confirmed_at end
   where id = pid;
  return jsonb_build_object('ok', true);
end $$;

create or replace function ix.reveal(p_code text, p_session text) returns jsonb
language plpgsql volatile as $$
declare pid uuid;
begin
  if not ix._code_ok(p_code) then
    return ix._err('bad_code');
  end if;
  pid := ix._who(p_session);
  if pid is null then
    return ix._err('bad_session');
  end if;
  update ix.participant set revealed_at = coalesce(revealed_at, now())
   where id = pid and assigned_to is not null;
  return jsonb_build_object('ok', true);
end $$;

create or replace function ix.ready(p_code text, p_session text, p_ready boolean) returns jsonb
language plpgsql volatile as $$
declare pid uuid;
begin
  if not ix._code_ok(p_code) then
    return ix._err('bad_code');
  end if;
  pid := ix._who(p_session);
  if pid is null then
    return ix._err('bad_session');
  end if;
  update ix.participant
     set gift_ready_at = case when p_ready is true then coalesce(gift_ready_at, now()) else null end
   where id = pid and assigned_to is not null;
  return jsonb_build_object('ok', true);
end $$;

-- Pregunta anónima de quien regala a quien recibe.
create or replace function ix.ask(p_code text, p_session text, p_text text) returns jsonb
language plpgsql volatile as $$
declare
  pid uuid;
  p ix.participant;
  t text := left(trim(coalesce(p_text, '')), 240);
begin
  if not ix._code_ok(p_code) then
    return ix._err('bad_code');
  end if;
  pid := ix._who(p_session);
  if pid is null then
    return ix._err('bad_session');
  end if;
  select * into p from ix.participant where id = pid;
  if p.assigned_to is null then
    return ix._err('no_match');
  end if;
  if length(t) = 0 then
    return ix._err('empty');
  end if;
  if (select count(*) from ix.question q where q.giver_id = pid) >= 10 then
    return ix._err('too_many');
  end if;
  insert into ix.question (giver_id, receiver_id, q) values (pid, p.assigned_to, t);
  return jsonb_build_object('ok', true);
end $$;

create or replace function ix.answer(p_code text, p_session text, p_qid text, p_text text) returns jsonb
language plpgsql volatile as $$
declare
  pid uuid;
  t text := left(trim(coalesce(p_text, '')), 240);
  n int;
begin
  if not ix._code_ok(p_code) then
    return ix._err('bad_code');
  end if;
  pid := ix._who(p_session);
  if pid is null then
    return ix._err('bad_session');
  end if;
  if length(t) = 0 then
    return ix._err('empty');
  end if;
  if coalesce(p_qid, '') !~ '^[0-9]{1,15}$' then
    return ix._err('not_found');
  end if;
  update ix.question set a = t, answered_at = now()
   where id = p_qid::bigint and receiver_id = pid;
  get diagnostics n = row_count;
  if n = 0 then
    return ix._err('not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ───────────────────────── organizador ─────────────────────────

create or replace function ix.admin_exists() returns jsonb
language sql stable as $$
  select jsonb_build_object('ok', true, 'has_admin', (select admin_hash is not null from ix.event where id = 1))
$$;

create or replace function ix._new_admin_session() returns text
language plpgsql volatile as $$
declare tok text := ix._rand();
begin
  delete from ix.admin_session where created_at < now() - interval '30 days';
  insert into ix.admin_session (token_hash) values (ix._h(tok));
  return tok;
end $$;

-- Primer arranque: quien organiza crea su contraseña (sólo si aún no hay).
create or replace function ix.admin_setup(p_pass text, p_cfg jsonb) returns jsonb
language plpgsql volatile as $$
declare
  e ix.event;
  salt text;
begin
  select * into e from ix.event where id = 1 for update;
  if e.admin_hash is not null then
    return ix._err('exists');
  end if;
  if p_pass is null or length(p_pass) < 8 or length(p_pass) > 200 then
    return ix._err('weak');
  end if;
  salt := ix._rand();
  update ix.event
     set admin_salt = salt,
         admin_hash = ix._h(salt || ':' || p_pass),
         cfg = ix._clean_cfg(cfg, p_cfg)
   where id = 1;
  return jsonb_build_object('ok', true, 'token', ix._new_admin_session());
end $$;

-- Entrada de quien organiza: cambia la contraseña por una ficha de sesión.
-- Los intentos fallidos se cuentan por red, así nadie más deja bloqueado al organizador.
create or replace function ix.admin_login(p_pass text, p_ip text) returns jsonb
language plpgsql volatile as $$
declare
  e ix.event;
  k text := 'adm:' || ix._ipkey(p_ip);
  w int;
  r jsonb;
begin
  select * into e from ix.event where id = 1;
  if e.admin_hash is null then
    return ix._err('no_admin');
  end if;
  w := ix._thr_wait(k);
  if w > 0 then
    return jsonb_build_object('ok', false, 'error', 'locked', 'wait', w);
  end if;
  if p_pass is null or ix._h(e.admin_salt || ':' || p_pass) <> e.admin_hash then
    r := ix._thr_fail(k, 6, 120);
    if r ? 'wait' then
      return jsonb_build_object('ok', false, 'error', 'locked', 'wait', r->'wait');
    end if;
    return jsonb_build_object('ok', false, 'error', 'bad_pass', 'left', r->'left');
  end if;
  perform ix._thr_ok(k);
  return jsonb_build_object('ok', true, 'token', ix._new_admin_session());
end $$;

create or replace function ix.admin_logout(p_tok text) returns jsonb
language plpgsql volatile as $$
begin
  delete from ix.admin_session where token_hash = ix._h(coalesce(p_tok, ''));
  return jsonb_build_object('ok', true);
end $$;

create or replace function ix.admin_state(p_tok text) returns jsonb
language plpgsql volatile as $$
declare
  err text;
  e ix.event;
begin
  err := ix._admin(p_tok);
  if err is not null then
    return ix._err(err);
  end if;
  select * into e from ix.event where id = 1;
  return jsonb_build_object(
    'ok', true,
    'event', e.cfg || jsonb_build_object(
      'drawn', e.drawn_at is not null,
      'drawn_at', e.drawn_at,
      'party_opened_at', e.party_opened_at
    ),
    'join_code', e.join_code,
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'claimed', p.pin_hash is not null,
        'confirmed', p.confirmed_at is not null,
        'ficha_ok', ix._ficha_ok(p.ficha),
        'in_draw', p.assigned_to is not null,
        'revealed', p.revealed_at is not null,
        'ready', p.gift_ready_at is not null,
        'pin_reset_at', p.pin_reset_at,
        'locked', exists (
          select 1 from ix.throttle t
          where t.k like 'pin:' || p.id::text || ':%' and t.locked_until > now()
        )
      ) order by p.name_key)
      from ix.participant p
    ), '[]'::jsonb),
    'exclusions', coalesce((
      select jsonb_agg(jsonb_build_array(x.a, x.b)) from ix.exclusion x
    ), '[]'::jsonb)
  );
end $$;

create or replace function ix.admin_event(p_tok text, p_cfg jsonb) returns jsonb
language plpgsql volatile as $$
declare err text;
begin
  err := ix._admin(p_tok);
  if err is not null then
    return ix._err(err);
  end if;
  update ix.event set cfg = ix._clean_cfg(cfg, p_cfg) where id = 1;
  return jsonb_build_object('ok', true);
end $$;

create or replace function ix.admin_add(p_tok text, p_names jsonb) returns jsonb
language plpgsql volatile as $$
declare
  err text;
  nm text;
  raw text;
  added int := 0;
  skipped jsonb := '[]'::jsonb;
begin
  err := ix._admin(p_tok);
  if err is not null then
    return ix._err(err);
  end if;
  if (select drawn_at is not null from ix.event where id = 1) then
    return ix._err('drawn');
  end if;
  if p_names is null or jsonb_typeof(p_names) <> 'array' then
    return ix._err('bad_input');
  end if;
  for raw in select x from jsonb_array_elements_text(p_names) as t(x) loop
    nm := ix._name(raw);
    if length(nm) = 0 then
      continue;
    end if;
    if (select count(*) from ix.participant) >= 80 then
      skipped := skipped || to_jsonb(nm);
      continue;
    end if;
    if exists (select 1 from ix.participant where name_key = lower(nm)) then
      skipped := skipped || to_jsonb(nm);
      continue;
    end if;
    insert into ix.participant (name, name_key) values (nm, lower(nm));
    added := added + 1;
  end loop;
  return jsonb_build_object('ok', true, 'added', added, 'skipped', skipped);
end $$;

create or replace function ix.admin_remove(p_tok text, p_id text) returns jsonb
language plpgsql volatile as $$
declare err text;
begin
  err := ix._admin(p_tok);
  if err is not null then
    return ix._err(err);
  end if;
  if (select drawn_at is not null from ix.event where id = 1) then
    return ix._err('drawn');
  end if;
  delete from ix.participant where id = ix._uuid(p_id);
  return jsonb_build_object('ok', true);
end $$;

create or replace function ix.admin_rename(p_tok text, p_id text, p_name text) returns jsonb
language plpgsql volatile as $$
declare
  err text;
  nm text := ix._name(p_name);
  pid uuid := ix._uuid(p_id);
begin
  err := ix._admin(p_tok);
  if err is not null then
    return ix._err(err);
  end if;
  if length(nm) = 0 then
    return ix._err('empty');
  end if;
  if exists (select 1 from ix.participant where name_key = lower(nm) and id <> pid) then
    return ix._err('dup');
  end if;
  update ix.participant set name = nm, name_key = lower(nm) where id = pid;
  return jsonb_build_object('ok', true);
end $$;

-- Libera un nombre: borra su PIN y sus sesiones. Con p_wipe también su ficha y su confirmación.
-- Si ya hay sorteo queda la hora a la vista de todos (quien toma el nombre ve a quién le regala).
create or replace function ix.admin_unclaim(p_tok text, p_id text, p_wipe boolean) returns jsonb
language plpgsql volatile as $$
declare
  err text;
  pid uuid := ix._uuid(p_id);
begin
  err := ix._admin(p_tok);
  if err is not null then
    return ix._err(err);
  end if;
  update ix.participant
     set pin_hash = null, pin_salt = null,
         pin_reset_at = case
           when (select drawn_at is not null from ix.event where id = 1) then now()
           else pin_reset_at end
   where id = pid;
  delete from ix.session where participant_id = pid;
  delete from ix.throttle where k like 'pin:' || pid::text || ':%';
  if p_wipe is true and not (select drawn_at is not null from ix.event where id = 1) then
    update ix.participant set ficha = '{}'::jsonb, ficha_at = null, confirmed_at = null where id = pid;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Parejas que no se regalan entre sí: [[idA, idB], …]. Reemplaza la lista completa.
-- Máximo UNA pareja por persona (con más se podría dirigir el sorteo) y todos las ven.
create or replace function ix.admin_exclusions(p_tok text, p_pairs jsonb) returns jsonb
language plpgsql volatile as $$
declare
  err text;
  pr jsonb;
  x uuid;
  y uuid;
  lo uuid;
  hi uuid;
  used uuid[] := '{}';
  la uuid[] := '{}';
  lb uuid[] := '{}';
  dup boolean;
  i int;
begin
  err := ix._admin(p_tok);
  if err is not null then
    return ix._err(err);
  end if;
  if (select drawn_at is not null from ix.event where id = 1) then
    return ix._err('drawn');
  end if;
  if p_pairs is null or jsonb_typeof(p_pairs) <> 'array' then
    return ix._err('bad_input');
  end if;
  for pr in select v from jsonb_array_elements(p_pairs) as t(v) loop
    if jsonb_typeof(pr) = 'array' and jsonb_array_length(pr) = 2 then
      x := ix._uuid(pr->>0);
      y := ix._uuid(pr->>1);
      if x is not null and y is not null and x <> y
         and exists (select 1 from ix.participant where id = x)
         and exists (select 1 from ix.participant where id = y) then
        lo := least(x, y);
        hi := greatest(x, y);
        dup := false;
        for i in 1..coalesce(array_length(la, 1), 0) loop
          if la[i] = lo and lb[i] = hi then
            dup := true;
          end if;
        end loop;
        if not dup then
          if lo = any(used) or hi = any(used) then
            return ix._err('excl_limit');
          end if;
          used := used || lo || hi;
          la := la || lo;
          lb := lb || hi;
        end if;
      end if;
    end if;
  end loop;
  delete from ix.exclusion;
  insert into ix.exclusion (a, b) select t.a, t.b from unnest(la, lb) as t(a, b);
  return jsonb_build_object('ok', true);
end $$;

create or replace function ix.admin_draw(p_tok text, p_only_confirmed boolean) returns jsonb
language plpgsql volatile as $$
declare
  err text;
  ids uuid[];
  pending jsonb;
begin
  err := ix._admin(p_tok);
  if err is not null then
    return ix._err(err);
  end if;
  if (select drawn_at is not null from ix.event where id = 1) then
    return ix._err('already_drawn');
  end if;
  if p_only_confirmed is true then
    select array_agg(id) into ids from ix.participant where confirmed_at is not null;
  else
    select jsonb_agg(name order by name_key) into pending from ix.participant where confirmed_at is null;
    if pending is not null then
      return jsonb_build_object('ok', false, 'error', 'unconfirmed', 'names', pending);
    end if;
    select array_agg(id) into ids from ix.participant;
  end if;
  if coalesce(array_length(ids, 1), 0) < 3 then
    return ix._err('too_few');
  end if;
  update ix.participant set assigned_to = null, revealed_at = null, gift_ready_at = null, pin_reset_at = null;
  delete from ix.question;
  if not ix._draw(ids) then
    return ix._err('impossible');
  end if;
  update ix.event set drawn_at = now(), party_opened_at = null, draw_count = draw_count + 1 where id = 1;
  return jsonb_build_object('ok', true, 'n', array_length(ids, 1));
end $$;

create or replace function ix.admin_reset_draw(p_tok text) returns jsonb
language plpgsql volatile as $$
declare err text;
begin
  err := ix._admin(p_tok);
  if err is not null then
    return ix._err(err);
  end if;
  update ix.participant set assigned_to = null, revealed_at = null, gift_ready_at = null, pin_reset_at = null;
  delete from ix.question;
  update ix.event set drawn_at = null, party_opened_at = null where id = 1;
  return jsonb_build_object('ok', true);
end $$;

-- Modo fiesta: la cadena de entrega (cada quien le da al siguiente; el último al primero).
-- Es el único lugar donde quien organiza ve el sorteo, y abrirlo deja huella pública.
create or replace function ix.admin_party(p_tok text, p_open boolean) returns jsonb
language plpgsql volatile as $$
declare
  err text;
  e ix.event;
  cur uuid;
  nm text;
  nxt uuid;
  chain jsonb := '[]'::jsonb;
  n int;
  i int;
begin
  err := ix._admin(p_tok);
  if err is not null then
    return ix._err(err);
  end if;
  select * into e from ix.event where id = 1;
  if e.drawn_at is null then
    return ix._err('not_drawn');
  end if;
  if e.party_opened_at is null then
    if p_open is not true then
      return ix._err('closed');
    end if;
    update ix.event set party_opened_at = now() where id = 1;
  end if;
  select count(*) into n from ix.participant where assigned_to is not null;
  select id into cur from ix.participant
   where assigned_to is not null
   order by md5(id::text || e.drawn_at::text)
   limit 1;
  for i in 1..n loop
    select name, assigned_to into nm, nxt from ix.participant where id = cur;
    chain := chain || to_jsonb(nm);
    cur := nxt;
  end loop;
  return jsonb_build_object('ok', true, 'chain', chain);
end $$;

create or replace function ix.admin_new_code(p_tok text) returns jsonb
language plpgsql volatile as $$
declare
  err text;
  c text := ix._new_code();
begin
  err := ix._admin(p_tok);
  if err is not null then
    return ix._err(err);
  end if;
  update ix.event set join_code = c where id = 1;
  return jsonb_build_object('ok', true, 'join_code', c);
end $$;

create or replace function ix.admin_pass(p_tok text, p_new text) returns jsonb
language plpgsql volatile as $$
declare
  err text;
  salt text;
begin
  err := ix._admin(p_tok);
  if err is not null then
    return ix._err(err);
  end if;
  if p_new is null or length(p_new) < 8 or length(p_new) > 200 then
    return ix._err('weak');
  end if;
  salt := ix._rand();
  update ix.event set admin_salt = salt, admin_hash = ix._h(salt || ':' || p_new) where id = 1;
  delete from ix.admin_session where token_hash <> ix._h(coalesce(p_tok, ''));
  delete from ix.throttle where k like 'adm:%';
  return jsonb_build_object('ok', true);
end $$;

-- Intercambio nuevo: borra gente, sorteo y preguntas. Conserva los datos del evento.
create or replace function ix.admin_wipe(p_tok text, p_confirm text) returns jsonb
language plpgsql volatile as $$
declare err text;
begin
  err := ix._admin(p_tok);
  if err is not null then
    return ix._err(err);
  end if;
  if coalesce(p_confirm, '') <> 'BORRAR' then
    return ix._err('confirm');
  end if;
  delete from ix.question;
  delete from ix.exclusion;
  delete from ix.session;
  delete from ix.participant;
  delete from ix.throttle where k like 'pin:%';
  update ix.event
     set drawn_at = null, party_opened_at = null, draw_count = 0, join_code = ix._new_code()
   where id = 1;
  return jsonb_build_object('ok', true);
end $$;

-- ───────────────────────── arranque ─────────────────────────

insert into ix.event (id, cfg, join_code)
values (1, ix._default_cfg(), ix._new_code())
on conflict (id) do nothing;

insert into ix.meta (k, v) values ('schema_version', '${SCHEMA_VERSION}')
on conflict (k) do update set v = excluded.v;
`;

export default SQL;
