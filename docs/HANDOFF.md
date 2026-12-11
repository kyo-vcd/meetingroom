# 이어서 개발하기 (인수인계)

2026-12-11 기준. 이 저장소의 상태와 이어서 개발할 때 알아 둘 것을 적는다.

## 1. 일하는 방식 (사용자 요청)

- 답과 중간 보고는 **한국어**로, 짧고 정직하게 한다. 확인하지 않은 것을 됐다고 말하지 않는다. 화면으로 본 것과 테스트로만 확인한 것을 구분해서 말한다.
- **시키는 것만** 한다. 묻지 않은 이미지 생성이나 큰 작업은 하지 않는다.
- 실제 상호(예: 홍콩반점)나 브랜드는 쓰지 않는다. 가게 이름은 '솔로반점'이다.
- `main`에 바로 올린다. 올리면 GitHub Actions가 테스트와 빌드를 통과시킨 뒤 GitHub Pages에 배포한다(`.github/workflows/pages.yml`).
  - 사이트: https://kyo-vcd.github.io/meetingroom/
- PR은 요청이 있을 때만 만든다.
- `packages/tea-meeting`은 나중에 본 서비스(yasaju)에 그대로 합친다. **yasaju 코드를 가져오지 않는다.**
- 화면은 모바일 세로 390×844 고정이다.
- 사용자에게 보여 줄 확인 사진은 `docs/review/`에 넣는다.

## 2. 지금 상태

- 팀 수 2~4팀(한쪽 2~4명). 참가자 8명은 `packages/tea-meeting/src/presets.ts`에 있다.
  - 왼쪽: 강도윤, 이서준, 박태오, 정민호. 오른쪽: 한지아, 윤하린, 최수아, 오유나.
  - 팀 수만큼 앞에서부터 쓴다.
- 점수표 4가지: `spread` 1:1 네 탁자, `pair` 한 명에게 둘, `split` 둘씩 두 탁자, `all` 한 명에게 넷.
- 매칭 규칙: 오른쪽 사람은 각자 점수가 가장 높은 왼쪽 주최자에게 간다. 아무도 안 온 주최자는 솔로반점 카운터에서 짜장면을 먹는다. 솔로는 최대 3명이다.
- 캐릭터는 둥근 기본 도형으로 만든 3D다(`scene/chibi.ts`, 생김새는 `scene/looks.ts`). 정민호·오유나 생김새는 Codex가 만들었다.
  - `tools/blender`의 Blender 판은 비교용이고 게임에는 쓰지 않는다.
- 엔딩: 긴 테이블은 없앴다. 찻자리 탁자는 쓰는 수에 맞추고, 빈 탁자는 쓰는 탁자가 셋 이상이면 없고, 하나·둘이면 하나, 아무도 없으면 둘을 둔다.
  - 다섯이 앉는 탁자는 크게 만들었다.
  - 솔로반점 의자는 4개이고 간격을 넓혔다.
  - 간판은 가게 앞 처마 벽에 달았다(검붉은 판, 금테, 금박 글씨). 형광등은 처마 아래 안쪽에 있다.
- 게임 길이(씨앗 1): 2팀 약 88초, 3팀 약 103초, 4팀 약 133초. 4팀은 입장이 약 42초로 길다.

## 3. 남은 일과 알려진 문제

- 찻자리에 다섯이 앉을 때 뒤쪽 세 명(윤하린·최수아·오유나)이 아직 조금 붙어 보인다. 더 벌릴지는 사용자에게 묻지 않았다.
- 형광등이 처마 아래로 들어가 엔딩 전체 화면에서는 거의 보이지 않는다.
- 간판의 금색 나무 테가 조금 두꺼워 보일 수 있다(사용자 의견 대기).
- 탁자를 하나만 쓰면 빈 탁자가 왼쪽에만 있어 한쪽으로 치우쳐 보인다.
- 모두 솔로인 경우(빈 탁자 둘)는 테스트로만 확인했고 화면으로는 보지 않았다.

## 4. 명령

```bash
npm install
```

```bash
npm run dev
```

```bash
npm test
```

```bash
npm run typecheck
```

```bash
npm run build
```

- `npm run dev`는 http://localhost:5180 에 화면을 띄운다(`vite --host`라서 `--port` 옵션을 붙이면 실패한다).
- 테스트는 `packages/tea-meeting/test`에 있다.
  - `outcome.test.ts`: 매칭과 솔로 자리.
  - `simulation.test.ts`: 모든 점수표 × 팀 수로 끝까지 돌려 보는 검사.
  - `stage.test.ts`: 자리 배치와 길.

## 5. 화면 캡처 도구

헤드리스 Chromium에서 WebGL을 쓰려고 SwiftShader 옵션을 넣었다. Playwright가 있어야 한다.

게임 화면(390×844, 2배). 먼저 `npm run dev`를 켠다.

```bash
TEAMS=4 node tools/shot/game.cjs all 1 "112,124"
```

- 결과는 `shots/4-all-1-112.png`처럼 저장된다(`shots/`는 git에서 제외).
- 초를 비우면 단계별 시작 시각만 출력한다.
- 엔딩 전체 구도는 4팀 약 112초, 3팀 약 95초에 나온다.

캐릭터 8명 한 줄 세우기:

```bash
node_modules/.bin/vite --config tools/lineup/vite.config.mjs
```

```bash
node tools/lineup/shot.cjs "w=1600&h=320" lineup.png
```

얼굴 가까이는 `&face=1`, 돌려 보기는 `&yaw=150`을 붙인다.

## 6. Codex에게 맡길 때 (이전 세션에서 쓴 방법)

- 사용자가 고른 설정은 기본 모델에 reasoning effort **medium**이다.
- 이전 클라우드 세션에서는 아래 명령으로 돌렸다. Codex CLI 설치와 로그인은 환경마다 다르니 그 환경에 맞춘다.

```bash
codex exec --skip-git-repo-check -s workspace-write -c model_reasoning_effort=medium -c approval_policy=never -i 참고그림.png -o 결과.txt - < 지시.md
```

- Codex가 고친 코드(`looks.ts`, `chibi.ts`의 정민호·오유나 부분)는 사용자가 고른 결과다. 되돌리지 않는다.
