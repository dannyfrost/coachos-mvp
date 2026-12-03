-- 029: photo attachments in chat
--
-- Additive: messages gains a nullable image_path (a tenant-media storage key),
-- and send_message gains an optional p_image_path. The new 3-arg signature
-- keeps p_image_path DEFAULT NULL, so the currently-deployed build's 2-arg
-- send_message(p_recipient_id, p_content) calls still resolve to it. No
-- cutover hazard (unlike 028) — safe to apply ahead of the release.

alter table public.messages add column if not exists image_path text;

drop function if exists public.send_message(uuid, text);

create function public.send_message(
  p_recipient_id uuid,
  p_content text,
  p_image_path text default null
)
returns setof public.messages
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_role      text;
  v_coach_id  uuid;
  v_new_id    uuid;
begin
  v_role     := private.get_my_role();
  v_coach_id := private.get_my_coach_id();

  if v_role is null or v_coach_id is null then
    raise exception 'not authenticated or no workspace';
  end if;

  -- An image-only message is allowed; otherwise content is required.
  if (p_content is null or trim(p_content) = '') and p_image_path is null then
    raise exception 'message content cannot be empty';
  end if;

  if p_recipient_id = auth.uid() then
    raise exception 'cannot send a message to yourself';
  end if;

  if v_role = 'coach' then
    if not private.is_tenant_member(p_recipient_id) then
      raise exception 'recipient is not a member of your workspace';
    end if;

  elsif v_role = 'assistant' then
    if p_recipient_id != v_coach_id
       and not private.is_my_assigned_client(p_recipient_id)
    then
      raise exception 'permission denied: recipient must be your coach or an assigned client';
    end if;

  elsif v_role = 'client' then
    if p_recipient_id != v_coach_id
       and not exists (
         select 1
           from public.client_staff_assignments csa
          where csa.client_id = auth.uid()
            and csa.staff_id  = p_recipient_id
       )
    then
      raise exception 'permission denied: recipient must be your coach or an assigned assistant';
    end if;

  else
    raise exception 'permission denied: messaging not available for this role';
  end if;

  v_new_id := pg_catalog.gen_random_uuid();

  insert into public.messages (id, coach_id, sender_id, recipient_id, content, image_path, created_at)
  values (v_new_id, v_coach_id, auth.uid(), p_recipient_id, coalesce(p_content, ''), p_image_path, now());

  return query select m.* from public.messages m where m.id = v_new_id;
end;
$function$;

grant execute on function public.send_message(uuid, text, text) to authenticated;
