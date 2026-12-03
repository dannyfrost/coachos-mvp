import React from 'react';
import { DimensionValue, StyleProp, View, ViewStyle } from 'react-native';
import { Pulse } from './PressableScale';
import { Card, useTheme } from '../lib/design-system';

/** Themed shimmer block. Reduced motion -> static muted block. */
export function Skeleton({
  width = '100%',
  height = 16,
  radius = 8,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  return (
    <Pulse
      style={[
        { width, height, borderRadius: radius, backgroundColor: t.glassBorder },
        style,
      ]}
    >
      {null}
    </Pulse>
  );
}

/** Header line + N card placeholders, roughly the shape of a content screen. */
export function SkeletonGroup({
  cards = 3,
  cardHeight = 110,
  style,
}: {
  cards?: number;
  cardHeight?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ gap: 12, paddingTop: 8 }, style]} accessibilityLabel="Loading" accessibilityRole="progressbar">
      <Skeleton width="45%" height={22} />
      {Array.from({ length: cards }, (_, i) => (
        <Card key={i}>
          <Skeleton width="35%" height={12} />
          <Skeleton height={cardHeight - 60} radius={12} style={{ marginTop: 12 }} />
        </Card>
      ))}
    </View>
  );
}
export { Pulse };
