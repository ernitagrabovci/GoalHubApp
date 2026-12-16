import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/dashboard/dashboard-text';
import { Fonts } from '@/constants/theme';
import { ApiError } from '@/lib/api/errors';
import { registerPayment } from '@/lib/api/finance';
import type { PickedFile } from '@/lib/api/upload';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { useAppColors, usePaletteStyles, type AppColorsOf } from '@/lib/app-theme';
import { useLanguage } from '@/lib/i18n';

/**
 * Regjistro pagesën — opened from "Regjistro pagesën" on an unpaid row of the
 * financier's Kuotat e anëtarësisë list. The row's own values come in as route
 * params, so the page always mirrors the entry it was opened from.
 *
 * The fee is settled from here: pick how it was paid, attach the receipt if
 * there is one, and save.
 */

const C_LIGHT = {
  white: '#FFFFFF',
  page: '#F7F9F8',
  line: 'rgba(0,0,0,0.025)',

  text: '#17251E',
  gray: '#52645A',
  hint: '#6E6E6E',

  /* Cards are two-tone: a lighter title strip over a deeper body. */
  cardBg: '#E3EEFB',
  headBg: '#F7F9F8',
  frame: '#DCE5DF',
  headLine: 'rgba(30,40,35,0.10)',

  green: '#2E7D5B',
  greenBtn: '#2E7D5B',
  red: '#B91C1C',
  orange: '#B45309',

  inputBorder: '#777777',
};

const STATUS_TONE = (C: AppColorsOf<typeof C_LIGHT>): Record<string, string> => ({
  Paguar: C.green,
  Papaguar: C.orange,
  Skaduar: C.red,
});

/* The three ways the backend accepts a payment, in the label the form shows. */
const PAY_METHODS = ['Kesh', 'Transfer bankar', 'Kartë bankare'];

const METHOD_VALUE: Record<string, 'cash' | 'bank_transfer' | 'card'> = {
  Kesh: 'cash',
  'Transfer bankar': 'bank_transfer',
  'Kartë bankare': 'card',
};

/** Today as `YYYY-MM-DD`, the only date the form can submit. */
function today(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export default function RegisterPaymentScreen() {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const router = useRouter();
  const { token, signOut } = useSession();

  const params = useLocalSearchParams<{
    id?: string;
    playerId?: string;
    name?: string;
    team?: string;
    period?: string;
    amount?: string;
    due?: string;
    status?: string;
  }>();

  const feeId = params.id ? Number(params.id) : null;
  const playerId = params.playerId ? Number(params.playerId) : null;

  const name = params.name ?? '—';
  const team = params.team ?? '—';
  const period = params.period ?? '—';
  const amount = params.amount ?? '—';
  const due = params.due ?? '—';
  const status = params.status ?? '—';

  const [method, setMethod] = useState(PAY_METHODS[0]);
  const [doc, setDoc] = useState<PickedFile | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* Only pdf/jpg/jpeg/png are accepted by the backend's `document` rule. */
  const pickDoc = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'image/jpeg', 'image/png'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    setDoc({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? null });
  };

  const save = () => {
    if (!token || saving) return;
    if (!feeId || Number.isNaN(feeId) || !playerId || Number.isNaN(playerId)) {
      setError('Mungon kuota ose lojtari.');
      return;
    }

    setSaving(true);
    setError(null);

    registerPayment(
      token,
      {
        player_id: playerId,
        fee_ids: [feeId],
        paid_at: today(),
        payment_method: METHOD_VALUE[method] ?? 'cash',
      },
      doc
    )
      .then(() => router.back())
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
          return;
        }
        setSaving(false);
        if (err instanceof ApiError && err.status === 0) {
          setError('Nuk mund të lidhemi me serverin. Kontrollo lidhjen.');
        } else if (err instanceof ApiError && err.status === 422) {
          setError('Të dhënat nuk janë të vlefshme. Kontrollo fushat.');
        } else {
          setError('Nuk mund të regjistrohet pagesa.');
        }
      });
  };

  /* Labels down the left, this quota's own values opposite them. */
  const DETAILS: [string, string][] = [
    ['Lojtari', name],
    ['Ekipi', team],
    ['Periudha', period],
    ['Shuma', amount],
    ['Afati', due],
    ['Statusi', status],
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>

      <View style={styles.canvas}>
        {/* Pinned header */}
        <View style={styles.header}>
          <View style={styles.colPad}>
            <View style={styles.headerRow}>
              <Pressable
                onPress={() => router.back()}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={tr('Kthehu prapa')}
                style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
              >
                <MaterialCommunityIcons name="chevron-left" size={I(24)} color={C.textText} />
              </Pressable>
              <View style={styles.headerText}>
                <Text
                  style={styles.title}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {`Kuota - ${name}`}
                </Text>
                <Text style={styles.subtitle} numberOfLines={1}>
                  Regjistrimi i pagesës
                </Text>
              </View>
            </View>
          </View>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          bounces={false}
          contentContainerStyle={styles.scroll}
        >
          <View style={styles.colPad}>
            {/* ── Detajet ───────────────────────────────────────── */}
            <View style={styles.card}>
              <View style={styles.head}>
                <Text
                  style={styles.headText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  Detajet
                </Text>
              </View>
              <View style={styles.headLine} />

              <View style={styles.body}>
                {DETAILS.map(([label, value]) => {
                  const isStatus = label === 'Statusi';

                  return (
                    <View key={label} style={styles.dRow}>
                      <Text
                        style={styles.dLabel}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.7}
                      >
                        {label}
                      </Text>
                      <Text
                        style={[
                          styles.dValue,
                          isStatus && { color: STATUS_TONE(C)[status] ?? C.hint },
                        ]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.6}
                      >
                        {value}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>

            {/* ── Regjistro pagesën ─────────────────────────────── */}
            <View style={styles.card}>
              <View style={styles.head}>
                <Text
                  style={styles.headText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  Regjistro pagesën
                </Text>
              </View>
              <View style={styles.headLine} />

              <View style={styles.form}>
                <Text style={styles.formLabel}>Metoda e pagesës</Text>
                <Select value={method} options={PAY_METHODS} onChange={setMethod} />

                <Text style={[styles.formLabel, styles.formGap]}>Dëshmi pagese (opsionale)</Text>

                <View style={styles.fileRow}>
                  <Pressable
                    onPress={pickDoc}
                    accessibilityRole="button"
                    accessibilityLabel={tr('Ngarko dëshminë e pagesës')}
                    style={({ pressed }) => [styles.fileCircle, pressed && styles.pressed]}
                  >
                    <MaterialCommunityIcons
                      name="cloud-upload-outline"
                      size={I(24)}
                      color="#FFFFFF"
                    />
                  </Pressable>

                  <Text style={styles.fileHint} numberOfLines={1}>
                    {doc?.name ?? 'Zgjidh dokumentin'}
                  </Text>
                </View>

                {error ? (
                  <Text style={styles.errorText} numberOfLines={2}>
                    {error}
                  </Text>
                ) : null}

                <Pressable
                  onPress={save}
                  disabled={saving}
                  accessibilityRole="button"
                  accessibilityLabel={tr('Regjistro pagesën')}
                  style={({ pressed }) => [
                    styles.saveBtn,
                    saving && styles.saveBtnOff,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.saveBtnText}>Regjistro pagesën</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

/* ------------------------------------------------------------------ */
/* In-flow dropdown                                                    */
/* ------------------------------------------------------------------ */

/** The options open directly under the field. */
function Select({
  value,
  options,
  onChange,
}: {
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const [open, setOpen] = useState(false);

  return (
    <View>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={tr('Metoda e pagesës')}
        style={({ pressed }) => [styles.sel, pressed && styles.pressed]}
      >
        <Text style={styles.selText} numberOfLines={1}>
          {value}
        </Text>
        <MaterialCommunityIcons name="chevron-down" size={I(13)} color={C.hintText} />
      </Pressable>
      {open ? (
        <View style={styles.opts}>
          {options.map((o) => {
            const active = o === value;
            return (
              <Pressable
                key={o}
                onPress={() => {
                  onChange(o);
                  setOpen(false);
                }}
                accessibilityRole="button"
                accessibilityLabel={tr(o)}
                style={[styles.opt, active && styles.optActive]}
              >
                <Text style={[styles.optText, active && styles.optTextActive]} numberOfLines={1}>
                  {o}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */

const createStyles = (C: AppColorsOf<typeof C_LIGHT>) => StyleSheet.create(
  scaled({
    safe: {
      flex: 1,
    },

    canvas: {
      flex: 1,
    },

    colPad: {
      alignSelf: 'center',
      width: '100%',
      paddingHorizontal: 27,
    },

    /* Pinned header */
    header: {
      backgroundColor: 'transparent',
      paddingTop: 2,
      paddingBottom: 12,
    },

    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },

    backBtn: {
      height: 34,
      justifyContent: 'center',
      marginLeft: -8,
      paddingRight: 10,
    },

    headerText: {
      flex: 1,
      justifyContent: 'center',
    },

    title: {
      fontFamily: Fonts.bodyBold,
      fontSize: 20,
      lineHeight: 24,
      letterSpacing: -0.3,
      color: C.textText,
    },

    subtitle: {
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 16,
      color: C.grayText,
      marginTop: 1,
    },

    scroll: {
      paddingBottom: 24,
    },

    /* ── Card shell ──────────────────────────────────────────── */
    card: {
      marginTop: 14,
      backgroundColor: C.cardBgFill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 7,
      overflow: 'hidden',
    },

    /* Lighter than the card body, so the title reads as its own strip. */
    head: {
      backgroundColor: C.headBgFill,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
      paddingVertical: 9,
    },

    headText: {
      textAlign: 'center',
      fontFamily: Fonts.bodyBold,
      fontSize: 14,
      lineHeight: 18,
      color: C.textText,
    },

    headLine: {
      height: 1,
      backgroundColor: C.headLineFill,
    },

    /* ── Detail rows ─────────────────────────────────────────── */
    body: {
      paddingHorizontal: 11,
      paddingVertical: 8,
    },

    dRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: 26,
    },

    /* The values run longer than the labels, so they take the bigger share. */
    dLabel: {
      flex: 1,
      fontFamily: Fonts.body,
      fontSize: 11,
      lineHeight: 14,
      color: C.hintText,
    },

    dValue: {
      flex: 1.25,
      textAlign: 'right',
      fontFamily: Fonts.bodyBold,
      fontSize: 11,
      lineHeight: 14,
      color: C.textText,
    },

    /* ── Register form ───────────────────────────────────────── */
    form: {
      paddingHorizontal: 11,
      paddingTop: 11,
      paddingBottom: 14,
    },

    formLabel: {
      fontFamily: Fonts.body,
      fontSize: 11,
      lineHeight: 14,
      color: C.hintText,
      marginBottom: 5,
    },

    formGap: {
      marginTop: 16,
    },

    sel: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      height: 44,
      gap: 6,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: C.inputBorderBorder,
      borderRadius: 10,
    },

    selText: {
      flex: 1,
      fontFamily: Fonts.body,
      fontSize: 13.5,
      color: C.textText,
    },

    opts: {
      marginTop: 4,
      backgroundColor: C.whiteFill,
      borderWidth: 1,
      borderColor: C.inputBorderBorder,
      borderRadius: 8,
      overflow: 'hidden',
    },

    opt: {
      minHeight: 40,
      justifyContent: 'center',
      paddingHorizontal: 12,
    },

    optActive: {
      backgroundColor: 'rgba(22,165,29,0.10)',
    },

    optText: {
      fontFamily: Fonts.body,
      fontSize: 12.5,
      color: C.textText,
    },

    optTextActive: {
      fontFamily: Fonts.bodySemiBold,
    },

    /* Circle on the left, the file name reading beside it. */
    fileRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginTop: 4,
    },

    fileCircle: {
      width: 54,
      height: 54,
      borderRadius: 27,
      backgroundColor: C.greenFill,
      alignItems: 'center',
      justifyContent: 'center',
    },

    fileHint: {
      flex: 1,
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 15,
      color: C.textText,
    },

    /* Runs the full width of the card. */
    saveBtn: {
      height: 44,
      marginTop: 18,
      borderRadius: 10,
      backgroundColor: C.greenBtnFill,
      alignItems: 'center',
      justifyContent: 'center',
    },

    saveBtnOff: {
      opacity: 0.5,
    },

    errorText: {
      marginTop: 12,
      fontFamily: Fonts.body,
      fontSize: 11,
      lineHeight: 15,
      color: C.redText,
    },

    saveBtnText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 13,
      lineHeight: 18,
      color: '#FFFFFF',
    },

    pressed: {
      opacity: 0.5,
    },
  }),
);
