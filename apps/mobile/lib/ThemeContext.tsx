import React, { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { THEME_PREF_KEY, ThemePref } from './themePreference';

type Ctx = { pref: ThemePref; setPref: (p: ThemePref) => void };

// Default = Midnight (dark). No OS-follow option anymore.
export const ThemeContext = createContext<Ctx>({ pref: 'dark', setPref: () => {} });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>('dark');

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(THEME_PREF_KEY)
      .then((v) => {
        if (alive && (v === 'light' || v === 'dark')) setPrefState(v);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Midnight switch cross-fade (300 ms): cover with the old background, fade it out.
  const [fadeFrom, setFadeFrom] = useState<string | null>(null);
  const fade = useSharedValue(0);
  const prefRef = useRef(pref);
  prefRef.current = pref;
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.value }));

  // Reduce Motion cached synchronously so the overlay can go up in the same tick as the theme swap.
  const reduceRef = useRef(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => {
        reduceRef.current = !!v;
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v: boolean) => {
      reduceRef.current = !!v;
    });
    return () => sub?.remove?.();
  }, []);

  const setPref = useCallback((p: ThemePref) => {
    const prev = prefRef.current;
    if (p !== prev && !reduceRef.current) {
      // Lazy require: design-system imports this file, so a top-level import would be circular.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const ds = require('./design-system') as typeof import('./design-system');
      setFadeFrom((prev === 'dark' ? ds.darkTheme : ds.lightTheme).screenBg);
      fade.value = 1;
      fade.value = withTiming(0, { duration: 300 }, (done) => {
        if (done) runOnJS(setFadeFrom)(null);
      });
    }
    setPrefState(p);
    AsyncStorage.setItem(THEME_PREF_KEY, p).catch(() => {});
  }, [fade]);

  const value = useMemo(() => ({ pref, setPref }), [pref, setPref]);
  return (
    <ThemeContext.Provider value={value}>
      {children}
      {fadeFrom !== null && (
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: fadeFrom }, fadeStyle]}
        />
      )}
    </ThemeContext.Provider>
  );
}
