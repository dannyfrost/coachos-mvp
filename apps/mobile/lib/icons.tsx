import React from 'react';
import { View, StyleSheet, ViewStyle, StyleProp } from 'react-native';
import {
  Calendar,
  Camera,
  Check,
  CheckCheck,
  Flame,
  Footprints,
  HeartPulse,
  Lock,
  LucideIcon,
  MessageCircle,
  Scale,
  User,
  Utensils,
} from 'lucide-react-native';
import { T, useTheme } from './design-system';

export type IconProps = {
  size?: number;
  color?: string;
  strokeWidth?: number;
  style?: StyleProp<ViewStyle>;
};

function wrap(Icon: LucideIcon, defaults: IconProps = {}) {
  return function WrappedIcon(props: IconProps) {
    return <Icon size={20} color="currentColor" {...defaults} {...props} />;
  };
}

export const IconScale = wrap(Scale);
export const IconSteps = wrap(Footprints);
export const IconUtensils = wrap(Utensils);
export const IconCamera = wrap(Camera);
export const IconChat = wrap(MessageCircle);
export const IconFlame = wrap(Flame);
export const IconUser = wrap(User);
export const IconCalendar = wrap(Calendar);
export const IconCross = wrap(HeartPulse);
export const IconCheck = wrap(Check);
export const IconLock = wrap(Lock);
export const IconDoubleCheck = wrap(CheckCheck, { size: 16, color: T.muted });

export type IconKey =
  | 'scale'
  | 'steps'
  | 'utensils'
  | 'camera'
  | 'chat'
  | 'flame'
  | 'user'
  | 'calendar'
  | 'cross'
  | 'check'
  | 'lock';

const ICON_COMPONENTS: Record<IconKey, React.ComponentType<IconProps>> = {
  scale: IconScale,
  steps: IconSteps,
  utensils: IconUtensils,
  camera: IconCamera,
  chat: IconChat,
  flame: IconFlame,
  user: IconUser,
  calendar: IconCalendar,
  cross: IconCross,
  check: IconCheck,
  lock: IconLock,
};

export function Chip({
  iconKey,
  size = 14,
  bg,
  color,
  chipSize = 28,
  radius = 8,
  style,
}: {
  iconKey: IconKey;
  size?: number;
  bg?: string;
  color?: string;
  chipSize?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const Component = ICON_COMPONENTS[iconKey];
  if (!Component) return null;

  return (
    <View
      style={[
        styles.chip,
        {
          width: chipSize,
          height: chipSize,
          borderRadius: radius,
          backgroundColor: bg ?? t.surfaceLow,
        },
        style,
      ]}
    >
      <Component size={size} color={color ?? t.primary} strokeWidth={2} />
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
