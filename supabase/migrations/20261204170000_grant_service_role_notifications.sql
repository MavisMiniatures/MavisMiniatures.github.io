-- Grant service_role explicit table privileges required by the notification worker
-- while keeping public.notification_queue closed to anon and authenticated roles.

grant usage on schema public to service_role;
grant select, insert, update, delete on public.notification_queue to service_role;
grant select on public.profiles to service_role;

notify pgrst, 'reload schema';
