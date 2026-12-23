-- 체험판 관문 077 되돌리기 (본체 DB xqytqvvidmglyrtcddkd)
-- 077은 새 표 하나, 설정 한 줄, 예약 작업 하나만 더했다. 기존 표와 함수는 바꾸지 않았다.
-- ⚠️ 표를 지우면 받은 설문도 사라진다. 필요하면 관리자 「체험 신청」에서 먼저 CSV로 내려받을 것.
-- 관문만 끄려면 이 한 줄이면 된다: UPDATE front_settings SET value = '"off"' WHERE key = 'trial_gate';
SELECT cron.unschedule('purge-trial-applications');
DROP TABLE IF EXISTS public.trial_applications;
DELETE FROM public.front_settings WHERE key = 'trial_gate';
