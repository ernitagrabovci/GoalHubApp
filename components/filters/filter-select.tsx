import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Text } from '@/components/dashboard/dashboard-text';
import { Elevation, Fonts, LightColors, Radius } from '@/constants/theme';
import { useAppColors } from '@/lib/app-theme';
import { Easings, Motion, useReducedMotion } from '@/lib/motion';
import { I, scaled } from '@/lib/responsive';
import { useLanguage } from '@/lib/i18n';

/**
 * The filter box the list screens share: a button showing the current choice
 * that drops its options open beneath itself. The screen supplies its own box
 * and text styles, so each page keeps its look.
 */

export type FilterOption = { label: string; value: string };

type Props = {
  /** Spoken label for the trigger, e.g. "Filtro sipas ekipit". */
  label: string;
  /** The first entry is the neutral "all" option — its value is `''`. */
  options: FilterOption[];
  value: string;
  onChange: (value: string) => void;
  /** The screen's own box style, so the button matches the page. */
  boxStyle: StyleProp<ViewStyle>;
  textStyle: StyleProp<TextStyle>;
  minWidth?: number;
};

export function FilterSelect({
  label,
  options,
  value,
  onChange,
  boxStyle,
  textStyle,
  minWidth = 170,
}: Props) {
  const { tr } = useLanguage();
  const colors = useAppColors(LightColors);
  const reduced = useReducedMotion();
  const { width: windowWidth } = useWindowDimensions();
  const anchorRef = useRef<ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState({ x: 0, y: 0, width: 0, height: 0 });
  const [reveal] = useState(() => new Animated.Value(0));
  const current = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    reveal.setValue(0);
    Animated.timing(reveal, {
      toValue: 1,
      duration: reduced ? 0 : Motion.standard,
      easing: Easings.enter,
      useNativeDriver: true,
    }).start();
  }, [open, reduced, reveal]);

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    anchorRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
      setOpen(true);
    });
  };

  const menuWidth = Math.min(Math.max(minWidth, anchor.width), windowWidth - 16);
  const menuLeft = Math.max(8, Math.min(anchor.x, windowWidth - menuWidth - 8));

  return (
    <View ref={anchorRef} collapsable={false}>
      <AnimatedPressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={tr(label)}
        accessibilityState={{ expanded: open }}
        hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
        style={({ pressed }) => [boxStyle, pressed && styles.pressed]}
      >
        <Text style={textStyle} numberOfLines={1}>
          {current?.label ?? ''}
        </Text>
        <MaterialCommunityIcons name="chevron-down" size={I(14)} color={colors.text} />
      </AnimatedPressable>

      <Modal
        transparent
        visible={open}
        animationType="none"
        onRequestClose={() => setOpen(false)}
      >
        <View style={styles.overlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setOpen(false)}
            accessibilityRole="button"
            accessibilityLabel={tr('Mbylle filtrin')}
          />
          <Animated.View
            style={[
              styles.menu,
              {
                left: menuLeft,
                top: anchor.y + anchor.height + 2,
                width: menuWidth,
                backgroundColor: colors.surfaceAlt,
                borderColor: colors.border,
                opacity: reveal,
                transform: [
                  {
                    translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [-4, 0] }),
                  },
                ],
              },
            ]}
          >
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {options.map((o) => {
                const active = o.value === value;
                return (
                  <AnimatedPressable
                    key={o.value || 'all'}
                    onPress={() => {
                      onChange(o.value);
                      setOpen(false);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={({ pressed }) => [styles.item, pressed && styles.pressed]}
                  >
                    <Text
                      style={[styles.itemText, { color: colors.text }, active && styles.itemTextActive]}
                      numberOfLines={1}
                    >
                      {o.label}
                    </Text>
                  </AnimatedPressable>
                );
              })}
            </ScrollView>
          </Animated.View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create(
  scaled({
    overlay: {
      flex: 1,
    },

    menu: {
      position: 'absolute',
      maxHeight: 320,
      borderWidth: 1,
      borderRadius: Radius.md,
      overflow: 'hidden',
      ...Elevation.md,
    },

    item: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: 14,
      paddingVertical: 10,
    },

    itemText: {
      fontFamily: Fonts.body,
      fontSize: 13,
    },

    itemTextActive: {
      fontFamily: Fonts.bodyBold,
    },

    pressed: {
      opacity: 0.5,
    },
  }),
);
