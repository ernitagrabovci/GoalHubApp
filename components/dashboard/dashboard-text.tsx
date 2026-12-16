import type { ComponentProps } from 'react';
import { Text as RNText } from 'react-native';

import { translateNode, useLanguage } from '@/lib/i18n';

/**
 * Dashboard <Text> that pins maxFontSizeMultiplier so Android system font-size
 * can't inflate the fixed-height dashboard canvas on top of the width scale.
 * (Text.defaultProps is not honored in RN 0.86, so a wrapper is required.)
 *
 * includeFontPadding is Android-only and adds a few dp of leading the iOS
 * renderer doesn't have; disabling it keeps the fixed-height tiles identical
 * on both platforms. iOS ignores the property.
 *
 * String children pass through the active language so hardcoded Albanian copy
 * renders in English when the user switches language.
 */
export function Text({ style, children, ...props }: ComponentProps<typeof RNText>) {
  const { tr } = useLanguage();
  return (
    <RNText
      {...props}
      maxFontSizeMultiplier={1.0}
      style={[{ includeFontPadding: false }, style]}
    >
      {translateNode(children, tr)}
    </RNText>
  );
}
