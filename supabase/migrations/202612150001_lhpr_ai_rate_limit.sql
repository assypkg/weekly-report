create table if not exists public.lhpr_ai_usage_daily (
    ip_hash text not null,
    usage_date date not null default (timezone('utc', now())::date),
    request_count integer not null default 0 check (request_count >= 0),
    primary key (ip_hash, usage_date)
);

alter table public.lhpr_ai_usage_daily enable row level security;
revoke all on table public.lhpr_ai_usage_daily from public, anon, authenticated;

create or replace function public.consume_lhpr_ai_budget(
    p_ip_hash text,
    p_daily_limit integer default 25
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
    next_count integer;
begin
    if p_ip_hash is null or length(p_ip_hash) <> 64 then
        return false;
    end if;

    insert into public.lhpr_ai_usage_daily (ip_hash, usage_date, request_count)
    values (p_ip_hash, timezone('utc', now())::date, 1)
    on conflict (ip_hash, usage_date)
    do update set request_count = public.lhpr_ai_usage_daily.request_count + 1
    where public.lhpr_ai_usage_daily.request_count < greatest(1, least(p_daily_limit, 100))
    returning request_count into next_count;

    return found;
end;
$$;

revoke all on function public.consume_lhpr_ai_budget(text, integer) from public, anon, authenticated;
grant execute on function public.consume_lhpr_ai_budget(text, integer) to service_role;
