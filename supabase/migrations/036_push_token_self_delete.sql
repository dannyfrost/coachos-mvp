-- Sign-out removes this account's own push token, so no other user ever has to.
create policy push_tokens_self_delete on public.push_tokens
  for delete to authenticated using (user_id = auth.uid());
