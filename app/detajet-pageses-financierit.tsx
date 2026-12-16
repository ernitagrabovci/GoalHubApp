import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/dashboard/dashboard-text';
import { Fonts } from '@/constants/theme';
import { ApiError } from '@/lib/api/errors';
import { getFee } from '@/lib/api/finance';
import type { ApiFee } from '@/lib/api/types';
import { dmy, monthLabel, payMethod, STATUS_TONE, statusLabel, usd } from '@/lib/finance';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { useAppColors, usePaletteStyles, type AppColorsOf } from '@/lib/app-theme';
import { useLanguage } from '@/lib/i18n';

/**
 * One membership quota — opened from "Shiko" on the financier's Kuotat e
 * anëtarësisë list. The row's own values come in as route params, so the page
 * always mirrors the entry it was opened from.
 *
 * Only settled rows offer "Shiko", so the foot of the page always reads as a
 * completed payment.
 */

const C_LIGHT = {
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
  red: '#B91C1C',
  orange: '#B45309',
};

export default function FinancierPaymentDetailScreen() {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const router = useRouter();
  const { token, signOut } = useSession();

  const params = useLocalSearchParams<{
    id?: string;
    name?: string;
    team?: string;
    period?: string;
    amount?: string;
    due?: string;
    status?: string;
  }>();

  const feeId = params.id ? Number(params.id) : null;

  const [fee, setFee] = useState<ApiFee | null>(null);

  useEffect(() => {
    if (!token || !feeId || Number.isNaN(feeId)) return;
    const controller = new AbortController();

    getFee(token, feeId, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setFee(res.data);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
        }
      });

    return () => controller.abort();
  }, [token, feeId, router, signOut]);

  /* Prefer the fetched row; fall back to what the list handed over. */
  const name = fee?.player?.name ?? params.name ?? '—';
  const team = fee?.team?.name ?? params.team ?? '—';
  const period = fee ? monthLabel(fee.month) : (params.period ?? '—');
  const amount = fee ? usd(Number(fee.final_amount) || 0) : (params.amount ?? '—');
  const due = fee ? dmy(fee.due_date) : (params.due ?? '—');
  const status = fee ? statusLabel(fee.status) : (params.status ?? '—');
  const paidAt = fee ? dmy(fee.paid_at) : '—';
  const method = fee ? payMethod(fee.payment_method) : '—';
  const invoice = fee?.invoice_number ?? '—';

  const tone = STATUS_TONE[status] ?? C.green;

  /* Labels down the left, this quota's own values opposite them. */
  const DETAILS: [string, string][] = [
    ['Lojtari', name],
    ['Ekipi', team],
    ['Periudha', period],
    ['Shuma', amount],
    ['Afati', due],
    ['Statusi', status],
    ['Data e pagesës', paidAt],
    ['Metoda', method],
    ['Nr. faturës', invoice],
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
                  Detajet e pagesës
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
                        style={[styles.dValue, isStatus && { color: tone }]}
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

            {/* ── Payment settled ───────────────────────────────── */}
            <View style={styles.doneCard}>
              <View style={styles.doneCircle}>
                <MaterialCommunityIcons name="check-bold" size={I(30)} color="#FFFFFF" />
              </View>

              <Text style={[styles.doneStatus, { color: tone }]} numberOfLines={1}>
                {status}
              </Text>

              <Text style={styles.doneStamp} numberOfLines={1}>
                {paidAt}
              </Text>
            </View>
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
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

    /* ── Settled ─────────────────────────────────────────────── */
    /* Badge, verdict and stamp all sit inside the one blue plate. */
    doneCard: {
      marginTop: 14,
      paddingVertical: 18,
      backgroundColor: C.cardBgFill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 7,
      alignItems: 'center',
      justifyContent: 'center',
    },

    doneCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: C.greenFill,
      alignItems: 'center',
      justifyContent: 'center',
    },

    doneStatus: {
      marginTop: 12,
      textAlign: 'center',
      fontFamily: Fonts.bodyBold,
      fontSize: 18,
      lineHeight: 22,
    },

    doneStamp: {
      marginTop: 3,
      textAlign: 'center',
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 16,
      color: C.textText,
    },

    pressed: {
      opacity: 0.5,
    },
  }),
);
