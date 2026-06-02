-- Party Split — migration 0002
-- Run this in the Supabase SQL editor if you already ran the base schema.sql.
-- Adds: (1) realtime broadcasting on participants + expenses,
--       (2) an atomic remove_participant() function.

-- (1) Realtime ----------------------------------------------------------------
do $$
begin
  alter publication supabase_realtime add table public.participants;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.expenses;
exception when duplicate_object then null;
end $$;

-- (2) Participant removal -----------------------------------------------------
create or replace function public.remove_participant(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.expenses
    set participant_ids = array_remove(participant_ids, p_id)
    where p_id = any (participant_ids);

  delete from public.expenses
    where array_length(participant_ids, 1) is null;

  delete from public.participants where id = p_id;
end;
$$;

grant execute on function public.remove_participant(uuid) to anon, authenticated;
