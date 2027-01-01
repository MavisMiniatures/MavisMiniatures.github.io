-- Close unauthenticated email enumeration in public RPCs (#10).
-- Username-to-email sign-in and password-reset lookup now run strictly inside
-- the server-side `auth-helper` Edge Function using the service_role key.

revoke all on function public.resolve_login_email(text) from public, anon, authenticated;
grant execute on function public.resolve_login_email(text) to service_role;

revoke all on function public.resolve_password_reset_email(text) from public, anon, authenticated;
grant execute on function public.resolve_password_reset_email(text) to service_role;

notify pgrst, 'reload schema';
