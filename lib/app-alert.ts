import { Alert, type AlertButton, type AlertOptions } from 'react-native';

import { autoTranslate } from '@/lib/i18n';

/** Alert.alert with the active language applied to title, message and buttons. */
export function appAlert(
  title: string,
  message?: string,
  buttons?: AlertButton[],
  options?: AlertOptions
) {
  Alert.alert(
    autoTranslate(title),
    message !== undefined ? autoTranslate(message) : undefined,
    buttons?.map((button) => ({
      ...button,
      text: button.text ? autoTranslate(button.text) : button.text,
    })),
    options
  );
}
