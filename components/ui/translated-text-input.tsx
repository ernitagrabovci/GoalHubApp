import { forwardRef, type ComponentRef } from 'react';
import { TextInput as RNTextInput, type TextInputProps } from 'react-native';

import { translateNode, useLanguage } from '@/lib/i18n';

/**
 * TextInput that translates its placeholder and accessibility label to the
 * active language so hardcoded Albanian hints follow the language switch.
 */
export const TextInput = forwardRef<ComponentRef<typeof RNTextInput>, TextInputProps>(
  function TextInput({ placeholder, accessibilityLabel, children, ...rest }, ref) {
    const { tr } = useLanguage();
    return (
      <RNTextInput
        ref={ref}
        {...rest}
        placeholder={typeof placeholder === 'string' ? tr(placeholder) : placeholder}
        accessibilityLabel={
          typeof accessibilityLabel === 'string' ? tr(accessibilityLabel) : accessibilityLabel
        }
      >
        {translateNode(children, tr)}
      </RNTextInput>
    );
  }
);
