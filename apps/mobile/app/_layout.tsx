import { useRef } from 'react';
import { PanResponder, View } from 'react-native';
import { Stack, router, usePathname } from 'expo-router';
import { isBackSwipe } from '../lib/swipeTabs';
import { StatusBar } from 'expo-status-bar';
import {
  useFonts,
  PublicSans_400Regular,
  PublicSans_500Medium,
  PublicSans_600SemiBold,
  PublicSans_700Bold,
  PublicSans_800ExtraBold,
} from '@expo-google-fonts/public-sans';
import { useTheme } from '../lib/design-system';
import { ThemeProvider } from '../lib/ThemeContext';
// Registers the steps background task's TaskManager.defineTask call
// unconditionally at app startup — required so Android can find the
// task by name when it headless-relaunches the JS engine to run it,
// regardless of which screen was showing when the app was backgrounded.
import '../lib/stepsBackgroundTask';

// ThemeProvider wraps the WHOLE app here (not just the (client) group), so
// every route — messages, login, change-password — follows the stored
// Midnight/Mid Light pref instead of falling back to the OS scheme.
export default function RootLayout() {
  return (
    <ThemeProvider>
      <RootStack />
    </ThemeProvider>
  );
}

function RootStack() {
  const T = useTheme();
  const path = useRef('');
  path.current = usePathname();
  // Android's native stack has no swipe-back, so pushed screens get one here.
  const back = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) =>
        g.numberActiveTouches === 1 && isBackSwipe(path.current, g.dx, g.dy) && router.canGoBack(),
      onPanResponderRelease: (_, g) => {
        if (g.dx > 70 || g.vx > 0.5) router.back();
      },
    })
  ).current;
  const [fontsLoaded] = useFonts({
    PublicSans_400Regular,
    PublicSans_500Medium,
    PublicSans_600SemiBold,
    PublicSans_700Bold,
    PublicSans_800ExtraBold,
  });

  if (!fontsLoaded) {
    return <View style={{ flex: 1, backgroundColor: T.screenBg }} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: T.screenBg }} {...back.panHandlers}>
      {/* Screens with a blue header need light icons in Mid Light too. */}
      <StatusBar
        style={T.scheme === 'dark' || ['/home', '/settings', '/messages'].includes(path.current) ? 'light' : 'dark'}
      />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
          gestureEnabled: true,
          gestureDirection: 'horizontal',
          contentStyle: { backgroundColor: T.screenBg },
        }}
      />
    </View>
  );
}
