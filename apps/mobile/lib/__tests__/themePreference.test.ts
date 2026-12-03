import { resolveScheme, THEME_PREF_KEY } from '../themePreference';

describe('resolveScheme', () => {
  it('system follows OS, null -> light', () => {
    expect(resolveScheme('system', 'light')).toBe('light');
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', null)).toBe('light');
  });
  it('explicit prefs ignore OS', () => {
    for (const os of ['light', 'dark', null] as const) {
      expect(resolveScheme('light', os)).toBe('light');
      expect(resolveScheme('dark', os)).toBe('dark');
    }
  });
  it('key', () => expect(THEME_PREF_KEY).toBe('coachos.themePref'));
});
