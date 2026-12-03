import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DayMenu, autoIndex, shuffleIndex } from './dayMenus';
import { getTodayISO } from './stats';

const KEY = 'day-menu-choice';
export type MenuMode = 'auto' | 'shuffle' | 'choose';
type Choice = { day: string; name: string; mode: MenuMode };

/** Today's menu. A shuffle or manual choice lasts until midnight, then Auto resumes. */
// shortcut: the choice stays on this phone; sync it once the coach marker table exists.
export function useDayMenu(menus: DayMenu[]) {
  const day = getTodayISO();
  const [choice, setChoice] = useState<Choice | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => v && setChoice(JSON.parse(v)))
      .catch(() => {});
  }, []);
  const picked = choice?.day === day ? menus.findIndex((m) => m.name === choice.name) : -1;
  const index = picked >= 0 ? picked : menus.length ? autoIndex(day, menus.length) : 0;
  const save = (next: Choice | null) => {
    setChoice(next);
    (next ? AsyncStorage.setItem(KEY, JSON.stringify(next)) : AsyncStorage.removeItem(KEY)).catch(() => {});
  };
  return {
    today: menus[index] as DayMenu | undefined,
    mode: (picked >= 0 ? choice!.mode : 'auto') as MenuMode,
    auto: () => save(null),
    shuffle: () => save({ day, name: menus[shuffleIndex(index, menus.length)].name, mode: 'shuffle' }),
    choose: (name: string) => save({ day, name, mode: 'choose' }),
  };
}
