export const TAB_ORDER = ['home', 'meals', 'report', 'settings'] as const;

export const isHorizontalSwipe = (dx: number, dy: number) => Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy) * 2;

/** A rightward swipe on a pushed screen (anything that is not a tab) means "go back". */
export const isBackSwipe = (path: string, dx: number, dy: number) =>
  dx > 0 && isHorizontalSwipe(dx, dy) && !(TAB_ORDER as readonly string[]).includes(path.split('/').pop() ?? '');
