import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/dashboard/dashboard-text';
import {
  TrainingDraft,
  TrainingFormModal,
  parseWhen,
} from '@/components/trainings/training-form';
import { Fonts } from '@/constants/theme';
import { ApiError } from '@/lib/api/errors';
import { getTraining, updateTraining } from '@/lib/api/trainings';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import {
  draftToInput,
  durationLabel,
  toAttendanceRows,
  trainingDate,
  trainingTime,
  typeName,
  type AttendanceRow,
  type AttendanceStatus,
} from '@/lib/trainings';
import { useAppColors, usePaletteStyles, type AppColorsOf } from '@/lib/app-theme';
import { appAlert } from '@/lib/app-alert';
import { useLanguage } from '@/lib/i18n';

/**
 * Stërvitja — one session in full, opened from the "Shiko" button on a row of
 * the training list.
 *
 * The edit button sits under the header, then the session's own facts as a
 * two-by-two grid, then the attendance table for that session.
 */

const C_LIGHT = {
  page: '#F7F9F8',
  line: 'rgba(0,0,0,0.025)',

  text: '#17251E',
  gray: '#52645A',
  hint: '#6E6E6E',

  frame: '#DCE5DF',
  headLine: 'rgba(30,40,35,0.10)',
  rowLine: 'rgba(100,140,190,0.22)',

  /* The table ground is the palest blue; the edit button one step deeper. */
  card: '#F7F9F8',
  blueSoft: '#E3EEFB',

  green: '#2E7D5B',
  red: '#B91C1C',
};

/* ── Attendance ────────────────────────────────────────────────────── */

const ATTENDANCE_TONE = (C: AppColorsOf<typeof C_LIGHT>): Record<AttendanceStatus, string> => ({
  Prezent: C.green,
  Mungon: C.red,
  Papërcaktuar: C.hint,
});

/* The last column is sized so "Prezent" and "Mungon" set at full size. */
const COLS: { key: keyof AttendanceRow; label: string; width: number }[] = [
  { key: 'name', label: 'Lojtari', width: 108 },
  { key: 'nr', label: 'Nr.', width: 30 },
  { key: 'pos', label: 'Pozita', width: 76 },
  { key: 'status', label: 'Statusi', width: 98 },
];

export default function TrainingScreen() {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const router = useRouter();
  const { token, signOut } = useSession();

  const params = useLocalSearchParams<{
    id?: string;
    date?: string;
    time?: string;
    field?: string;
    type?: string;
    duration?: string;
  }>();

  const trainingId = params.id ? Number(params.id) : null;

  /* The session's own facts start from the list row they were opened on, and
     move with the edit popup afterwards. */
  const [date, setDate] = useState(params.date ?? '—');
  const [time, setTime] = useState(params.time ?? '—');
  const [field, setField] = useState(params.field ?? '—');
  const [type, setType] = useState(params.type ?? '—');
  const [duration, setDuration] = useState(params.duration ?? '—');
  const [players, setPlayers] = useState<AttendanceRow[]>([]);

  const [editing, setEditing] = useState(false);

  const load = useCallback(
    (signal?: AbortSignal) =>
      getTraining(token ?? '', trainingId as number, signal).then((res) => {
        if (signal?.aborted) return;
        const t = res.data;
        setDate(trainingDate(t.scheduled_at));
        setTime(trainingTime(t.scheduled_at));
        setField(t.field ?? '—');
        setType(typeName(t.type));
        setDuration(durationLabel(t.duration_minutes));
        setPlayers(toAttendanceRows(t));
      }),
    [token, trainingId],
  );

  useEffect(() => {
    if (!token || !trainingId || Number.isNaN(trainingId)) return;
    const controller = new AbortController();

    load(controller.signal).catch((e) => {
      if (controller.signal.aborted) return;
      if (e instanceof ApiError && e.status === 401) {
        signOut();
        router.replace('/login');
      }
    });

    return () => controller.abort();
  }, [token, trainingId, router, signOut, load]);

  /* The edit is saved server-side, then the session is re-read. */
  const save = (d: TrainingDraft) => {
    if (!token || !trainingId) return;
    updateTraining(token, trainingId, draftToInput(d))
      .then(() => {
        setEditing(false);
        load().catch(() => undefined);
      })
      .catch((e) => {
        setEditing(false);
        if (e instanceof ApiError && e.status === 401) {
          signOut();
          router.replace('/login');
          return;
        }
        appAlert(
          'Veprimi dështoi',
          e instanceof ApiError && e.status !== 0 && e.message
            ? e.message
            : 'Nuk mund të lidhemi me serverin. Kontrollo lidhjen.',
        );
      });
  };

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
                  {`Stërvitja - ${date}`}
                </Text>
                <Text style={styles.subtitle} numberOfLines={1}>
                  {`${time} • ${field} • ${type}`}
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
            {/* ── Edit the session ─────────────────────────────────── */}
            <Pressable
              onPress={() => setEditing(true)}
              accessibilityRole="button"
              accessibilityLabel={tr('Edito stërvitjen')}
              style={({ pressed }) => [styles.editBtn, pressed && styles.pressed]}
            >
              <MaterialCommunityIcons name="pencil" size={I(14)} color={C.textText} />
              <Text style={styles.editBtnText} numberOfLines={1}>
                Edito stërvitjen
              </Text>
            </Pressable>

            {/* ── Session details ──────────────────────────────────── */}
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  Detajet e stërvitjes
                </Text>
              </View>

              <View style={styles.tblInner}>
                <View style={[styles.tr, styles.detailRow]}>
                  <View style={styles.detailCell}>
                    <Text style={styles.detailLabel} numberOfLines={1}>
                      Lloji
                    </Text>
                    <Text style={styles.detailValue} numberOfLines={1}>
                      {type}
                    </Text>
                  </View>
                  <View style={styles.detailCell}>
                    <Text style={styles.detailLabel} numberOfLines={1}>
                      Data
                    </Text>
                    <Text style={styles.detailValue} numberOfLines={1}>
                      {`${date}, ${time}`}
                    </Text>
                  </View>
                </View>

                <View style={[styles.tr, styles.detailRow]}>
                  <View style={styles.detailCell}>
                    <Text style={styles.detailLabel} numberOfLines={1}>
                      Kohëzgjatja
                    </Text>
                    <Text style={styles.detailValue} numberOfLines={1}>
                      {duration}
                    </Text>
                  </View>
                  <View style={styles.detailCell}>
                    <Text style={styles.detailLabel} numberOfLines={1}>
                      Fusha
                    </Text>
                    <Text style={styles.detailValue} numberOfLines={1}>
                      {field}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {/* ── Attendance ───────────────────────────────────────── */}
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  Prezenca në stërvitje
                </Text>
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: '/regjistro-prezencen',
                      params: {
                        id: trainingId != null ? String(trainingId) : '',
                        date,
                        time,
                        field,
                        type,
                        duration,
                      },
                    })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={tr('Edito prezencën')}
                  hitSlop={{ top: 7, bottom: 7, left: 4, right: 4 }}
                  style={({ pressed }) => [styles.editSmall, pressed && styles.pressed]}
                >
                  <MaterialCommunityIcons name="pencil" size={I(12)} color={C.textText} />
                  <Text style={styles.editSmallText}>Edito</Text>
                </Pressable>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                bounces={false}
                contentContainerStyle={[styles.tblInner, styles.tblFill]}
              >
                {/* One wrapper that takes the card's full width, so the header
                    rule and every row rule reach the far edge. */}
                <View style={styles.tblFill}>
                  <View style={[styles.tr, styles.thRow]}>
                    {COLS.map((c) => (
                      <Text key={c.key} style={[styles.th, { width: c.width }]} numberOfLines={1}>
                        {c.label}
                      </Text>
                    ))}
                  </View>

                  {players.map((p) => (
                    <View key={p.playerId} style={[styles.tr, styles.trBorder]}>
                      {COLS.map((c) => {
                        const isStatus = c.key === 'status';

                        return (
                          <Text
                            key={c.key}
                            style={[
                              styles.td,
                              c.key === 'name' ? styles.tdName : null,
                              isStatus
                                ? [styles.tdStrong, { color: ATTENDANCE_TONE(C)[p.status] }]
                                : null,
                              { width: c.width },
                            ]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.75}
                          >
                            {p[c.key]}
                          </Text>
                        );
                      })}
                    </View>
                  ))}
                </View>
              </ScrollView>
            </View>
          </View>
        </ScrollView>
      </View>

      {/* Overlay on the SafeAreaView so the blur covers the whole screen */}
      {editing ? (
        <TrainingFormModal
          title="Edito stërvitjen"
          confirmLabel="Ruaj"
          initial={{
            type,
            duration: duration.replace(/\D/g, ''),
            field: field === '—' ? '' : field,
            ...parseWhen(date, time),
          }}
          /* The pitch names known to this session: its own. The session itself
             is not passed as a booking, or its own slot would read as taken. */
          fields={field && field !== '—' ? [field] : []}
          onClose={() => setEditing(false)}
          onConfirm={save}
        />
      ) : null}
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

    /* ── Edit the session ────────────────────────────────────── */
    editBtn: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      height: 44,
      marginTop: 8,
      paddingHorizontal: 14,
      backgroundColor: C.blueSoftFill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 10,
    },

    /* The whole phrase reads as a link, icon included. */
    editBtnText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 11.5,
      lineHeight: 15,
      color: C.textText,
      textDecorationLine: 'underline',
    },

    /* ── Cards ───────────────────────────────────────────────── */
    card: {
      marginTop: 14,
      backgroundColor: C.cardFill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 5,
      overflow: 'hidden',
    },

    /* The title is ruled off from the rows below it, like the other tables. */
    cardHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      paddingHorizontal: 10,
      paddingTop: 10,
      paddingBottom: 9,
      borderBottomWidth: 1,
      borderBottomColor: C.headLineBorder,
    },

    cardTitle: {
      flexShrink: 1,
      fontFamily: Fonts.bodyBold,
      fontSize: 12.5,
      lineHeight: 16,
      color: C.textText,
    },

    /* ── Session details ─────────────────────────────────────── */
    /* Two label/value cells on a row, on the same rules as the tables. */
    detailRow: {
      alignItems: 'flex-start',
      gap: 10,
      paddingVertical: 8,
    },

    detailCell: {
      flex: 1,
    },

    detailLabel: {
      fontFamily: Fonts.body,
      fontSize: 10.5,
      lineHeight: 13,
      color: C.hintText,
    },

    detailValue: {
      fontFamily: Fonts.bodyBold,
      fontSize: 11.5,
      lineHeight: 16,
      color: C.textText,
      marginTop: 2,
    },

    /* ── Attendance ──────────────────────────────────────────── */
    editSmall: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      height: 30,
      paddingHorizontal: 10,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 6,
    },

    editSmallText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 11.5,
      lineHeight: 15,
      color: C.textText,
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
      paddingTop: 10,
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

    tdName: {
      fontFamily: Fonts.bodySemiBold,
    },

    tdStrong: {
      fontFamily: Fonts.bodySemiBold,
    },

    pressed: {
      opacity: 0.5,
    },
  }),
);
