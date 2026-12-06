import { act } from 'react';
import { Linking, Text } from 'react-native';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import SettingsScreen from '../app/(tabs)/settings';
import { useSettings } from '../features/settings/store';

jest.mock('expo-router', () => ({
  useRouter: () => ({}),
  useLocalSearchParams: () => ({}),
}));
jest.mock('expo-notifications', () => ({ setNotificationHandler: jest.fn() }));
jest.mock('../core/rpc/ConnectionContext', () => ({
  useConnection: () => ({ conn: null, state: 'connected', profile: null }),
}));

// Play에 등록한 개인정보처리방침 주소 — 스토어 등록정보와 앱 내 링크가 같아야 한다
const PRIVACY_URL = 'https://ariadm.zzizily.com/privacy/';

test('설정 화면의 개인정보처리방침 링크가 4개 언어로 표시되고 Play에 등록한 주소를 연다', async () => {
  useSettings.getState().setLang('en');
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  let screen!: ReactTestRenderer;
  await act(() => { screen = create(<SettingsScreen />); });
  try {
    for (const [lang, label] of [
      ['en', 'Privacy Policy'],
      ['ko', '개인정보처리방침'],
      ['zh', '隐私政策'],
      ['ja', 'プライバシーポリシー'],
    ] as const) {
      await act(() => useSettings.getState().setLang(lang));
      const text = screen.root.findAllByType(Text).find((node) => node.props.children === label);
      expect(text).toBeDefined();
      // RN 테스트 환경의 Pressable은 타입으로 찾을 수 없어, 텍스트에서 위로 올라가 onPress를 가진 조상을 찾는다
      let link: ReactTestInstance | null = text!;
      while (link && typeof link.props.onPress !== 'function') link = link.parent;
      expect(link).not.toBeNull();
      await act(() => link!.props.onPress());
      expect(openURL).toHaveBeenLastCalledWith(PRIVACY_URL);
    }
  } finally {
    await act(() => screen.unmount());
    openURL.mockRestore();
  }
});
