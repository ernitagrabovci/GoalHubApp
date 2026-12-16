import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/dashboard/dashboard-text';
import { Fonts } from '@/constants/theme';
import { ApiError } from '@/lib/api/errors';
import { getNotificationPreferences, updateNotificationPreferences } from '@/lib/api/notifications';
import type { ApiNotificationPreferences } from '@/lib/api/types';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { useAppColors, usePaletteStyles, type AppColorsOf } from '@/lib/app-theme';
import { useLanguage } from '@/lib/i18n';

/**
 * Cilësimet e njoftimeve — the fourth settings sub-page.
 *
 * Same light #F7F9F8 canvas. Three compact stacked cards: platform switches,
 * email statuses and the automation schedule. Dense admin sizing throughout —
 * the rows are ~37px with 8px titles, the switches are 38×17.
 */

const C_LIGHT = {
  white: '#FFFFFF',
  page: '#F7F9F8',
  line: 'rgba(0,0,0,0.025)',

  text: '#17251E',
  gray: '#52645A',

  card: '#F7F9F8',
  cardBorder: 'rgba(100,140,190,0.30)',
  rowLine: 'rgba(100,140,190,0.22)',
  headLine: 'rgba(100,140,190,0.25)',

  on: '#08A600',
  off: '#B8BEC1',

  dotGreen: '#08A600',
  dotYellow: '#E5B600',
  dotGray: '#8B8F91',
  dotBlue: '#4D8FA8',

  error: '#C0392B',
};

type Pref = { key: keyof ApiNotificationPreferences; title: string; desc: string };

const PLATFORM_PREFS: Pref[] = [
  {
    key: 'injury_registered',
    title: 'Lëndim i regjistruar',
    desc: 'Njofton administratorin kur trajneri regjistron lëndim',
  },
  {
    key: 'fee_overdue',
    title: 'Kuotë e vonuar',
    desc: 'Njofton kur kuota e anëtarësisë kalon afatin',
  },
  {
    key: 'fee_critical',
    title: 'Kuotë kritike (>30 ditë)',
    desc: 'Njofton kur kuota kalon >30 ditë pa pagesë',
  },
  {
    key: 'attendance_confirm',
    title: 'Konfirmim prezence',
    desc: 'Njofton trajnerin kur lojtarët konfirmojnë prezencën',
  },
  {
    key: 'new_message',
    title: 'Mesazh i ri',
    desc: 'Njofton kur arrin mesazh të ri',
  },
  {
    key: 'match_upcoming',
    title: 'Ndeshje e afërt (24h)',
    desc: 'Njofton klubin 24 orë para ndeshjes',
  },
];

/* Shown until the server answers, so the switches don't flash to "off". */
const DEFAULT_PREFS: ApiNotificationPreferences = {
  injury_registered: true,
  fee_overdue: true,
  fee_critical: true,
  attendance_confirm: false,
  new_message: true,
  match_upcoming: true,
};

type EmailRow = { title: string; desc: string; active: boolean };

const EMAIL_ROWS: EmailRow[] = [
  { title: 'Email mirëseardhje', desc: 'Pas regjistrimit të llogarisë', active: true },
  { title: 'Email kuotë të vonuar', desc: 'Kur kuota kalon afatin e pagesës', active: true },
  { title: 'Email faturë e krijuar', desc: 'Kur krijohet faturë e re', active: false },
  { title: 'Email rivendosje fjalëkalimi', desc: 'Automatikisht nga sistemi', active: true },
];

type Automation = { title: string; time: string; dot: string };

const AUTOMATIONS = (C: AppColorsOf<typeof C_LIGHT>): Automation[] => ([
  { title: 'Përditëso statusin e kuotave', time: 'Çdo ditë – 00:01', dot: C.dotGreen },
  { title: 'Njoftime kuota kritike', time: 'Çdo e hënë – 09:00', dot: C.dotYellow },
  { title: 'Pastro njoftimet e vjetra', time: 'Çdo e hënë – 09:00', dot: C.dotGray },
  { title: 'Backup i të dhënave', time: 'Çdo natë – 02:00', dot: C.dotBlue },
]);

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */

function Card({ title, children }: { title: string; children: ReactNode }) {
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Text style={styles.cardHeadText}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function Toggle({ on, onPress }: { on: boolean; onPress: () => void }) {
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      style={({ pressed }) => [
        styles.toggle,
        { backgroundColor: on ? C.on : C.off },
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.knob, on ? styles.knobOn : styles.knobOff]} />
    </Pressable>
  );
}

function NotificationRow({
  title,
  desc,
  on,
  onToggle,
  last,
}: {
  title: string;
  desc: string;
  on: boolean;
  onToggle: () => void;
  last: boolean;
}) {
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  return (
    <View style={[styles.row, last && styles.rowLast]}>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDesc}>{desc}</Text>
      </View>
      <Toggle on={on} onPress={onToggle} />
    </View>
  );
}

function StatusRow({
  title,
  desc,
  active,
  last,
}: {
  title: string;
  desc: string;
  active: boolean;
  last: boolean;
}) {
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  return (
    <View style={[styles.row, last && styles.rowLast]}>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDesc}>{desc}</Text>
      </View>
      <View style={[styles.pill, { backgroundColor: active ? C.on : C.off }]}>
        <Text style={styles.pillText}>{active ? 'Aktiv' : 'Joaktiv'}</Text>
      </View>
    </View>
  );
}

function AutomationRow({
  title,
  time,
  dot,
  last,
}: {
  title: string;
  time: string;
  dot: string;
  last: boolean;
}) {
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  return (
    <View style={[styles.row, styles.autoRow, last && styles.rowLast]}>
      <View style={styles.autoLeft}>
        <View style={[styles.dot, { backgroundColor: dot }]} />
        <Text style={styles.autoTitle} numberOfLines={1}>
          {title}
        </Text>
      </View>
      <Text style={styles.autoTime}>{time}</Text>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export default function NotificationSettingsScreen() {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const router = useRouter();
  const { token, signOut } = useSession();

  const [prefs, setPrefs] = useState<ApiNotificationPreferences | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    getNotificationPreferences(token, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setPrefs(res.preferences);
        setError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
          return;
        }
        setError(
          err instanceof ApiError && err.status === 0
            ? 'Nuk mund të lidhemi me serverin. Kontrollo lidhjen.'
            : 'Nuk mund të ngarkohen preferencat.',
        );
      });

    return () => controller.abort();
  }, [token, router, signOut]);

  const shown = prefs ?? DEFAULT_PREFS;

  const toggle = (key: keyof ApiNotificationPreferences) => {
    setSaved(false);
    setPrefs((p) => (p ? { ...p, [key]: !p[key] } : p));
  };

  const onSave = () => {
    if (!token || !prefs || saving) return;
    setSaving(true);
    setSaved(false);
    setError(null);

    updateNotificationPreferences(token, prefs)
      .then((res) => {
        setPrefs(res.preferences);
        setSaved(true);
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
          return;
        }
        setError(
          err instanceof ApiError && err.status === 0
            ? 'Nuk mund të lidhemi me serverin. Kontrollo lidhjen.'
            : 'Nuk mund të ruhen preferencat.',
        );
      })
      .finally(() => setSaving(false));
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
                <Text style={styles.title}>Cilësimet e njoftimeve</Text>
                <Text style={styles.subtitle}>Menaxho njoftimet dhe email-et automatike</Text>
              </View>
            </View>
          </View>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <View style={styles.colPad}>
            {/* ── Njoftimet e platformës ───────────────────────── */}
            <Card title="Njoftimet e platformës">
              <Text style={styles.cardDesc}>
                Njoftimet automatike që dërgohen brenda platformës.
              </Text>

              <View style={styles.rows}>
                {PLATFORM_PREFS.map((p, i) => (
                  <NotificationRow
                    key={p.key}
                    title={p.title}
                    desc={p.desc}
                    on={shown[p.key]}
                    onToggle={() => toggle(p.key)}
                    last={i === PLATFORM_PREFS.length - 1}
                  />
                ))}
              </View>

              <View style={styles.saveWrap}>
                <Pressable
                  onPress={onSave}
                  disabled={!prefs || saving}
                  accessibilityRole="button"
                  accessibilityLabel={tr('Ruaj preferencat')}
                  style={({ pressed }) => [
                    styles.saveBtn,
                    (!prefs || saving) && styles.saveBtnDisabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.saveBtnText}>
                    {saving ? 'Duke ruajtur…' : 'Ruaj preferencat'}
                  </Text>
                </Pressable>

                {saved ? <Text style={styles.saveNote}>Preferencat u ruajtën.</Text> : null}
                {error ? <Text style={styles.saveError}>{error}</Text> : null}
              </View>
            </Card>

            {/* ── Njoftimet me email ───────────────────────────── */}
            <Card title="Njoftimet me email">
              <Text style={styles.cardDesc}>Email-et automatike dërgohen nga sistemi.</Text>

              <View style={styles.rows}>
                {EMAIL_ROWS.map((r, i) => (
                  <StatusRow
                    key={r.title}
                    title={r.title}
                    desc={r.desc}
                    active={r.active}
                    last={i === EMAIL_ROWS.length - 1}
                  />
                ))}
              </View>
            </Card>

            {/* ── Orari i automatizimeve ───────────────────────── */}
            <Card title="Orari i automatizimeve">
              <Text style={styles.cardDesc}>Detyrat automatike që ekzekutohen nga sistemi.</Text>

              <View style={styles.rows}>
                {AUTOMATIONS(C).map((a, i) => (
                  <AutomationRow
                    key={a.title}
                    title={a.title}
                    time={a.time}
                    dot={a.dot}
                    last={i === AUTOMATIONS(C).length - 1}
                  />
                ))}
              </View>
            </Card>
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
      paddingBottom: 8,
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

    /* ── Card ────────────────────────────────────────────────── */
    card: {
      marginTop: 12,
      backgroundColor: C.cardFill,
      borderWidth: 2,
      borderColor: C.cardBorderBorder,
      borderRadius: 8,
    },

    cardHead: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 12,
      paddingVertical: 11,
      borderBottomWidth: 1,
      borderBottomColor: C.headLineBorder,
    },

    cardHeadText: {
      fontFamily: Fonts.bodyBold,
      fontSize: 16,
      lineHeight: 20,
      letterSpacing: -0.2,
      color: C.textText,
    },

    cardDesc: {
      paddingHorizontal: 16,
      paddingTop: 13,
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 16,
      color: C.grayText,
    },

    /* ── Rows ────────────────────────────────────────────────── */
    rows: {
      paddingHorizontal: 16,
    },

    row: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 58,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: C.rowLineBorder,
    },

    rowLast: {
      borderBottomWidth: 0,
    },

    rowText: {
      flex: 1,
      paddingRight: 10,
    },

    rowTitle: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 14,
      lineHeight: 18,
      letterSpacing: -0.2,
      color: C.textText,
    },

    rowDesc: {
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 16,
      color: C.grayText,
      marginTop: 1,
    },

    /* ── Switch ──────────────────────────────────────────────── */
    toggle: {
      width: 44,
      height: 24,
      borderRadius: 999,
      justifyContent: 'center',
    },

    knob: {
      position: 'absolute',
      top: 3,
      width: 18,
      height: 18,
      borderRadius: 999,
      backgroundColor: C.whiteFill,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.2,
      shadowRadius: 1,
      elevation: 2,
    },

    knobOn: {
      right: 3,
    },

    knobOff: {
      left: 3,
    },

    /* ── Email status pill ───────────────────────────────────── */
    pill: {
      width: 50,
      height: 24,
      borderRadius: 999,
      alignItems: 'center',
      justifyContent: 'center',
    },

    pillText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 11,
      lineHeight: 13,
      color: '#FFFFFF',
    },

    /* ── Automation row ──────────────────────────────────────── */
    autoRow: {
      minHeight: 52,
    },

    autoLeft: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingRight: 10,
    },

    dot: {
      width: 7,
      height: 7,
      borderRadius: 999,
    },

    autoTitle: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 14,
      lineHeight: 18,
      letterSpacing: -0.2,
      color: C.textText,
    },

    autoTime: {
      fontFamily: Fonts.body,
      fontSize: 13,
      lineHeight: 17,
      color: C.grayText,
    },

    /* ── Save button ─────────────────────────────────────────── */
    saveWrap: {
      paddingHorizontal: 16,
      paddingTop: 13,
      paddingBottom: 15,
    },

    saveBtn: {
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: C.onFill,
      borderRadius: 10,
    },

    saveBtnDisabled: {
      opacity: 0.6,
    },

    saveNote: {
      marginTop: 8,
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 16,
      color: C.onText,
    },

    saveError: {
      marginTop: 8,
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 16,
      color: C.errorText,
    },

    saveBtnText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 14,
      lineHeight: 17,
      color: '#FFFFFF',
    },

    pressed: {
      opacity: 0.5,
    },
  }),
);
