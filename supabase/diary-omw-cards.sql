-- 2026-12-01 적용(마이그레이션 diary_omw_cards): 내가 만든 오문완 카드를 기록 탭에 보관
-- diary_entries에 kind 'card' 추가. key = '날짜|행사id|카드id', photo_url = 'dp:경로'(비공개 저장소 diary-private의 카드 이미지)
-- 읽기·쓰기 권한은 기존 diary_own_* 정책(본인만)을 그대로 쓴다
alter table public.diary_entries drop constraint if exists diary_entries_kind_check;
alter table public.diary_entries add constraint diary_entries_kind_check check (kind in ('note','plan','receipt','card'));
