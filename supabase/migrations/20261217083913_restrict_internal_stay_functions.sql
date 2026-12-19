revoke all on function public.purge_expired_hotel_stays(integer) from public, anon, authenticated;
revoke all on function public.stay_rate_limit_hit(text, integer, integer) from public, anon, authenticated;
revoke all on function public.stay_rate_limit_blocked(text, integer, integer) from public, anon, authenticated;
grant execute on function public.purge_expired_hotel_stays(integer) to service_role;
grant execute on function public.stay_rate_limit_hit(text, integer, integer) to service_role;
grant execute on function public.stay_rate_limit_blocked(text, integer, integer) to service_role;

