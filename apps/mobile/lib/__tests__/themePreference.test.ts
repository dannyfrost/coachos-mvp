import { resolveScheme, THEME_PREF_KEY } from '../themePreference';

describe('resolveScheme', () => {
  it('pref is the scheme', () => {
    expect(resolveScheme('light')).toBe('light');
    expect(resolveScheme('dark')).toBe('dark');
  });
  it('key', () => expect(THEME_PREF_KEY).toBe('coachos.themePref'));
});
