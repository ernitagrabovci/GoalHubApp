import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/dashboard/dashboard-text';
import { Fonts } from '@/constants/theme';
import { ApiError, loadErrorMessage } from '@/lib/api/errors';
import { attendanceHistory } from '@/lib/api/trainings';
import type { ApiTraining } from '@/lib/api/types';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { durationLabel, trainingDate, trainingTime, typeName } from '@/lib/trainings';
import { useAppColors, usePaletteStyles, type AppColorsOf } from '@/lib/app-theme';
import { useLanguage } from '@/lib/i18n';

/**
 * Historiku i prezencës — the trainer's finalized sessions, newest first.
 *
 * Each row carries the turnout the history screen answers at a glance (how
 * many attended, how many were out) and opens the session's sheet so a mistake
 * can be corrected without re-finalizing.
 */

const C_LIGHT = {
  page: '#F7F9F8',

  text: '#17251E',
  gray: '#52645A',

  frame: '#DCE5DF',
  headLine: 'rgba(30,40,35,0.10)',
  rowLine: 'rgba(100,140,190,0.22)',

  card: '#FFFFFF',
  blueSoft: '#E3EEFB',
  blueBtn: '#86BCFD',

  green: '#2E7D5B',
  red: '#B91C1C',
};

type HistoryRow = {
  id: number;
  date: string;
  time: string;
  type: string;
  field: string;
  duration: string;
  present: number;
  absent: number;
};

function toHistoryRow(t: ApiTraining): HistoryRow {
  return {
    id: t.id,
    date: trainingDate(t.scheduled_at),
    time: trainingTime(t.scheduled_at),
    type: typeName(t.type),
    field: t.field ?? '—',
    duration: durationLabel(t.duration_minutes),
    present: t.present_count ?? 0,
    absent: t.absent_count ?? 0,
  };
}

/** A short run of page numbers ending at `last`, capped for width. */
function pageWindow(current: number, last: number, span = 4): number[] {
  const start = Math.max(1, Math.min(current, last - span + 1));
  const end = Math.min(last, start + span - 1);
  return Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => start + i);
}

const COLS: { key: keyof HistoryRow; label: string; width: number }[] = [
  { key: 'date', label: 'Data & Ora', width: 88 },
  { key: 'type', label: 'Lloji', width: 74 },
  { key: 'field', label: 'Fusha', width: 110 },
  { key: 'duration', label: 'Kohëzgjatja', width: 82 },
  { key: 'present', label: 'Prezent', width: 62 },
  { key: 'absent', label: 'Mungesa', width: 64 },
];

const ACTION_W = 56;

export default function TrainerAttendanceHistoryScreen() {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const router = useRouter();
  const { token, signOut } = useSession();

  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    attendanceHistory(token, { page }, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setRows(res.data.map(toHistoryRow));
        setLastPage(res.meta.last_page);
        setError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
          return;
        }
        setError(loadErrorMessage(err, 'Nuk mund të ngarkohet historiku. Kontrollo lidhjen.'));
      });

    return () => controller.abort();
  }, [token, router, signOut, page, reload]);

  /* Refetch from the error box; the effect cannot reset state synchronously. */
  const retry = () => {
    setRows(null);
    setError(null);
    setReload((value) => value + 1);
  };

  const list = rows ?? [];
  const current = Math.min(page, Math.max(1, lastPage));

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
                <Text style={styles.title} numberOfLines={1}>
                  Historiku i prezencës
                </Text>
                <Text style={styles.subtitle} numberOfLines={1}>
                  Sesionet e përfunduara të ekipit tuaj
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
            <View style={styles.scrollHint} accessibilityElementsHidden importantForAccessibility="no">
              <MaterialCommunityIcons name="gesture-swipe-horizontal" size={I(14)} color={C.grayText} />
              <Text style={styles.scrollHintText}>Rrëshqit anash për më shumë kolona</Text>
            </View>

            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  Historia e sesioneve
                </Text>
                <Text style={styles.cardCount} numberOfLines={1}>
                  {list.length} sesione
                </Text>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                bounces={false}
                contentContainerStyle={[styles.tblInner, styles.tblFill]}
              >
                <View style={styles.tblFill}>
                  <View style={[styles.tr, styles.thRow]}>
                    {COLS.map((c) => (
                      <Text key={c.key} style={[styles.th, { width: c.width }]} numberOfLines={1}>
                        {c.label}
                      </Text>
                    ))}
                    <View style={{ width: ACTION_W }} />
                  </View>

                  {list.map((r) => (
                    <View key={r.id} style={[styles.tr, styles.trBorder]}>
                      {COLS.map((c) => {
                        /* The date cell stacks the day over the kick-off time. */
                        if (c.key === 'date') {
                          return (
                            <View key={c.key} style={{ width: c.width }}>
                              <Text style={styles.td} numberOfLines={1}>
                                {r.date}
                              </Text>
                              <Text style={styles.td} numberOfLines={1}>
                                {r.time}
                              </Text>
                            </View>
                          );
                        }

                        const tone =
                          c.key === 'present'
                            ? C.green
                            : c.key === 'absent'
                              ? C.red
                              : undefined;

                        return (
                          <Text
                            key={c.key}
                            style={[
                              styles.td,
                              c.key === 'type' && styles.tdStrong,
                              tone ? [styles.tdStrong, { color: tone }] : null,
                              { width: c.width },
                            ]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.75}
                          >
                            {r[c.key]}
                          </Text>
                        );
                      })}

                      <View style={[styles.actions, { width: ACTION_W }]}>
                        <Pressable
                          onPress={() =>
                            router.push({
                              pathname: '/regjistro-prezencen',
                              params: {
                                id: String(r.id),
                                date: r.date,
                                time: r.time,
                                field: r.field,
                                type: r.type,
                                duration: r.duration,
                                finalized: '1',
                              },
                            })
                          }
                          accessibilityRole="button"
                          accessibilityLabel={tr(`Hap prezencën e ${r.date}`)}
                          hitSlop={{ top: 7, bottom: 7, left: 4, right: 4 }}
                          style={({ pressed }) => [styles.actView, pressed && styles.pressed]}
                        >
                          <Text style={styles.actViewText}>Hap</Text>
                        </Pressable>
                      </View>
                    </View>
                  ))}

                  {error ? (
                    <View style={[styles.tr, styles.stateRow]}>
                      <Text style={[styles.empty, styles.stateText]}>{error}</Text>
                      <Pressable
                        onPress={retry}
                        accessibilityRole="button"
                        accessibilityLabel={tr('Provo përsëri')}
                        style={({ pressed }) => [styles.stateRetry, pressed && styles.pressed]}
                      >
                        <Text style={styles.stateRetryText}>Provo përsëri</Text>
                      </Pressable>
                    </View>
                  ) : rows === null ? (
                    <View style={[styles.tr, styles.stateRow]}>
                      <ActivityIndicator color={C.greenText} />
                      <Text style={[styles.empty, styles.stateText]}>Duke ngarkuar historikun…</Text>
                    </View>
                  ) : list.length === 0 ? (
                    <View style={styles.tr}>
                      <Text style={styles.empty} numberOfLines={2}>
                        Nuk ka sesione të përfunduara.
                      </Text>
                    </View>
                  ) : null}
                </View>
              </ScrollView>
            </View>

            {/* ── Pager ─────────────────────────────────────────── */}
            {lastPage > 1 ? (
              <View style={styles.pager}>
                <Pressable
                  onPress={() => setPage(current - 1)}
                  disabled={current <= 1}
                  accessibilityRole="button"
                  accessibilityLabel={tr('Faqja e mëparshme')}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.pagerArrow,
                    current <= 1 && styles.pagerDisabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <MaterialCommunityIcons name="chevron-left" size={I(22)} color={C.textText} />
                </Pressable>

                {pageWindow(current, lastPage).map((p) => (
                  <Pressable
                    key={p}
                    onPress={() => setPage(p)}
                    accessibilityRole="button"
                    accessibilityLabel={tr(`Faqja ${p}`)}
                    style={({ pressed }) => [
                      p === current ? styles.pageSqActive : styles.pageSq,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.pageSqText}>{p}</Text>
                  </Pressable>
                ))}

                <Pressable
                  onPress={() => setPage(current + 1)}
                  disabled={current >= lastPage}
                  accessibilityRole="button"
                  accessibilityLabel={tr('Faqja tjetër')}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.pagerArrow,
                    current >= lastPage && styles.pagerDisabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <MaterialCommunityIcons name="chevron-right" size={I(22)} color={C.textText} />
                </Pressable>
              </View>
            ) : null}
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

    scrollHint: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginTop: 12,
    },

    scrollHintText: {
      fontFamily: Fonts.body,
      fontSize: 11.5,
      lineHeight: 15,
      color: C.grayText,
    },

    /* ── History table ───────────────────────────────────────── */
    card: {
      marginTop: 14,
      backgroundColor: C.cardFill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 5,
      overflow: 'hidden',
    },

    cardHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      paddingHorizontal: 10,
      paddingTop: 10,
      paddingBottom: 9,
    },

    cardTitle: {
      flexShrink: 1,
      fontFamily: Fonts.bodyBold,
      fontSize: 12.5,
      lineHeight: 16,
      color: C.textText,
    },

    cardCount: {
      fontFamily: Fonts.body,
      fontSize: 11,
      lineHeight: 15,
      color: C.grayText,
    },

    tblInner: {
      paddingHorizontal: 10,
    },

    /* Stretches the rows to the card's width, so the rules run the full width
       instead of stopping where the last column ends. */
    tblFill: {
      flexGrow: 1,
    },

    thRow: {
      paddingBottom: 8,
      borderBottomWidth: 1,
      borderBottomColor: C.headLineBorder,
    },

    tr: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 44,
    },

    trBorder: {
      borderTopWidth: 1,
      borderTopColor: C.rowLineBorder,
      paddingVertical: 10,
    },

    th: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 10.5,
      lineHeight: 13,
      color: C.grayText,
    },

    td: {
      fontFamily: Fonts.body,
      fontSize: 11,
      lineHeight: 14,
      color: C.textText,
    },

    tdStrong: {
      fontFamily: Fonts.bodySemiBold,
    },

    empty: {
      flex: 1,
      fontFamily: Fonts.body,
      fontSize: 11,
      lineHeight: 15,
      color: C.grayText,
    },

    stateText: {
      flex: 0,
      textAlign: 'center',
    },

    stateRow: {
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      minHeight: 120,
      paddingVertical: 22,
    },

    stateRetry: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: 18,
      borderWidth: 1,
      borderColor: C.greenBorder,
      borderRadius: 10,
    },

    stateRetryText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 13,
      color: C.greenText,
    },

    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 6,
    },

    actView: {
      height: 30,
      paddingHorizontal: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: C.blueSoftFill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 6,
    },

    actViewText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 11.5,
      lineHeight: 15,
      color: C.textText,
    },

    /* ── Pager ───────────────────────────────────────────────── */
    pager: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 6,
      marginTop: 12,
    },

    pagerArrow: {
      alignItems: 'center',
      justifyContent: 'center',
    },

    pagerDisabled: {
      opacity: 0.3,
    },

    pageSq: {
      width: 44,
      height: 44,
      borderRadius: 10,
      backgroundColor: C.blueBtnFill,
      alignItems: 'center',
      justifyContent: 'center',
    },

    pageSqActive: {
      width: 44,
      height: 44,
      borderRadius: 10,
      backgroundColor: '#4E90D8',
      alignItems: 'center',
      justifyContent: 'center',
    },

    pageSqText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 14,
      color: '#FFFFFF',
    },

    pressed: {
      opacity: 0.5,
    },
  }),
);
