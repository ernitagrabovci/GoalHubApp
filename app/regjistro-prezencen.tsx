import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import {
  useLocalSearchParams,
  useRouter,
} from 'expo-router';
import {
  useEffect,
  useState,
} from 'react';
import { ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/dashboard/dashboard-text';
import { TrainingFormModal, parseWhen, type TrainingDraft } from '@/components/trainings/training-form';
import { Fonts } from '@/constants/theme';
import { ApiError, loadErrorMessage } from '@/lib/api/errors';
import {
  deleteTraining,
  getTraining,
  saveAttendance,
  updateTraining,
} from '@/lib/api/trainings';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import {
  draftToInput,
  durationLabel,
  trainingDate,
  trainingTime,
  typeName,
} from '@/lib/trainings';
import { useAppColors, usePaletteStyles, type AppColorsOf } from '@/lib/app-theme';
import { appAlert } from '@/lib/app-alert';
import { useLanguage } from '@/lib/i18n';

/**
 * Regjistro prezencën — the trainer marks who turned up, opened from the
 * "Regjistro" button on a row of the training list.
 *
 * The session's own facts sit above the attendance sheet. The header row
 * carries the two "everyone" shortcuts in the same columns as each player's
 * pair of marks, and the sheet ends with the running tally and the save button.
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

/* ── Attendance sheet ──────────────────────────────────────────────── */

type Mark = 'prezent' | 'mungon';

/** One row of the sheet, drawn from the training's own attendance lines. */
type Roster = {
  playerId: number;
  name: string;
  reason: string | null;
};

/** The backend's three states, as the sheet's two marks plus "unmarked". */
function statusToMark(status: string): Mark | null {
  if (status === 'present') return 'prezent';
  if (status === 'absent') return 'mungon';
  return null;
}

/* The two mark columns are as wide as the "everyone" buttons that head them,
   so a player's pair sits directly under the shortcuts. */
const W = {
  name: 100,
  nr: 28,
  pos: 68,
  prezent: 82,
  mungon: 80,
};

export default function RegisterAttendanceScreen() {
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
    /** `1` when opened from the attendance history — re-save, not finalize. */
    finalized?: string;
  }>();

  const editingHistory = params.finalized === '1';

  const trainingId = params.id != null ? Number(params.id) : NaN;
  const validId = Number.isFinite(trainingId);

  /* The session's own facts, seeded from the list row and refreshed on load. */
  const [date, setDate] = useState(params.date ?? '—');
  const [time, setTime] = useState(params.time ?? '—');
  const [field, setField] = useState(params.field ?? '—');
  const [type, setType] = useState(params.type ?? '—');
  const [duration, setDuration] = useState(params.duration ?? '—');

  const [roster, setRoster] = useState<Roster[]>([]);
  const [marks, setMarks] = useState<(Mark | null)[]>([]);
  const [loading, setLoading] = useState(validId);
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(
    params.id != null && !Number.isFinite(trainingId) ? 'Mungon stërvitja.' : null,
  );

  /* Load the training's real attendance sheet. */
  useEffect(() => {
    if (!token || !validId) return;
    const controller = new AbortController();

    getTraining(token, trainingId, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const t = res.data;

        setDate(trainingDate(t.scheduled_at));
        setTime(trainingTime(t.scheduled_at));
        setField(t.field ?? '—');
        setType(typeName(t.type));
        setDuration(durationLabel(t.duration_minutes));

        const rows = t.attendances ?? [];
        setRoster(
          rows.map((a) => ({
            playerId: a.player_id,
            name: a.player_name ?? '—',
            reason: a.reason,
          })),
        );
        setMarks(rows.map((a) => statusToMark(a.status)));
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
          return;
        }
        setError(loadErrorMessage(err, 'Nuk mund të ngarkohet lista e lojtarëve. Kontrollo lidhjen.'));
        setLoading(false);
      });

    return () => controller.abort();
  }, [token, trainingId, validId, signOut, router, reloadKey]);

  /* Refetch the roster from the error row; the resets run here, not in the
     effect, so the hook rules stay satisfied. */
  const retry = () => {
    setLoading(true);
    setError(null);
    setReloadKey((value) => value + 1);
  };

  /** Re-reads the session after a write. */
  const reload = () =>
    getTraining(token ?? '', trainingId)
      .then((res) => {
        const t = res.data;
        setDate(trainingDate(t.scheduled_at));
        setTime(trainingTime(t.scheduled_at));
        setField(t.field ?? '—');
        setType(typeName(t.type));
        setDuration(durationLabel(t.duration_minutes));
      })
      .catch(() => undefined);

  const onWriteError = (err: unknown, fallback: string) => {
    if (err instanceof ApiError && err.status === 401) {
      signOut();
      router.replace('/login');
      return;
    }
    appAlert(
      'Veprimi dështoi',
      err instanceof ApiError && err.status !== 0 && err.message
        ? err.message
        : 'Nuk mund të lidhemi me serverin. Kontrollo lidhjen.',
    );
  };

  /* Save the edited session, then re-read it so the header matches. */
  const saveEdit = (d: TrainingDraft) => {
    if (!token || !validId) return;
    updateTraining(token, trainingId, draftToInput(d))
      .then(() => {
        setEditing(false);
        reload();
      })
      .catch((err) => {
        setEditing(false);
        onWriteError(err, 'Stërvitja nuk mund të përditësohet.');
      });
  };

  /* Deleting the session takes its attendance sheet with it. */
  const confirmDelete = () => {
    if (!token || !validId) return;
    appAlert('Fshi stërvitjen', `A jeni i sigurt që dëshironi ta fshini stërvitjen e ${date}?`, [
      { text: 'Anulo', style: 'cancel' },
      {
        text: 'Fshi',
        style: 'destructive',
        onPress: () =>
          deleteTraining(token, trainingId)
            .then(() => router.back())
            .catch((err) => onWriteError(err, 'Stërvitja nuk mund të fshihet.')),
      },
    ]);
  };

  const present = marks.filter((m) => m === 'prezent').length;
  const absent = marks.filter((m) => m === 'mungon').length;

  const setAll = (mark: Mark) => setMarks(roster.map(() => mark));

  /* Tapping the mark a player already carries takes it back off. */
  const toggle = (index: number, mark: Mark) =>
    setMarks((prev) => prev.map((m, i) => (i === index ? (m === mark ? null : mark) : m)));

  const save = () => {
    if (!token || saving) return;
    if (!validId) {
      setError('Mungon stërvitja.');
      return;
    }

    setSaving(true);
    setError(null);

    const attendance: Record<
      number,
      { status: 'present' | 'absent' | 'unconfirmed'; reason?: string | null }
    > = {};
    roster.forEach((r, i) => {
      const m = marks[i];
      attendance[r.playerId] = {
        status: m === 'prezent' ? 'present' : m === 'mungon' ? 'absent' : 'unconfirmed',
        reason: r.reason,
      };
    });

    saveAttendance(token, trainingId, attendance, !editingHistory)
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
          setError('Nuk mund të regjistrohet prezenca.');
        }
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
            {/* ── Edit / delete the session ────────────────────────── */}
            <View style={styles.actionsRow}>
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

              <Pressable
                onPress={confirmDelete}
                accessibilityRole="button"
                accessibilityLabel={tr('Fshi stërvitjen')}
                style={({ pressed }) => [styles.delBtn, pressed && styles.pressed]}
              >
                <MaterialCommunityIcons name="trash-can-outline" size={I(14)} color={C.textText} />
                <Text style={styles.delBtnText} numberOfLines={1}>
                  Fshi
                </Text>
              </Pressable>
            </View>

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

            {/* ── Attendance sheet ─────────────────────────────────── */}
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  Prezenca në stërvitje
                </Text>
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
                  <View style={[styles.tr, styles.headRow]}>
                    <Text style={[styles.th, { width: W.name }]} numberOfLines={1}>
                      Lojtari
                    </Text>
                    <Text style={[styles.th, { width: W.nr }]} numberOfLines={1}>
                      Nr.
                    </Text>
                    <Text style={[styles.th, { width: W.pos }]} numberOfLines={1}>
                      Pozita
                    </Text>

                    <View style={{ width: W.prezent }}>
                      <Pressable
                        onPress={() => setAll('prezent')}
                        accessibilityRole="button"
                        accessibilityLabel={tr('Shëno të gjithë prezent')}
                        hitSlop={{ top: 6, bottom: 6 }}
                        style={({ pressed }) => [
                          styles.allBtn,
                          styles.allPresent,
                          styles.allBtnHead,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={styles.allText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                          Të gjithë prezent
                        </Text>
                      </Pressable>
                    </View>

                    <View style={{ width: W.mungon }}>
                      <Pressable
                        onPress={() => setAll('mungon')}
                        accessibilityRole="button"
                        accessibilityLabel={tr('Shëno të gjithë mungesë')}
                        hitSlop={{ top: 6, bottom: 6 }}
                        style={({ pressed }) => [
                          styles.allBtn,
                          styles.allAbsent,
                          styles.allBtnHead,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={styles.allText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                          Të gjithë mungesë
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  {loading ? (
                    <View style={[styles.tr, styles.stateRow]}>
                      <ActivityIndicator color={C.greenText} />
                      <Text style={styles.stateText}>Duke ngarkuar listën e lojtarëve…</Text>
                    </View>
                  ) : error ? (
                    <View style={[styles.tr, styles.stateRow]}>
                      <Text style={[styles.stateText, styles.stateErr]} numberOfLines={2}>
                        {error}
                      </Text>
                      {validId ? (
                        <Pressable
                          onPress={retry}
                          accessibilityRole="button"
                          accessibilityLabel={tr('Provo përsëri')}
                          style={({ pressed }) => [styles.stateRetry, pressed && styles.pressed]}
                        >
                          <Text style={styles.stateRetryText}>Provo përsëri</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : roster.length === 0 ? (
                    <View style={styles.tr}>
                      <Text style={styles.stateEmpty} numberOfLines={2}>
                        Nuk ka lojtarë për këtë stërvitje.
                      </Text>
                    </View>
                  ) : (
                    roster.map((p, i) => (
                    <View key={p.playerId} style={[styles.tr, styles.trBorder]}>
                      <Text
                        style={[styles.td, styles.tdName, { width: W.name }]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                      >
                        {p.name}
                      </Text>
                      <Text style={[styles.td, { width: W.nr }]} numberOfLines={1}>
                        —
                      </Text>
                      <Text
                        style={[styles.td, { width: W.pos }]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                      >
                        —
                      </Text>

                      <View style={{ width: W.prezent }}>
                        <Pressable
                          onPress={() => toggle(i, 'prezent')}
                          accessibilityRole="button"
                          accessibilityLabel={tr(`${p.name} prezent`)}
                          hitSlop={{ top: 6, bottom: 6 }}
                          style={({ pressed }) => [
                            styles.markBtn,
                            marks[i] === 'prezent' ? styles.markOn : styles.markOff,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Text
                            style={[
                              styles.markText,
                              marks[i] === 'prezent' && styles.markTextOn,
                            ]}
                            numberOfLines={1}
                          >
                            Prezent
                          </Text>
                        </Pressable>
                      </View>

                      <View style={{ width: W.mungon }}>
                        <Pressable
                          onPress={() => toggle(i, 'mungon')}
                          accessibilityRole="button"
                          accessibilityLabel={tr(`${p.name} mungesë`)}
                          hitSlop={{ top: 6, bottom: 6 }}
                          style={({ pressed }) => [
                            styles.markBtn,
                            marks[i] === 'mungon' ? styles.markOn : styles.markOff,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Text
                            style={[styles.markText, marks[i] === 'mungon' && styles.markTextOn]}
                            numberOfLines={1}
                          >
                            Mungon
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                    ))
                  )}
                </View>
              </ScrollView>
            </View>

            {/* ── Tally and save — under the table, on the page ────── */}
            <View style={styles.footRow}>
              <Text style={styles.footText} numberOfLines={1}>
                {`${present} prezent • ${absent} mungesë`}
              </Text>
              <Pressable
                onPress={save}
                disabled={saving || !validId}
                accessibilityRole="button"
                accessibilityLabel={tr('Ruaj prezencën')}
                style={({ pressed }) => [
                  styles.saveBtn,
                  (saving || !validId) && styles.saveBtnOff,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.saveBtnText} numberOfLines={1}>
                  {editingHistory ? 'Përditëso prezencën' : 'Ruaj prezencën'}
                </Text>
              </Pressable>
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
          onConfirm={saveEdit}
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

    /* ── Edit / delete ───────────────────────────────────────── */
    actionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 8,
    },

    editBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      height: 44,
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

    delBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      height: 44,
      paddingHorizontal: 14,
      backgroundColor: C.redFill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 10,
    },

    delBtnText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 11.5,
      lineHeight: 15,
      color: C.textText,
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

    /* ── Attendance sheet ────────────────────────────────────── */
    tblInner: {
      paddingHorizontal: 10,
    },

    /* Stretches the rows to the card's width, so the rules run the full width
       instead of stopping where the last column ends. */
    tblFill: {
      flexGrow: 1,
    },

    headRow: {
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

    /* ── Mark buttons ────────────────────────────────────────── */
    /* The header's shortcuts and every player's pair share one shape, so the
       two columns line up straight down the sheet. */
    allBtn: {
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 6,
      borderWidth: 1,
      borderRadius: 6,
    },

    allBtnHead: {
      backgroundColor: 'transparent',
    },

    allPresent: {
      borderColor: C.greenBorder,
    },

    allAbsent: {
      borderColor: C.redBorder,
    },

    /* The row of shortcuts is a heading, so its text stays quiet. */
    allText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 10.5,
      color: C.hintText,
    },

    markBtn: {
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 6,
      borderWidth: 1,
      borderRadius: 6,
    },

    /* The rows carry no colour of their own — a mark reads from its weight,
       not its hue. The coloured pair only heads the sheet. */
    markOff: {
      backgroundColor: 'transparent',
      borderColor: C.frameBorder,
    },

    markOn: {
      backgroundColor: C.frameFill,
      borderColor: C.frameBorder,
    },

    /* The row marks read as a choice, so they carry the full text colour; only
       the heading's two shortcuts stay quiet. */
    markText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 10.5,
      color: C.textText,
    },

    markTextOn: {
      fontFamily: Fonts.bodyBold,
      color: C.textText,
    },

    /* ── Load / failure rows ─────────────────────────────────── */
    stateRow: {
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      minHeight: 110,
      paddingVertical: 20,
      paddingHorizontal: 12,
    },

    stateText: {
      fontFamily: Fonts.body,
      fontSize: 12.5,
      lineHeight: 18,
      color: C.hintText,
      textAlign: 'center',
    },

    stateErr: {
      color: C.redText,
    },

    stateEmpty: {
      paddingVertical: 22,
      paddingHorizontal: 12,
      fontFamily: Fonts.body,
      fontSize: 12.5,
      lineHeight: 18,
      color: C.hintText,
      textAlign: 'center',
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

    /* ── Tally and save ──────────────────────────────────────── */

    /* Sits under the table's frame, on the page itself. */
    footRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginTop: 12,
    },

    footText: {
      fontFamily: Fonts.body,
      fontSize: 10,
      lineHeight: 13,
      color: C.hintText,
    },

    saveBtn: {
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 18,
      backgroundColor: C.greenFill,
      borderRadius: 10,
    },

    saveBtnOff: {
      opacity: 0.5,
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
