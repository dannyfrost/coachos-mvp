import React, { useState } from 'react';
import { ImageStyle, StyleProp, View, ViewStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { Skeleton } from './Skeleton';

/** Contained remote image: skeleton until loaded (or failed), then a 200ms fade. */
export default function FadeInImage({ uri, style }: { uri: string; style: StyleProp<ImageStyle> }) {
  const reduceMotion = useReducedMotion();
  const [done, setDone] = useState(false);
  return (
    <View style={[style as StyleProp<ViewStyle>, { overflow: 'hidden' }]}>
      {!done && <Skeleton style={{ position: 'absolute', height: '100%' }} />}
      <Animated.Image
        source={{ uri }}
        resizeMode="contain"
        onLoadEnd={() => setDone(true)}
        style={[
          { width: '100%', height: '100%', opacity: done ? 1 : 0 },
          reduceMotion ? null : { transitionProperty: 'opacity', transitionDuration: '200ms' },
        ]}
      />
    </View>
  );
}
