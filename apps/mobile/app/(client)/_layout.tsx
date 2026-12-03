import React, { useRef, useEffect, useState, useMemo, ComponentProps } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  useWindowDimensions,
} from 'react-native';
import { router, withLayoutContext } from 'expo-router';
import {
  createMaterialTopTabNavigator,
  type MaterialTopTabBarProps,
} from '@react-navigation/material-top-tabs';
import { ChartColumn, House, Settings, Utensils } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Theme, useTheme, fontFamily, translucentCardShadow, GlassSurface } from '../../lib/design-system';
import { selection } from '../../lib/haptics';
import * as Notifications from 'expo-notifications';
import { slotFromReminderId } from '../../lib/mealReminders';
import { isDailyLogReminderId } from '../../lib/dailyLogReminders';

type CustomTabBarProps = MaterialTopTabBarProps;

// Native pager: screens follow the finger. Tab bar stays our floating capsule.
const Tabs = withLayoutContext(createMaterialTopTabNavigator().Navigator);

function TabItem({
  route,
  isFocused,
  descriptor,
  navigation,
}: {
  route: CustomTabBarProps['state']['routes'][number];
  isFocused: boolean;
  descriptor: CustomTabBarProps['descriptors'][string];
  navigation: CustomTabBarProps['navigation'];
}) {
  const T = useTheme();
  const styles = useMemo(() => makeStyles(T), [T]);
  const scaleAnim = useRef(new Animated.Value(isFocused ? 1.18 : 1.0)).current;

  useEffect(() => {
    const target = isFocused ? 1.18 : 1.0;
    if (T.reduceMotion) {
      scaleAnim.setValue(target); // no spring under Reduce Motion
      return;
    }
    Animated.spring(scaleAnim, {
      toValue: target,
      friction: 6,
      tension: 140,
      useNativeDriver: true,
    }).start();
  }, [isFocused, scaleAnim, T.reduceMotion]);

  const { options } = descriptor;
  const label =
    options.tabBarLabel !== undefined
      ? options.tabBarLabel
      : options.title !== undefined
      ? options.title
      : route.name;

  const onPress = () => {
    const event = navigation.emit({
      type: 'tabPress',
      target: route.key,
      canPreventDefault: true,
    });

    if (!isFocused && !event.defaultPrevented) {
      selection(); // light tick on tab change
      navigation.navigate(route.name, route.params);
    }
  };

  const onLongPress = () => {
    navigation.emit({
      type: 'tabLongPress',
      target: route.key,
    });
  };

  const iconColor = isFocused ? T.primary : T.muted;
  const iconElement = options.tabBarIcon
    ? options.tabBarIcon({
        focused: isFocused,
        color: iconColor,
      })
    : null;

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={isFocused ? { selected: true } : {}}
      accessibilityLabel={
        options.tabBarAccessibilityLabel ??
        (typeof label === 'string' ? label : undefined)
      }
      testID={(options as { tabBarTestID?: string }).tabBarTestID}
      onPress={onPress}
      onLongPress={onLongPress}
      activeOpacity={0.8}
      style={styles.tabButton}
    >
      <Animated.View
        style={[styles.iconContainer, { transform: [{ scale: scaleAnim }] }]}
      >
        {iconElement}
      </Animated.View>
      {typeof label === 'string' ? (
        <Text
          numberOfLines={1}
          style={[
            styles.tabLabel,
            {
              color: isFocused ? T.primary : T.muted,
              fontFamily: isFocused
                ? fontFamily.bodyBold
                : fontFamily.bodySemiBold,
              fontWeight: isFocused ? '700' : '600',
            },
          ]}
        >
          {label}
        </Text>
      ) : typeof label === 'function' ? (
        label({
          focused: isFocused,
          color: iconColor,
          children: typeof options.title === 'string' ? options.title : route.name,
        })
      ) : null}
    </TouchableOpacity>
  );
}

function CustomTabBar({
  state,
  descriptors,
  navigation,
}: CustomTabBarProps) {
  const T = useTheme();
  const styles = useMemo(() => makeStyles(T), [T]);
  const safeAreaInsets = useSafeAreaInsets();
  const insets = safeAreaInsets;
  const dimensions = useWindowDimensions();
  const [barWidth, setBarWidth] = useState(dimensions.width);

  const focusedRoute = state.routes[state.index];
  const activeIndex = state.index;

  return (
    <View
      onLayout={(e) => {
        const measuredWidth = e.nativeEvent.layout.width;
        if (measuredWidth > 0 && measuredWidth !== barWidth) {
          setBarWidth(measuredWidth);
        }
      }}
      style={[
        styles.tabBarContainer,
        {
          // Float the capsule above the device's safe-area bottom inset
          // (home indicator / gesture-nav bar) instead of sitting flush
          // against it.
          bottom: insets.bottom + 16,
        },
      ]}
    >
      {/* Functional-layer glass: real blur on iOS, opaque on Android /
          Reduce Transparency (see GlassSurface). */}
      <GlassSurface radius={32} style={StyleSheet.absoluteFill} />
      {/* Tabs */}
      <View style={styles.tabsRow}>
        {state.routes.map((route) => {
          const isFocused = focusedRoute?.key === route.key;
          return (
            <TabItem
              key={route.key}
              route={route}
              isFocused={isFocused}
              descriptor={descriptors[route.key]}
              navigation={navigation}
            />
          );
        })}
      </View>
    </View>
  );
}

// ThemeProvider now lives at the root layout, wrapping the whole app.
export default function ClientLayout() {
  return <ClientTabs />;
}

function ClientTabs() {
  const T = useTheme();
  const tapped = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const id = tapped?.notification.request.identifier;
    const slot = slotFromReminderId(id);
    if (!slot && !isDailyLogReminderId(id)) return;
    Notifications.clearLastNotificationResponseAsync().catch(() => {});
    if (slot) router.navigate({ pathname: '/(client)/meals', params: { snap: slot, at: String(Date.now()) } });
    else router.navigate('/(client)/home');
  }, [tapped]);
  return (
    <Tabs
      tabBar={(props: CustomTabBarProps) => <CustomTabBar {...props} />}
      tabBarPosition="bottom"
      style={{ backgroundColor: T.screenBg }}
      screenOptions={{
        lazy: false,
        animationEnabled: !T.reduceMotion,
        sceneStyle: { backgroundColor: T.screenBg },
        tabBarActiveTintColor: T.primary,
        tabBarInactiveTintColor: T.muted,
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'Menu',
          tabBarIcon: ({ focused, color }: { focused: boolean; color: string }) => (
            <House size={22} color={color} strokeWidth={focused ? 2.4 : 2} />
          ),
        }}
      />
      <Tabs.Screen
        name="meals"
        options={{
          title: 'Meals',
          tabBarIcon: ({ focused, color }: { focused: boolean; color: string }) => (
            <Utensils size={22} color={color} strokeWidth={focused ? 2.4 : 2} />
          ),
        }}
      />
      <Tabs.Screen
        name="report"
        options={{
          title: 'My Progress',
          tabBarIcon: ({ focused, color }: { focused: boolean; color: string }) => (
            <ChartColumn size={22} color={color} strokeWidth={focused ? 2.4 : 2} />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ focused, color }: { focused: boolean; color: string }) => (
            <Settings size={22} color={color} strokeWidth={focused ? 2.4 : 2} />
          ),
        }}
      />
    </Tabs>
  );
}

const makeStyles = (T: Theme) =>
  StyleSheet.create({
  tabBarContainer: {
    // Floating capsule: lifted off the screen edges and above the safe
    // area (see the inline `bottom` offset above). Fill/blur/border now come
    // from the GlassSurface rendered as an absolute-fill child.
    position: 'absolute',
    left: 16,
    right: 16,
    borderRadius: 32,
    paddingTop: 10,
    paddingBottom: 10,
    zIndex: 20,
    ...translucentCardShadow,
  },
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  iconContainer: {
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    fontSize: 11,
    marginTop: 2,
    letterSpacing: -0.1,
  },
});
