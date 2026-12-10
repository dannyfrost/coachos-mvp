import React, { useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { Canvas, Group, Rect, Text as SkText, matchFont } from '@shopify/react-native-skia';
import {
  Easing,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme, fontFamily } from '../lib/design-system';
import type { WeekDot } from '../lib/streak';

const FONT_SIZE = 120;
const CANVAS_H = 124;
const FILL_MS = 700;
const FILL_EASE = Easing.bezier(0.2, 0.8, 0.2, 1);
const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

type Props = {
  greeting: string;
  name: string;
  streak: number;
  /** Required tasks finished today (weight, steps, meals). */
  done: number;
  total: number;
  submitted: boolean;
  week: WeekDot[];
  unreadCount: number;
  onOpenChat: () => void;
  coachInitials: string;
};

/**
 * Menu hero: the streak number fills with gold as today's tasks complete
 * (1/3, 2/3, full). Reduce Motion jumps to the new fill.
 */
export default function StreakHero({
  greeting,
  name,
  streak,
  done,
  total,
  submitted,
  week,
  unreadCount,
  onOpenChat,
  coachInitials,
}: Props) {
  const T = useTheme();
  const styles = useMemo(() => makeStyles(T), [T]);

  const label = String(streak);
  const font = useMemo(
    () => matchFont({ fontFamily: Platform.select({ ios: 'Helvetica', default: 'sans-serif' }) as string, fontSize: FONT_SIZE, fontWeight: '800' }),
    []
  );
  // Fallback width if the platform font manager returns no typeface.
  const textW = font?.measureText?.(label)?.width || label.length * FONT_SIZE * 0.6;
  const canvasW = Math.max(textW + 8, 80);

  const pct = total > 0 ? Math.min(1, done / total) : 0;
  const fill = useSharedValue(pct);
  useEffect(() => {
    if (T.reduceMotion) fill.value = pct;
    else fill.value = withTiming(pct, { duration: FILL_MS, easing: FILL_EASE });
  }, [pct, T.reduceMotion, fill]);

  // Gold rises from the baseline up: clip rect grows upward.
  const clip = useDerivedValue(() => {
    const h = CANVAS_H * fill.value;
    return { x: 0, y: CANVAS_H - h, width: canvasW, height: h };
  });

  const nextDay = streak + 1;
  const caption = submitted
    ? 'day streak. Today is logged.'
    : done >= total && total > 0
    ? `Submit today's log to make it day ${nextDay}`
    : `${total - done} of ${total} to go. Submit to make it day ${nextDay}`;

  return (
    <View style={styles.hero} accessibilityLabel={`${streak} day streak. ${caption}`}>
      <View style={styles.topRow}>
        <View>
          <Text style={styles.greet}>{greeting}</Text>
          <Text style={styles.name}>{name}</Text>
        </View>
        <TouchableOpacity
          onPress={onOpenChat}
          accessibilityRole="button"
          accessibilityLabel={unreadCount > 0 ? `Open chat, ${unreadCount} unread` : 'Open chat'}
          style={styles.coachBtn}
        >
          <Text style={styles.coachInitials}>{coachInitials}</Text>
          {unreadCount > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      <View style={{ width: canvasW, height: CANVAS_H }}>
        <Canvas style={{ width: canvasW, height: CANVAS_H }}>
          {font ? (
          <>
          <SkText x={0} y={CANVAS_H - 12} text={label} font={font} color={T.track} />
          <Group clip={clip}>
            <SkText x={0} y={CANVAS_H - 12} text={label} font={font} color={T.gold} />
          </Group>
          </>
          ) : null}
        </Canvas>
      </View>
      <Text style={styles.caption}>{caption}</Text>

      <View style={styles.dots}>
        {week.map((d) => {
          const letter = DAY_LETTERS[new Date(`${d.date}T00:00:00Z`).getUTCDay()];
          return (
            <View key={d.date} style={styles.dotCol}>
              <View
                style={[
                  styles.dot,
                  d.submitted && styles.dotOn,
                  d.isToday && !d.submitted && styles.dotToday,
                ]}
              />
              <Text style={[styles.dotLetter, d.isToday && styles.dotLetterToday]}>{letter}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const makeStyles = (T: ReturnType<typeof useTheme>) =>
  StyleSheet.create({
    hero: {
      backgroundColor: T.hero,
      paddingHorizontal: 22,
      paddingTop: 72,
      marginHorizontal: -20,
      marginTop: -52,
      paddingBottom: 22,
      borderBottomLeftRadius: 28,
      borderBottomRightRadius: 28,
      marginBottom: 14,
    },
    topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    greet: { color: T.onHero, opacity: 0.7, fontSize: 13, fontFamily: fontFamily.bodyMedium },
    name: { color: T.onHero, fontSize: 22, fontFamily: fontFamily.bodyBold },
    coachBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: T.gold,
      alignItems: 'center',
      justifyContent: 'center',
    },
    coachInitials: { color: T.onGold, fontFamily: fontFamily.bodyBold, fontSize: 15 },
    badge: {
      position: 'absolute',
      top: -4,
      right: -4,
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: T.orange,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 4,
    },
    badgeText: { color: '#fff', fontSize: 10, fontFamily: fontFamily.bodyBold },
    caption: { color: T.onHero, opacity: 0.85, fontSize: 14, fontFamily: fontFamily.bodyMedium, marginTop: 2 },
    dots: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 18 },
    dotCol: { alignItems: 'center', gap: 6 },
    dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: T.track },
    dotOn: { backgroundColor: T.gold },
    dotToday: { backgroundColor: 'transparent', borderWidth: 2, borderColor: T.gold },
    dotLetter: { color: T.onHero, opacity: 0.55, fontSize: 11, fontFamily: fontFamily.bodyMedium },
    dotLetterToday: { opacity: 1 },
  });
