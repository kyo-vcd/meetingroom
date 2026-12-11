# 궁합다방 (프로토타입)

주최 측과 상대가 2~4명씩(2팀, 3팀, 4팀) 사주 미팅을 하고, 사주 궁합 점수표로 매칭되어(상대는 각자 점수가 가장 높은 주최자에게) 창가에서 함께 차를 마시고, 아무도 오지 않은 주최자는 솔로반점 카운터에서 혼자 짜장면을 먹는 3D 연출입니다.
화면은 모바일 세로 390×844로 고정입니다. 설계는 [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md)에 있습니다.

![플레이그라운드](docs/concept/prototype-playground.webp)

## 실행

```bash
npm install
```

```bash
npm run dev
```

브라우저에서 http://localhost:5180 을 엽니다. 오른쪽 조작판에서 팀 수(2~4팀), 점수표(1:1 네 탁자, 한 명에게 둘, 둘씩 두 탁자, 한 명에게 넷), 연출 씨앗, 재생 속도를 바꿀 수 있고, 아래쪽에 자연스러움 검사 결과가 나옵니다.

주소 옵션: `?scenario=all&teams=3&seed=7&speed=2&debug=1&at=60&paused=1&ui=0`
(`scenario`: `spread` `pair` `split` `all`, `teams`: 2~4)
(`at`은 그 시각까지 미리 돌려 놓기, `ui=0`은 게임 화면만)

## 검사

```bash
npm test
```

```bash
npm run typecheck
```

## 구조

- `packages/tea-meeting` (`@yasaju/tea-meeting`): 본 서비스에 그대로 옮길 패키지. 사주 계산은 하지 않고 `MeetingScript`(참가자, 궁합 점수, 선택)를 받아 재생만 합니다.
  - `src/engine`: 화면 없이 도는 연출 엔진 (고정 1/60초, 같은 씨앗이면 같은 연출). 단계 진행, 걷기와 비켜서기, 앉고 서기, 시선, 몸짓, 자연스러움 검사.
  - `src/scene`: React Three Fiber 화면. 캐릭터 몸과 얼굴, 자세 계산, 카메라, 말풍선, 효과.
- `apps/playground`: 동작 확인용 화면.
- `tools/shot`, `tools/lineup`: 화면 캡처 도구. 쓰는 법과 이어서 개발할 때 알아 둘 것은 [docs/HANDOFF.md](docs/HANDOFF.md)에 있습니다.
