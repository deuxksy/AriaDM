# 아키텍처 개요

> **Date**: 2026-12-05
> **Type**: Explanation
> **목적**: AriaDM 디렉터리 구조와 통신·상태·secret 저장 방식의 설계 개요

```
app/        — expo-router 라우팅 (tabs: 목록·추가·설정 / modal: 상세·프로필)
core/       — rpc(aria2 JSON-RPC, WS+HTTP fallback)·notifications·iap
features/   — 기능별 로직 (profiles, downloads, new-download, settings)
shared/     — format·base64·i18n(ko/en/zh/ja)·theme·ThemeContext·ConnChip
```

- WebSocket 우선·장애 시 HTTP 폴링 fallback (degraded)
- 상태 관리: zustand + react-query
- 프로필 secret은 SecureStore(Keychain/Keystore) 저장
