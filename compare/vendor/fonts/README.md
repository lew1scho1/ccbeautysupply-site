# 글꼴 (DEC 11 2026, 사장님 「글꼴은 그래 다운받아」)

Stitch 디자인 「Botanical Glow」가 쓰는 글꼴 두 개를 우리 사이트 안에 둔다. 페이지는 외부에 연결하지 않으므로(CSP) 구글 폰트를 바로 부르지 않고, 파일을 받아 같은 출처에서 준다.

| 파일 | 글꼴 | 굵기 | 크기 | sha256 |
|---|---|---|---|---|
| `afacad-flux-latin.woff2` | Afacad Flux (제목·브랜드) | 600 | 14,488 B | `6eb3a5748b1c6f226cb6191b9b7b534fd921c1b898de6b3cb0e9478631bc2c91` |
| `instrument-sans-latin.woff2` | Instrument Sans (본문·버튼, 가변 글꼴 — 400·600·700 한 파일) | 400–700 | 30,092 B | `2ee17598a98d8a59e4df8152d015bec9ab8e4d5672cc0ab42bef806b568e3971` |
| `afacad-flux-latin-600-700.woff2` | Afacad Flux 가변(600–700) — **포스터 전용**(제목 700). 화면은 600 파일만 쓴다 | 600–700 | 40,232 B | `e716488fa41d6b53cf5301a7f891930fa6221ebcf92d45ec6654ec77cbdc7d42` |
| `material-symbols-outlined-subset.woff2` | Material Symbols Outlined(아이콘, Stitch 와 같은 글꼴) — 쓰는 아이콘 19개만 | 100–700, FILL 0–1 | 7,708 B | `dedf73d5170b9d31f148924a24fd06e0856f2de6dc161f49de3f1165a3c336c4` |

- 받은 곳: Google Fonts 공식(`fonts.googleapis.com/css2?family=Afacad+Flux:wght@600&family=Instrument+Sans:wght@400;600;700` 이 가리키는 `fonts.gstatic.com` 의 **latin** 부분). 영어 화면이라 latin 만 받았다.
- 사용권: SIL Open Font License 1.1 — `OFL-afacadflux.txt`, `OFL-instrumentsans.txt`(google/fonts 저장소에서 받음). 웹에 같이 올려도 된다.
- 다시 받을 때: 위 css2 주소를 최신 Chrome User-Agent 로 열어 `/* latin */` 의 url 을 받는다. 파일 맨 앞 4바이트가 `wOF2` 인지, sha256 을 이 표에 고친다.

## 아이콘 글꼴 (DEC 11, 사장님 「아이콘 똑같은 아이콘 써줘. 그렇게 하려고 스티치 사용한 거야」)

- 받은 곳: `fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&icon_names=<아래 이름>&display=block` 이 가리키는 `fonts.gstatic.com` 파일. Stitch 화면과 같은 축(wght·FILL)이다.
- 들어 있는 아이콘(19): Stitch 16개 `arrow_forward check chevron_left error face_retouching_natural flip_camera_ios info lock photo_camera priority_high refresh smartphone swap_vert timer wb_sunny wb_twilight` + Stitch 에 없는 화면용 3개 `close flashlight_on flashlight_off`.
- 쓰는 법: 글자 그대로(`<span class="msym">timer</span>`) — 합자(liga)로 아이콘 하나가 된다. 19개 모두 한 글자 폭으로 그려지는 것을 노트북 Chromium 으로 확인했다. **목록에 없는 이름은 글자로 보이니** 아이콘을 더할 때는 이름을 넣어 다시 받는다.
- 사용권: Apache License 2.0(Google Material Symbols).
