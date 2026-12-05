-- 2026-12-05: 주차 정보 + 공연·행사 상세 정보 (Supabase에 적용 완료: migration culture_parking_and_details)
-- 1) culture_events.parking / culture_submissions.parking: 'free' 무료 주차 · 'paid' 유료 주차 · 'nearby' 주변 공영주차장 · 'none' 주차 불가
--    장소 등록 신청서에서 고르고, 승인·승인 후 수정 때 트리거가 지도 데이터로 옮긴다(심사 함수는 그대로)
--    공공 API에는 주차 항목이 없어서, 그 외 장소는 리뷰의 '주차할 수 있었어요/어려웠어요'(highlights: park_ok/park_no)를 모아 보여 준다
-- 2) culture_events.details (jsonb): 수집 함수가 채운다
--    KOPIS: genre, runtime, age, cast, crew, producer, state, images[] + description(줄거리 sty)
--    서울시 문화행사: genre, age, cast(PLAYER), etc(ETC_DESC) + description(PROGRAM)
alter table public.culture_events
  add column if not exists parking text check (parking is null or parking in ('free','paid','nearby','none')),
  add column if not exists details jsonb;
alter table public.culture_submissions
  add column if not exists parking text check (parking is null or parking in ('free','paid','nearby','none'));

create or replace function public.sync_submission_parking() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = '승인' and new.event_id is not null then
    update public.culture_events set parking = new.parking where id = new.event_id and parking is distinct from new.parking;
  end if;
  return null;
end $$;
drop trigger if exists trg_sync_submission_parking on public.culture_submissions;
create trigger trg_sync_submission_parking after insert or update on public.culture_submissions
  for each row execute function public.sync_submission_parking();
revoke execute on function public.sync_submission_parking() from public, anon, authenticated;
