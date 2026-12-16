import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/dashboard/dashboard-text';
import { LegalPage, type LegalSection } from '@/components/legal/legal-page';
import { Fonts } from '@/constants/theme';
import { scaled } from '@/lib/responsive';
import { usePersistedState } from '@/lib/storage';
import { useAppColors, usePaletteStyles, type AppColorsOf } from '@/lib/app-theme';
import { appAlert } from '@/lib/app-alert';

const C_LIGHT = {
  green: '#2E7D5B',
  red: '#B91C1C',
};

const SECTIONS: LegalSection[] = [
  {
    title: '1. Çfarë janë cookies?',
    paragraphs: [
      'Cookies janë skedarë të vegjël teksti që ruhen në pajisjen tuaj kur përdorni GoalHub përmes një shfletuesi. Ato ndihmojnë në funksionimin e platformës, ruajtjen e sesionit dhe mbajtjen mend të disa preferencave tuaja.',
    ],
  },
  {
    title: '2. Llojet e cookies që përdorim',
    paragraphs: [
      'GoalHub mund të përdorë cookies thelbësore për autentikimin, sigurinë dhe funksionimin e llogarisë, cookies funksionale për ruajtjen e preferencave si gjuha ose tema dhe, kur aktivizohen, cookies analitike për të kuptuar përdorimin dhe performancën e platformës.',
    ],
  },
  {
    title: '3. Qëllimi i përdorimit',
    paragraphs: [
      'Cookies përdoren për të mbajtur sesionin tuaj aktiv, për të ruajtur cilësimet dhe preferencat tuaja, për të ofruar funksione të sigurta dhe për të përmirësuar performancën dhe përvojën e përdorimit të GoalHub.',
      'Nuk përdorim cookies për reklamim të personalizuar dhe nuk i shesim të dhënat e mbledhura përmes tyre.',
    ],
  },
  {
    title: '4. Cookies nga palë të treta',
    paragraphs: [
      'Disa cookies mund të vendosen nga ofrues të autorizuar të shërbimeve që përdorim për funksione të tilla si autentikimi, siguria, hosting-u ose analiza e përdorimit. Këta ofrues mund të kenë politikat e tyre të privatësisë dhe cookies.',
    ],
  },
  {
    title: '5. Menaxhimi i cookies',
    paragraphs: [
      'Ju mund të kontrolloni, kufizoni ose fshini cookies përmes cilësimeve të shfletuesit tuaj. Megjithatë, çaktivizimi i cookies thelbësore mund të bëjë që disa funksione të GoalHub të mos funksionojnë siç duhet.',
      'Nëse GoalHub ofron një mekanizëm për menaxhimin e pëlqimit për cookies, mund të ndryshoni preferencat tuaja përmes atij mekanizmi.',
    ],
  },
  {
    title: '6. Kontakti',
    paragraphs: [
      'Për çdo pyetje lidhur me përdorimin e cookies dhe privatësinë, mund të na kontaktoni në: contact@div-ks.com',
    ],
  },
];

type CookieChoice = 'all' | 'necessary' | 'none';

const CHOICE_LABEL: Record<CookieChoice, string> = {
  all: 'të gjitha cookies',
  necessary: 'vetëm cookies e nevojshme',
  none: 'asnjë cookie opsionale',
};

export default function CookiesPolicyScreen() {
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const [choice, setChoice] = usePersistedState<CookieChoice | null>(
    'cookie-consent',
    null,
  );

  const choose = (value: CookieChoice) => {
    setChoice(value);
    appAlert('Preferenca u ruajt', `Zgjedhja juaj: ${CHOICE_LABEL[value]}.`);
  };

  return (
    <LegalPage
      title="Politika e Cookies"
      sections={SECTIONS}
      footer={
        <View style={styles.actions}>
          {choice ? (
            <Text style={styles.saved}>
              Zgjedhja juaj aktuale: {CHOICE_LABEL[choice]}.
            </Text>
          ) : null}

          <Pressable
            onPress={() => choose('all')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.btn, styles.allowAll, pressed && styles.pressed]}
          >
            <Text style={styles.btnLight}>Prano të gjitha cookies</Text>
          </Pressable>

          <Pressable
            onPress={() => choose('necessary')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.btn, styles.necessary, pressed && styles.pressed]}
          >
            <Text style={styles.btnGreen}>Prano vetëm cookies e nevojshme</Text>
          </Pressable>

          <Pressable
            onPress={() => choose('none')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.btn, styles.denyAll, pressed && styles.pressed]}
          >
            <Text style={styles.btnLight}>Refuzo të gjitha cookies</Text>
          </Pressable>
        </View>
      }
    />
  );
}

const createStyles = (C: AppColorsOf<typeof C_LIGHT>) => StyleSheet.create(
  scaled({
    actions: {
      marginTop: 26,
      gap: 9,
    },

    saved: {
      fontFamily: Fonts.bodyMedium,
      fontSize: 12.5,
      lineHeight: 17,
      color: C.greenText,
      textAlign: 'center',
      marginBottom: 2,
    },

    btn: {
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
      paddingHorizontal: 14,
    },

    allowAll: {
      backgroundColor: C.greenFill,
    },

    necessary: {
      backgroundColor: 'transparent',
      borderWidth: 1.5,
      borderColor: C.greenBorder,
    },

    denyAll: {
      backgroundColor: C.redFill,
    },

    btnLight: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 13.5,
      color: '#FFFFFF',
    },

    btnGreen: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 13.5,
      color: C.greenText,
    },

    pressed: {
      opacity: 0.5,
    },
  }),
);
