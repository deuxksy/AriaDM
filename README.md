# AriaDM

aria2 원격 제어 모바일 앱 (Android/iOS). React Native + Expo 단일 코드베이스로 WebSocket 기반 실시간 다운로드 제어, 다국어(ko/en/zh-Hans/ja), 완료 알림을 제공한다. 서버의 aria2를 리모컨처럼 제어하며 오픈소스 + Freemium으로 공개 배포한다.

- [문서](#문서)
- [프로젝트 정보](#프로젝트-정보)
- [개발](#개발)

## 문서

- [문서 허브](docs/README.md) — 전체 문서 구조(OKF/archive/superpowers) 안내
- [목적별 문서 찾기](./docs/okf/README.md) — 개발 환경 구성, 테스트, 스토어 등록 준비

## 프로젝트 정보

- 최신 버전: [Releases](https://github.com/deuxksy/AriaDM/releases) · [Google Play](https://play.google.com/store/apps/details?id=com.zzizily.ariadm) · [웹사이트](https://ariadm.zzizily.com)
- 스토어 등록명: AriaDM — aria2 Download Manager
- 라이선스: [MIT](LICENSE) · 오픈소스 + Freemium
- Roadmap: [ROADMAP.md](ROADMAP.md) — 무료(Aria2-Explorer 수준) / Pro(그 이상) 경계 확정

## 개발

- 저장소 루트에서 `pnpm install`로 의존성을 설치한 뒤 `pnpm typecheck && pnpm test`로 타입과 단위 테스트를 확인합니다.
- `pnpm start` — Metro 실행

통합 테스트·실기기 배포·E2E 절차는 [AriaDM 개발 가이드](docs/okf/how-to/dev-guide.md) 참조.
