# 단독주택 매물 정리함 (Android)

여러 사이트의 단독주택 매물을 같은 항목으로 정리하고 전국 지도에서 보는 앱.

- `www/index.html` 화면, `www/native.js` 휴대폰 저장소와 AI 연결(키 없이도 사용 가능)
- `main`에 올리면 GitHub Actions가 `house-finder.apk`를 만들어 Releases에 올립니다.
- 업로드 키 비밀값이 있으면 Play용 `house-finder-play-aab`도 Actions 화면에 생깁니다.
- 지도 경계: 통계청(KOSTAT) 2018 센서스용 행정구역경계, [southkorea-maps](https://github.com/southkorea/southkorea-maps)를 2026년 행정구역에 맞춰 가공
