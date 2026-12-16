import {
  useEffect,
  useState,
} from 'react';
import { Animated,
  StyleSheet,
  View,
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Fonts, Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { Easings, Motion, useReducedMotion } from '@/lib/motion';
import { useTheme, useThemedStyles } from '@/lib/theme';
import { Text } from '@/components/dashboard/dashboard-text';
import { useLanguage } from '@/lib/i18n';

/** Horizontal progress bar — label + value on top, fill below. */
export function StatBar({
  label,
  value,
  max = 10,
  color,
  display,
}: {
  label: string;
  value: number;
  max?: number;
  color?: string;
  /** Text shown next to the label; defaults to the numeric value. */
  display?: string;
}) {
  const { tr } = useLanguage();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const [grow] = useState(() => new Animated.Value(0));
  const accent = color ?? colors.mint;
  const pct = Math.min(Math.max(value / max, 0), 1) * 100;
  const width = `${pct}%` as const;

  useEffect(() => {
    Animated.timing(grow, {
      toValue: 1,
      duration: reduced ? 0 : Motion.complex,
      easing: Easings.enter,
      useNativeDriver: true,
    }).start();
  }, [grow, reduced]);

  return (
    <View style={styles.barRow}>
      <View style={styles.barLabels}>
        <Text style={styles.barLabel}>{label}</Text>
        <Text style={[styles.barValue, { color: accent }]}>{display ?? value}</Text>
      </View>
      <View
        style={styles.barTrack}
        accessibilityRole="progressbar"
        accessibilityLabel={tr(label)}
        accessibilityValue={{ min: 0, max, now: value }}
      >
        <Animated.View
          style={[
            styles.barFill,
            {
              width,
              backgroundColor: accent,
              transformOrigin: 'left',
              transform: [{ scaleX: grow }],
            },
          ]}
        />
      </View>
    </View>
  );
}

/** Circular progress indicator with a centered label. */
export function Ring({
  size = 76,
  stroke = 6,
  progress,
  color,
  label,
  sublabel,
}: {
  size?: number;
  stroke?: number;
  /** 0..1 fraction. */
  progress: number;
  color?: string;
  label?: string;
  sublabel?: string;
}) {
  const { tr } = useLanguage();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const accent = color ?? colors.mint;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const clamped = Math.min(Math.max(progress, 0), 1);
  const offset = circumference * (1 - clamped);
  const center = size / 2;

  return (
    <View
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
      accessibilityRole="progressbar"
      accessibilityLabel={label ? tr(label) : undefined}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
    >
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle
          cx={center}
          cy={center}
          r={r}
          stroke={colors.surfaceAlt}
          strokeWidth={stroke}
          fill="none"
        />
        <Circle
          cx={center}
          cy={center}
          r={r}
          stroke={accent}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform={`rotate(-90 ${center} ${center})`}
        />
      </Svg>
      <View style={styles.ringLabel}>
        {label ? <Text style={[styles.ringLabelText, { color: accent }]}>{label}</Text> : null}
        {sublabel ? <Text style={styles.ringSubText}>{sublabel}</Text> : null}
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  barRow: {
    gap: 4,
  },
  barLabels: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  barLabel: {
    fontFamily: Fonts.body,
    fontSize: 12,
    color: colors.textSecondary,
    textTransform: 'lowercase',
  },
  barValue: {
    fontFamily: Fonts.bodySemiBold,
    fontSize: 12,
  },
  barTrack: {
    height: 6,
    borderRadius: Radius.pill,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: Radius.pill,
  },
  ringLabel: {
    alignItems: 'center',
    gap: 0,
  },
  ringLabelText: {
    fontFamily: Fonts.headingSemiBold,
    fontSize: 18,
    letterSpacing: -0.5,
  },
  ringSubText: {
    fontFamily: Fonts.bodyMedium,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: colors.textMuted,
    marginTop: Spacing.xs,
  },
});
