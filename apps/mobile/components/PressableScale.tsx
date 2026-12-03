import React, { useState } from 'react';
import { Pressable, PressableProps, StyleProp, ViewStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Pressable with a physical scale-0.97 press-in (120ms Reanimated CSS
 * transition, transform only). Reduced motion: no scale, opacity dip only.
 */
export function PressableScale({
  style,
  onPressIn,
  onPressOut,
  disabled,
  ...rest
}: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const [down, setDown] = useState(false);
  const active = down && !disabled;
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => {
        setDown(true);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        setDown(false);
        onPressOut?.(e);
      }}
      style={[
        style,
        reduce
          ? { opacity: active ? 0.7 : 1 }
          : {
              transform: [{ scale: active ? 0.97 : 1 }],
              transitionProperty: 'transform',
              transitionDuration: '120ms',
              transitionTimingFunction: 'ease-out',
            },
      ]}
    />
  );
}

const pulse = {
  animationName: { from: { opacity: 0.5 }, to: { opacity: 1 } },
  animationDuration: '900ms',
  animationIterationCount: 'infinite',
  animationDirection: 'alternate',
  animationTimingFunction: 'ease-in-out',
} as const;

/** Looping opacity 0.5<->1 on the UI thread. Reduced motion: static. */
export function Pulse({
  active = true,
  style,
  children,
}: {
  active?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <Animated.View style={[style, active && !reduceMotion ? pulse : null]}>{children}</Animated.View>
  );
}
