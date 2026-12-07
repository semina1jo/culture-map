-- 2026-12-07: 장소 등록 신청의 주소에 '○○구'가 없으면(예: '홍익대학교 문헌관') 핀 위치로 자치구를 정한다.
-- 적용 완료(Supabase 마이그레이션 submission_gu_from_location · submission_gu_sync_fn · submission_gu_review_fn).
-- review_culture_submission(승인)과 culture_submissions_sync_approved(승인 후 수정)에서
-- gu = substring(place_addr from '([가-힣]+구)') 대신 public.guess_seoul_gu(place_addr, lat, lng)를 쓴다.

create or replace function public.guess_seoul_gu(p_addr text, p_lat double precision, p_lng double precision)
returns text language plpgsql stable security definer set search_path = public as $$
declare g text;
begin
  -- 1) 주소에 서울 25개 구 이름이 있으면 그것
  select x into g from unnest(array['종로구','중구','용산구','성동구','광진구','동대문구','중랑구','성북구','강북구','도봉구','노원구','은평구','서대문구','마포구','양천구','강서구','구로구','금천구','영등포구','동작구','관악구','서초구','강남구','송파구','강동구']) x
    where coalesce(p_addr,'') ~ ('(^|[^가-힣])' || x) order by length(x) desc limit 1;
  if g is not null or p_lat is null or p_lng is null then return g; end if;
  -- 2) 없으면 가장 가까운(약 2km 안) 구가 확인된 장소의 구
  select e.gu into g from public.culture_events e
    where e.gu is not null and e.lat is not null and e.lng is not null
      and e.lat between p_lat - 0.02 and p_lat + 0.02 and e.lng between p_lng - 0.025 and p_lng + 0.025
    order by (e.lat - p_lat)^2 + ((e.lng - p_lng) * 0.79)^2 limit 1;
  return g;
end $$;
revoke execute on function public.guess_seoul_gu(text, double precision, double precision) from public, anon, authenticated;

-- 이미 승인된 등록 장소 중 구가 빈 것 채우기
update public.culture_events set gu = public.guess_seoul_gu(place_addr, lat, lng)
where id like 'partner\_%' and gu is null;
