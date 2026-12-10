import React, { useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { Canvas, Group, Text as SkText, matchFont } from '@shopify/react-native-skia';
import { Easing, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, fontFamily } from '../lib/design-system';
import type { WeekDot } from '../lib/streak';

const FONT_SIZE = 140;
const CANVAS_H = 118;
const FILL_MS = 700;
const FILL_EASE = Easing.bezier(0.2, 0.8, 0.2, 1);
const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

type Props = {
  date: string;
  /** "Sami, on track" */
  title: string;
  streak: number;
  /** 0..1 share of the number filled gold. */
  fill: number;
  caption: string;
  week: WeekDot[];
  /** Coach's latest message, or the coach's name. */
  chatText: string;
  coachInitials: string;
  unreadCount: number;
  onOpenChat: () => void;
};

/**
 * Menu hero: top row with the coach chat pill, the streak number filling with
 * gold as today's tasks complete, and the week dots. Reduce Motion jumps.
 */
export default function StreakHero({
  date,
  title,
  streak,
  fill: pct,
  caption,
  week,
  chatText,
  coachInitials,
  unreadCount,
  onOpenChat,
}: Props) {
  const T = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(T), [T]);

  const label = String(streak);
  const font = useMemo(
    () => matchFont({ fontFamily: Platform.select({ ios: 'Helvetica', default: 'sans-serif-condensed' }) as string, fontSize: FONT_SIZE, fontWeight: '800' }),
    []
  );
  // Fallback width if the platform font manager returns no typeface.
  const textW = font?.measureText?.(label)?.width || label.length * FONT_SIZE * 0.55;
  const canvasW = Math.ceil(textW + 16);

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

  return (
    <View style={[styles.hero, { paddingTop: insets.top + 12 }]}>
      {/* Keeps pull-to-refresh bounce the hero colour. */}
      <View style={styles.overscroll} />
      <View style={styles.topRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.date}>{date}</Text>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
        </View>
        <TouchableOpacity
          onPress={onOpenChat}
          accessibilityRole="button"
          accessibilityLabel={unreadCount > 0 ? `Open chat, ${unreadCount} unread` : 'Open chat'}
          style={styles.chatBtn}
        >
          <View style={styles.avatar}>
            <Text style={styles.initials}>{coachInitials}</Text>
            {unreadCount > 0 && <View style={styles.unread} />}
          </View>
          <Text style={styles.chatText} numberOfLines={1}>{chatText}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.center} accessible accessibilityLabel={`${streak} day streak. ${caption}`}>
        <Canvas style={{ width: canvasW, height: CANVAS_H }}>
          {font ? (
            <>
              <SkText x={8} y={CANVAS_H - 8} text={label} font={font} color="rgba(255,255,255,0.2)" />
              <Group clip={clip}>
                <SkText x={8} y={CANVAS_H - 8} text={label} font={font} color={T.gold} />
              </Group>
            </>
          ) : null}
        </Canvas>
        <Text style={styles.caption}>{caption}</Text>
      </View>

      <View style={styles.week}>
        {week.map((d) => (
          <View
            key={d.date}
            style={[styles.day, d.isToday && styles.dayToday, d.submitted && styles.dayOn]}
          >
            <Text style={[styles.dayLetter, d.submitted && styles.dayLetterOn]}>
              {DAY_LETTERS[new Date(`${d.date}T00:00:00Z`).getUTCDay()]}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const makeStyles = (T: ReturnType<typeof useTheme>) =>
  StyleSheet.create({
    hero: { backgroundColor: T.hero, paddingHorizontal: 20, paddingBottom: 14 },
    overscroll: { position: 'absolute', top: -600, left: 0, right: 0, height: 600, backgroundColor: T.hero },
    topRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    date: { color: T.onHero, opacity: 0.85, fontSize: 12, fontFamily: fontFamily.bodySemiBold },
    title: { color: T.onHero, fontSize: 17, fontFamily: fontFamily.bodyBold },
    chatBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      maxWidth: 170,
      minHeight: 44,
      paddingVertical: 5,
      paddingLeft: 5,
      paddingRight: 12,
      borderRadius: 99,
      backgroundColor: 'rgba(255,255,255,0.12)',
    },
    avatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
    initials: { color: '#2430ff', fontSize: 12, fontFamily: fontFamily.headingExtraBold },
    unread: {
      position: 'absolute',
      top: -2,
      right: -2,
      width: 11,
      height: 11,
      borderRadius: 6,
      backgroundColor: '#ff4a3d',
      borderWidth: 2,
      borderColor: T.hero,
    },
    chatText: { flexShrink: 1, color: T.onHero, fontSize: 12, fontFamily: fontFamily.bodyBold },
    center: { alignItems: 'center', marginTop: 8 },
    caption: { color: T.onHero, fontSize: 18, fontFamily: fontFamily.headingBold, textAlign: 'center', marginTop: 4 },
    week: { flexDirection: 'row', justifyContent: 'center', gap: 9, marginTop: 12 },
    day: {
      width: 30,
      height: 30,
      borderRadius: 15,
      borderWidth: 2,
      borderColor: 'rgba(255,255,255,0.33)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayToday: { borderColor: '#fff', borderStyle: 'dashed' },
    dayOn: { backgroundColor: T.gold, borderColor: T.gold, borderStyle: 'solid' },
    dayLetter: { color: T.onHero, fontSize: 12, fontFamily: fontFamily.headingExtraBold },
    dayLetterOn: { color: T.onGold },
  });
