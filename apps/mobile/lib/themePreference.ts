export type ThemePref = 'light' | 'dark';

export const THEME_PREF_KEY = 'coachos.themePref';

// Pref is the scheme directly now ("Mid Light" / "Midnight"); no OS-follow.
export function resolveScheme(pref: ThemePref): 'light' | 'dark' {
  return pref;
}
