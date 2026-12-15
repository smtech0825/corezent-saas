-- ============================================================
-- 073_manual_pages.sql
-- 대상 DB: 본체 Supabase (CoreZent 메인 프로젝트)
-- 설명: 웹 사용 설명서(/docs) 쪽 — 관리자 「사용 설명서」 화면에서 쓰고 고친다 (대표님 승인 2026-12-15)
--   예전 /docs는 저장소 파일(content/docs)이라 관리자가 못 고쳤다. 이제 쪽마다 이 표의 한 줄이다.
--   chapter     : 장 이름표(설치·인증·기본 사용·기능 묶음 8개·그 밖의 기능) — 목록과 순서는 코드(lib/manual-chapters.ts)
--   slug        : 주소 (/docs/{slug}) — 영문 소문자·숫자·붙임표, 「/」 한 번까지(옛 주소 api-keys/claude 유지용)
--   body        : 본문 HTML(관리자 편집기, 저장 때 서버 정제·보여 줄 때 한 번 더 정제)
--   video_url   : 유튜브 튜토리얼 주소(비면 영상 칸 없음)
--   is_visible  : 사이트에 보이기 — 새 쪽은 숨김으로 넣고 대표님이 읽은 뒤 켠다
--   쓰기는 관리자 화면 서버 기능(service role)만 — 쓰기 정책은 두지 않는다.
--   옮겨 온 쪽: 예전 파일 설명서의 AI 키 안내 3쪽(같은 주소 api-keys·api-keys/claude·api-keys/gemini, 보이기) —
--   이미 공개 중이던 쪽이라 숨기면 지금 열리는 주소가 닫힌다. 글은 그대로(안내 상자 → 인용 상자).
--   되돌리기: DROP TABLE public.manual_pages;
-- ============================================================

CREATE TABLE public.manual_pages (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  chapter     text        NOT NULL,
  slug        text        NOT NULL UNIQUE
              CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*)?$'),
  title       text        NOT NULL,
  description text        NOT NULL DEFAULT '',
  body        text        NOT NULL DEFAULT '',
  video_url   text,
  is_visible  boolean     NOT NULL DEFAULT false,
  order_index integer     NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX manual_pages_order_idx ON public.manual_pages (chapter, order_index);

ALTER TABLE public.manual_pages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "보이는 쪽만 공개 조회" ON public.manual_pages
  FOR SELECT USING (is_visible = true);

-- 예전 파일 설명서(content/docs/api-keys)에서 옮긴 3쪽 — 「인증」 장(대표님 승인 2026-12-15)
INSERT INTO public.manual_pages (chapter, slug, title, description, body, is_visible, order_index) VALUES ('activate', 'api-keys', $m$시작하기 전에$m$, $m$발급 전에 알아두실 것과 키를 넣는 위치$m$, $m$<p>지니워크를 쓰려면 <strong>키 두 개가 모두 필요합니다.</strong></p>
<table>
<thead>
<tr>
<th>어느 AI</th>
<th>무슨 일을 하나</th>
</tr>
</thead>
<tbody><tr>
<td><strong>Claude</strong></td>
<td>문서를 만듭니다</td>
</tr>
<tr>
<td><strong>Gemini</strong></td>
<td>자료와 법령을 찾습니다</td>
</tr>
</tbody></table>
<p><strong>하나만 넣으면 일부 기능이 작동하지 않습니다.</strong> 두 개를 모두 발급받아 넣어 주세요.</p>
<p><strong>왜 직접 발급하나요?</strong> 지니워크는 자체 AI 키를 갖고 있지 않습니다. 본인 키를 쓰면 중간 마진 없이 쓴 만큼만 청구되고, 사용 한도를 직접 정할 수 있으며, 판매사를 거치지 않고 본인 계정과만 직접 통신합니다.</p>
<p><strong>넣는 곳은 두 키 모두 같습니다</strong> — 지니워크 실행 → <strong>설정</strong> → <strong>API 키</strong></p>$m$, true, 0);
INSERT INTO public.manual_pages (chapter, slug, title, description, body, is_visible, order_index) VALUES ('activate', 'api-keys/claude', $m$1. Claude API 키 발급 방법$m$, $m$계정 만들기부터 지니워크에 키 넣기까지 6단계$m$, $m$<p>문서를 만드는 AI입니다. 아래 순서대로 하면 10분이면 끝납니다.</p>
<h2>1단계 · Anthropic 계정 만들기</h2>
<ol>
<li><a href="https://console.anthropic.com">Anthropic 콘솔</a>에 접속합니다.</li>
<li>화면 가운데 <strong>[Sign up]</strong> 버튼을 누릅니다.</li>
<li>이메일 주소를 넣거나 <strong>구글 계정</strong>으로 바로 가입할 수 있습니다.</li>
<li>이메일로 가입했다면 인증 메일이 옵니다. 메일함을 열어 <strong>[Verify Email Address]</strong> 를 누릅니다.</li>
<li>이름과 휴대폰 번호를 넣고 문자 인증을 마치면 가입이 끝납니다.</li>
</ol>
<blockquote>

<p>이미 Claude를 쓰고 계셔도 <strong>개발용 콘솔은 따로 가입이 필요할 수 있습니다.</strong> console.anthropic.com 에서 확인해 보세요.</p>
</blockquote>

<h2>2단계 · 카드 등록하고 크레딧 충전하기</h2>
<p>Claude는 <strong>미리 충전해 쓰는 방식</strong>입니다. 카드를 등록하고 충전해야 키가 실제로 작동합니다.</p>
<ol>
<li>왼쪽 메뉴에서 <strong>[Billing]</strong> 을 누릅니다.</li>
<li><strong>[Add credit card]</strong> 를 눌러 신용카드나 체크카드를 등록합니다.</li>
<li><strong>[Buy credits]</strong> 를 눌러 원하는 금액만큼 충전합니다. 처음 충전할 때 <strong>어떤 용도로 쓰는지 묻는 화면</strong>이 나올 수 있는데, 안내에 따라 답하시면 됩니다.</li>
</ol>
<blockquote>

<p><strong>카드만 등록하고 충전하지 않으면 문서 생성이 실패합니다.</strong> 반드시 충전까지 마쳐 주세요.</p>
</blockquote>

<blockquote>

<p>지니워크는 문서를 만드는 기능 35가지 평균, <strong>문서 1건에 약 96원</strong> 정도가 듭니다. 처음에는 최소 금액만 충전해도 한 달 쓰기에 충분합니다.</p>
</blockquote>

<h2>3단계 · 월 한도 정하기 (권장)</h2>
<p>예상 밖의 요금을 막으려면 한도를 먼저 정해 두시는 게 좋습니다.</p>
<ol>
<li>왼쪽 메뉴에서 <strong>[Billing]</strong> → <strong>[Limits]</strong> 를 누릅니다.</li>
<li>Monthly spend limit 에 한 달에 최대로 쓸 금액을 넣습니다.</li>
<li><strong>[Save]</strong> 를 눌러 저장합니다.</li>
</ol>
<blockquote>

<p>한도에 닿으면 자동으로 멈춥니다. <strong>기관에서 쓰실 때는 특히 정해 두시길 권합니다.</strong></p>
</blockquote>

<h2>4단계 · 자동 충전 켜기 (권장)</h2>
<p>잔액이 떨어지면 <strong>문서 생성이 갑자기 멈춥니다.</strong> 급한 공문을 쓰는 중에 멈추면 곤란합니다.</p>
<p>자동 충전을 켜두면 잔액이 정해둔 금액 아래로 내려갈 때 <strong>알아서 채워집니다.</strong></p>
<ol>
<li>왼쪽 메뉴에서 <strong>[Billing]</strong> 으로 갑니다.</li>
<li>크레딧 항목에서 <strong>[Edit settings]</strong> 를 누릅니다.</li>
<li>자동 충전을 <strong>켬</strong>으로 바꿉니다.</li>
<li>두 가지를 정합니다.<ul>
<li><strong>얼마 아래로 내려가면</strong> 채울지 (기준 잔액)</li>
<li><strong>한 번에 얼마씩</strong> 채울지 (충전 금액)</li>
</ul>
</li>
<li>저장합니다.</li>
</ol>
<blockquote>

<p><strong>3단계의 월 한도를 반드시 함께 정해 두세요.</strong> 자동 충전만 켜두면 쓰는 만큼 계속 결제됩니다. <strong>월 한도가 있으면 그 금액을 넘겨 결제되지 않습니다.</strong> 두 가지를 함께 쓰시면 안전합니다.</p>
</blockquote>

<p>자동 충전을 원치 않으시면 켜지 않아도 됩니다. 대신 <strong>잔액이 떨어지면 직접 충전</strong>하셔야 합니다.</p>
<h2>5단계 · 키 발급받기</h2>
<ol>
<li>왼쪽 메뉴에서 <strong>[API Keys]</strong> 를 누릅니다. 또는 아래 주소로 바로 갈 수 있습니다.
https://console.anthropic.com/settings/keys</li>
<li><strong>[Create Key]</strong> 를 누릅니다.</li>
<li>이름을 자유롭게 넣습니다. 예: 지니워크</li>
<li><strong>[Create Key]</strong> 를 누르면 키가 만들어집니다.</li>
<li>화면에 뜬 키를 <strong>바로 복사</strong>해서 메모장에 저장합니다. 키는 sk-ant- 로 시작하는 긴 글자입니다.</li>
</ol>
<blockquote>

<p><strong>이 창을 닫으면 키를 다시 볼 수 없습니다.</strong> 반드시 복사해서 안전한 곳에 두세요.</p>
</blockquote>

<h2>6단계 · 지니워크에 키 넣기</h2>
<ol>
<li>지니워크를 실행합니다.</li>
<li><strong>설정</strong> 메뉴를 누릅니다.</li>
<li><strong>API 키</strong> 메뉴로 들어갑니다.</li>
<li>Claude 키 넣는 칸에 복사해 둔 키를 붙여넣습니다. <strong>Ctrl+V</strong> — <strong>직접 타이핑하지 마세요.</strong> 오타가 나기 쉽습니다.</li>
<li>저장합니다.</li>
<li>저장하면 <strong>초록 불이 켜지고 &quot;연결됨&quot;</strong> 이라고 나옵니다. 그러면 제대로 들어간 것입니다.</li>
</ol>
<blockquote>

<p><strong>초록 불이 안 켜지면</strong> 아래를 확인해 보세요.</p>
<ul>
<li>키를 복사할 때 앞뒤가 잘리지 않았는지</li>
<li>크레딧을 충전했는지 (2단계)</li>
<li>인터넷이 연결돼 있는지</li>
</ul>
</blockquote>

<h2>요금</h2>
<p>모델과 사용량에 따라 다릅니다. 최신 요금은 공식 페이지에서 확인하세요.</p>
<p><strong><a href="https://www.anthropic.com/pricing">Anthropic 요금 안내</a></strong></p>
<p>쓴 만큼만 <strong>본인 계정으로 청구</strong>됩니다. 지니워크가 중간에서 받는 금액은 없습니다.</p>
<blockquote>

<p>여기까지 하시면 Claude 쪽 준비가 끝났습니다. 이어서 Gemini 키도 발급받아 주세요.</p>
</blockquote>$m$, true, 1);
INSERT INTO public.manual_pages (chapter, slug, title, description, body, is_visible, order_index) VALUES ('activate', 'api-keys/gemini', $m$2. Gemini API 키 발급 방법$m$, $m$구글 계정으로 발급받아 지니워크에 넣는 5단계$m$, $m$<p><strong>자료와 법령을 찾는 AI</strong>입니다. 문서에 근거를 붙이거나 필요한 자료를 조사할 때 씁니다.</p>
<p><strong>구글 계정만 있으면 5분이면 됩니다.</strong></p>
<h2>1단계 · Google AI Studio 접속</h2>
<ol>
<li><a href="https://aistudio.google.com">Google AI Studio</a>에 접속합니다.</li>
<li>평소 쓰시는 <strong>구글 계정</strong>으로 로그인합니다. 따로 가입할 필요가 없습니다.</li>
<li>처음 들어가면 약관 동의 화면이 나옵니다. 확인하고 <strong>[Continue]</strong> 를 누릅니다.</li>
</ol>
<blockquote>

<p>구글 계정이 없으시면 <a href="https://accounts.google.com/signup">여기</a>에서 무료로 만들 수 있습니다.</p>
</blockquote>

<h2>2단계 · 키 발급받기</h2>
<ol>
<li>왼쪽 메뉴에서 <strong>[Get API key]</strong> 를 누릅니다.</li>
<li><strong>[Create API key]</strong> 를 누릅니다.</li>
<li>프로젝트를 고르라는 창이 나오면, 처음이시면 <strong>[Create API key in new project]</strong> 를 누르면 됩니다.</li>
<li>잠시 후 키가 만들어집니다. <strong>[Copy]</strong> 를 눌러 복사하고 메모장에 저장합니다. 키는 AIza 로 시작하는 긴 글자입니다.</li>
</ol>
<blockquote>

<p><strong>키를 다른 사람에게 알려주거나 인터넷에 올리지 마세요.</strong> 남이 쓰면 요금이 나갑니다.</p>
</blockquote>

<h2>3단계 · 무료로 쓸 수 있는 한도</h2>
<p>Gemini는 <strong>무료로 쓸 수 있는 한도</strong>가 있습니다. 처음에는 결제 등록 없이 바로 쓸 수 있습니다.</p>
<blockquote>

<p>지니워크에서 Gemini는 <strong>자료와 법령을 찾을 때</strong>와 <strong>자료 요약실</strong>에서 씁니다(자료 요약실은 Gemini 키가 있어야 쓸 수 있습니다). 문서를 만드는 일은 Claude가 합니다. 무료 한도로 충분한지는 쓰는 양에 따라 다릅니다.</p>
</blockquote>

<p>한도와 조건은 바뀔 수 있습니다. 현재 기준은 공식 페이지에서 확인하세요.</p>
<p><strong><a href="https://ai.google.dev/pricing">Google AI 요금 안내</a></strong></p>
<h2>4단계 · 한도를 넘길 때 (필요한 경우에만)</h2>
<p>무료 한도를 넘기거나 더 빠른 속도가 필요하면 결제를 등록하면 됩니다.</p>
<ol>
<li><a href="https://console.cloud.google.com">Google Cloud Console</a>에 로그인합니다.</li>
<li>왼쪽에서 <strong>[결제(Billing)]</strong> 를 골라 결제 계정을 만듭니다.</li>
<li>카드를 등록하고 저장합니다.</li>
</ol>
<blockquote>

<p><strong>무료 한도로 부족해질 때만</strong> 하시면 됩니다.</p>
</blockquote>

<h2>5단계 · 지니워크에 키 넣기</h2>
<ol>
<li>지니워크를 실행합니다.</li>
<li><strong>설정</strong> 메뉴를 누릅니다.</li>
<li><strong>API 키</strong> 메뉴로 들어갑니다.</li>
<li>Gemini 키 넣는 칸에 복사해 둔 키를 붙여넣습니다. <strong>Ctrl+V</strong> — <strong>직접 타이핑하지 마세요.</strong></li>
<li>저장합니다.</li>
<li>저장하면 <strong>초록 불이 켜지고 &quot;연결됨&quot;</strong> 이라고 나옵니다. 그러면 제대로 들어간 것입니다.</li>
</ol>
<blockquote>

<p><strong>초록 불이 안 켜지면</strong> 키를 복사할 때 앞뒤가 잘리지 않았는지, 인터넷이 연결돼 있는지 확인해 보세요.</p>
</blockquote>

<blockquote>

<p><strong>두 칸 모두 초록 불이 켜지면</strong> 지니워크의 모든 기능을 쓸 수 있습니다.</p>
</blockquote>$m$, true, 2);
