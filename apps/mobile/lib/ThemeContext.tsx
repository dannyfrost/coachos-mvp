import React, { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { THEME_PREF_KEY, ThemePref } from './themePreference';

type Ctx = { pref: ThemePref; setPref: (p: ThemePref) => void };

// Default (no provider mounted) = follow OS.
export const ThemeContext = createContext<Ctx>({ pref: 'system', setPref: () => {} });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>('system');

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(THEME_PREF_KEY)
      .then((v) => {
        if (alive && (v === 'light' || v === 'dark' || v === 'system')) setPrefState(v);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const setPref = useCallback((p: ThemePref) => {
    setPrefState(p);
    AsyncStorage.setItem(THEME_PREF_KEY, p).catch(() => {});
  }, []);

  const value = useMemo(() => ({ pref, setPref }), [pref, setPref]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
