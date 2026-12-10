# 캐릭터 모델 (Blender 스크립트)

캐릭터는 Blender를 파이썬 모듈(`bpy`)로 불러 스크립트로 만든다. 화면 없이 돌아간다.

```bash
uv venv -p 3.11 .venv-blender
VIRTUAL_ENV=.venv-blender uv pip install bpy==5.0.1
.venv-blender/bin/python tools/blender/build_sua.py -- /tmp/sua      # sua.blend, sua.glb
.venv-blender/bin/python tools/blender/render.py -- /tmp/sua/sua.blend /tmp/sua/r   # 앞, 3/4, 옆, 뒤 미리보기
cp /tmp/sua/sua.glb packages/tea-meeting/src/assets/characters/
```

- 좌표는 게임(three.js) 기준(x 오른쪽, y 위, z 앞)으로 적고 Blender 좌표로 바꿔 넣는다.
- 관절 이름과 위치는 `packages/tea-meeting/src/scene/chibi.ts`의 리그와 같다: `root → body → pelvis → head`, `arm0/arm1`, `leg0/leg1`.
  게임은 모델의 조각을 같은 이름의 관절로 옮겨 붙여 기존 걷기, 앉기, 몸짓을 그대로 쓴다.
- 얼굴(눈, 눈썹, 입, 볼터치)은 게임이 그린다. 머리는 반지름 0.3, 비율 (1.06, 0.96, 1)의 타원체로 맞춘다.
- 재질은 색만 쓴다. 게임에서 툰 재질과 외곽선으로 바꾼다.
- `render.py`의 얼굴은 미리보기용이라 GLB에 들어가지 않는다.
