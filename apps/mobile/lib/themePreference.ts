export type ThemePref = 'system' | 'light' | 'dark';

export const THEME_PREF_KEY = 'coachos.themePref';

export function resolveScheme(
  pref: ThemePref,
  osScheme: 'light' | 'dark' | null | undefined
): 'light' | 'dark' {
  return pref === 'system' ? osScheme ?? 'light' : pref;
}
