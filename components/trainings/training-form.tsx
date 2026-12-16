import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { BlurView } from 'expo-blur';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';

import { Text } from '@/components/dashboard/dashboard-text';
import { Fonts } from '@/constants/theme';
import { I, scaled } from '@/lib/responsive';
import { useAppColors, usePaletteStyles, type AppColorsOf } from '@/lib/app-theme';
import { TextInput } from '@/components/ui/translated-text-input';
import { useLanguage } from '@/lib/i18n';

/**
 * Training form popup — the one sheet behind "Shto stërvitje" on the trainings
 * list and "Edito stërvitjen" on a session's own page.
 *
 * Lloji and Kohëzgjatja sit on one row, Data and Ora on the next. Under Fusha
 * the sheet only promises a picker once the date, the time and the duration are
 * all filled in — before that it asks for them, and after that it names each
 * pitch as free or taken for that slot.
 */

/* Popup palette — same shell as the modals on the other pages. */
const MO_LIGHT = {
  border: '#159B63',
  divider: '#55B88B',
  title: '#080808',
  text: '#111111',
  sub: '#666666',
  inputBorder: '#777777',
  chevron: '#777777',
  inputBg: '#FAFCFC',
  ph: '#A8A8A8',
  cancel: '#ED5050',
  create: '#16A51D',
  white: '#F5F5F5',
  err: '#C90000',
};

const TYPES = ['Taktike', 'Rregullt', 'Fizike', 'Rikuperim'];
const DURATIONS = ['45', '60', '75', '90', '105', '120'];

/** One scheduled slot on a pitch, derived from the trainings on screen. */
export type Booking = {
  field: string;
  year: string;
  day: string;
  mon: string;
  start: string;
  minutes: number;
};

const toMinutes = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** True when the pitch already holds something that overlaps this slot. */
function isBusy(
  bookings: Booking[],
  field: string,
  year: string,
  day: string,
  mon: string,
  start: string,
  minutes: number,
) {
  const from = toMinutes(start);
  return bookings.some((b) => {
    if (b.field !== field || b.year !== year || b.day !== day || b.mon !== mon) return false;
    const bookedFrom = toMinutes(b.start);
    return bookedFrom < from + minutes && from < bookedFrom + b.minutes;
  });
}

/** The month names the app writes into a session's date, in order. */
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The list's own date, e.g. "18 Aug 2026". */
export function formatDate({ day, month, year }: { day: string; month: string; year: string }) {
  return `${day} ${MONTHS[Number(month) - 1] ?? month} ${year}`;
}

/** Reads "18 Aug 2026" and "17:00" back into the form's own parts. */
export function parseWhen(date: string, time: string) {
  const [day, mon, year] = date.split(' ');
  const [hour, minute] = time.split(':');
  const month = MONTHS.indexOf(mon) + 1;

  return {
    day: day ?? '',
    month: month > 0 ? String(month).padStart(2, '0') : '',
    year: year ?? '',
    hour: hour ?? '',
    minute: minute ?? '',
  };
}

export type TrainingDraft = {
  type: string;
  duration: string;
  day: string;
  month: string;
  year: string;
  hour: string;
  minute: string;
  field: string;
  note: string;
};

export function TrainingFormModal({
  title,
  confirmLabel,
  initial,
  fields = [],
  bookings = [],
  onClose,
  onConfirm,
}: {
  title: string;
  confirmLabel: string;
  initial?: Partial<TrainingDraft>;
  /** Known pitch names — empty falls back to a free-text entry. */
  fields?: string[];
  /** Slots already taken, normally the sessions in the caller's list. */
  bookings?: Booking[];
  onClose: () => void;
  onConfirm: (draft: TrainingDraft) => void;
}) {
  const { tr } = useLanguage();
  const MO = useAppColors(MO_LIGHT);
  const styles = usePaletteStyles(createStyles, MO);
  const { width, height } = useWindowDimensions();
  const cardW = Math.min(width - 24, 360);
  const maxBody = Math.max(280, height - 187);

  const [type, setType] = useState(initial?.type ?? TYPES[0]);
  const [duration, setDuration] = useState(initial?.duration ?? '90');
  const [day, setDay] = useState(initial?.day ?? '');
  const [month, setMonth] = useState(initial?.month ?? '');
  const [year, setYear] = useState(initial?.year ?? '');
  const [hour, setHour] = useState(initial?.hour ?? '');
  const [minute, setMinute] = useState(initial?.minute ?? '');
  const [field, setField] = useState(initial?.field ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [err, setErr] = useState(false);

  const minutes = Number(duration);

  /* The pitches can only be judged once the slot itself is known. */
  const hasSlot =
    year.length === 4 &&
    day.length === 2 &&
    month.length === 2 &&
    hour.length === 2 &&
    minute.length === 2;

  const slot = `${hour}:${minute}`;
  const freeAt = (name: string) =>
    !isBusy(bookings, name, year, day, month, slot, minutes);

  /* A pitch picked earlier can be taken by a later change to the slot, so the
     choice only counts while it still reads as free. */
  const chosen = !hasSlot
    ? ''
    : fields.length > 0
      ? fields.some((f) => f === field) && freeAt(field)
        ? field
        : ''
      : field.trim() && freeAt(field.trim())
        ? field.trim()
        : '';

  const submit = () => {
    if (!chosen || !day || !month || !year || !hour || !minute) {
      setErr(true);
      return;
    }
    onConfirm({ type, duration, day, month, year, hour, minute, field: chosen, note });
  };

  return (
    <View style={styles.ovWrap}>
      <BlurView style={styles.ovFill} intensity={45} tint="dark" />
      <Pressable
        style={[styles.ovFill, styles.ovDim]}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={tr('Mbylle dritaren')}
      />

      <View style={[styles.card, { width: cardW }]}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
            {title}
          </Text>
        </View>
        <View style={styles.divider} />

        <ScrollView
          style={{ maxHeight: maxBody }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          {err ? <Text style={styles.err}>Plotëso të gjitha fushat e kërkuara.</Text> : null}

          {/* ── Lloji / Kohëzgjatja ─────────────────────────────── */}
          <View style={styles.row}>
            <View style={styles.col}>
              <Text style={styles.label}>Lloji:</Text>
              <Select value={type} options={TYPES} onChange={setType} />
            </View>
            <View style={styles.col}>
              <Text style={styles.label}>Kohëzgjatja (min):</Text>
              <Select value={duration} options={DURATIONS} onChange={setDuration} />
            </View>
          </View>

          {/* ── Data / Ora ──────────────────────────────────────── */}
          <View style={styles.row}>
            <View style={styles.col}>
              <Text style={styles.label}>Data:</Text>
              <View style={styles.boxRow}>
                <TextInput
                  value={day}
                  onChangeText={setDay}
                  placeholder="DD"
                  placeholderTextColor={MO.phText}
                  maxLength={2}
                  keyboardType="number-pad"
                  allowFontScaling={false}
                  style={styles.box}
                />
                <Text style={styles.sep}>/</Text>
                <TextInput
                  value={month}
                  onChangeText={setMonth}
                  placeholder="MM"
                  placeholderTextColor={MO.phText}
                  maxLength={2}
                  keyboardType="number-pad"
                  allowFontScaling={false}
                  style={styles.box}
                />
                <Text style={styles.sep}>/</Text>
                <TextInput
                  value={year}
                  onChangeText={setYear}
                  placeholder="YYYY"
                  placeholderTextColor={MO.phText}
                  maxLength={4}
                  keyboardType="number-pad"
                  allowFontScaling={false}
                  style={styles.boxYear}
                />
              </View>
            </View>

            <View style={styles.col}>
              <Text style={styles.label}>Ora:</Text>
              <View style={styles.boxRow}>
                <TextInput
                  value={hour}
                  onChangeText={setHour}
                  placeholder="HH"
                  placeholderTextColor={MO.phText}
                  maxLength={2}
                  keyboardType="number-pad"
                  allowFontScaling={false}
                  style={styles.box}
                />
                <Text style={styles.sep}>:</Text>
                <TextInput
                  value={minute}
                  onChangeText={setMinute}
                  placeholder="MM"
                  placeholderTextColor={MO.phText}
                  maxLength={2}
                  keyboardType="number-pad"
                  allowFontScaling={false}
                  style={styles.box}
                />
              </View>
            </View>
          </View>

          {/* ── Fusha ───────────────────────────────────────────── */}
          <Text style={[styles.label, styles.gap]}>Fusha:</Text>
          {hasSlot ? (
            fields.length > 0 ? (
              <View>
                {fields.map((f) => {
                  const busy = !freeAt(f);
                  const active = f === chosen;

                  return (
                    <Pressable
                      key={f}
                      disabled={busy}
                      onPress={() => setField(f)}
                      accessibilityRole="button"
                      accessibilityLabel={tr(`${f} — ${busy ? 'e zënë' : 'e lirë'}`)}
                      style={({ pressed }) => [
                        styles.fieldRow,
                        active && styles.fieldRowActive,
                        busy && styles.fieldRowBusy,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={styles.fieldName} numberOfLines={1}>
                        {f}
                      </Text>
                      <Text
                        style={[styles.fieldState, { color: busy ? MO.errText : MO.createText }]}
                        numberOfLines={1}
                      >
                        {busy ? 'E zënë' : 'E lirë'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <View>
                <TextInput
                  value={field}
                  onChangeText={setField}
                  placeholder="Emri i fushës"
                  placeholderTextColor={MO.phText}
                  maxLength={100}
                  allowFontScaling={false}
                  style={styles.fieldInput}
                />
                {field.trim() && !freeAt(field.trim()) ? (
                  <Text style={styles.fieldHint}>
                    Kjo fushë është e zënë në këtë orar.
                  </Text>
                ) : null}
              </View>
            )
          ) : (
            <Text style={styles.fieldHint}>
              Zgjedh datën, orën dhe kohëzgjatjen për të parë disponibilitetin.
            </Text>
          )}

          {/* ── Shënime ─────────────────────────────────────────── */}
          <Text style={[styles.label, styles.gap]}>Shënime:</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            multiline
            allowFontScaling={false}
            style={styles.textarea}
            textAlignVertical="top"
          />

          {/* ── Actions ─────────────────────────────────────────── */}
          <View style={styles.actions}>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={tr('Anulo')}
              style={({ pressed }) => [styles.btn, styles.btnCancel, pressed && styles.pressed]}
            >
              <Text style={styles.btnText}>Anulo</Text>
            </Pressable>
            <Pressable
              onPress={submit}
              accessibilityRole="button"
              accessibilityLabel={tr(confirmLabel)}
              style={({ pressed }) => [styles.btn, styles.btnConfirm, pressed && styles.pressed]}
            >
              <Text style={styles.btnText}>{confirmLabel}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

/* Compact select with an in-flow options list */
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
  const MO = useAppColors(MO_LIGHT);
  const styles = usePaletteStyles(createStyles, MO);
  const [open, setOpen] = useState(false);

  return (
    <View>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={tr(`Zgjedh ${value}`)}
        style={({ pressed }) => [styles.sel, pressed && styles.pressed]}
      >
        <Text style={styles.selText} numberOfLines={1}>
          {value}
        </Text>
        <MaterialCommunityIcons name="chevron-down" size={I(11)} color={MO.chevronText} />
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

const createStyles = (MO: AppColorsOf<typeof MO_LIGHT>) => StyleSheet.create(
  scaled({
    ovWrap: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 20,
    },

    ovFill: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
    },

    ovDim: {
      backgroundColor: 'rgba(0,0,0,0.42)',
    },

    card: {
      marginTop: 100,
      alignSelf: 'center',
      backgroundColor: MO.whiteFill,
      borderWidth: 1,
      borderColor: MO.borderBorder,
      borderRadius: 5,
      overflow: 'hidden',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 5 },
      shadowOpacity: 0.15,
      shadowRadius: 20,
      elevation: 8,
    },

    cardHeader: {
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 12,
    },

    cardTitle: {
      fontFamily: Fonts.bodyBold,
      fontSize: 20,
      lineHeight: 24,
      color: MO.titleText,
    },

    /* The title is ruled off from the fields below it. */
    divider: {
      height: 1,
      backgroundColor: MO.dividerFill,
    },

    content: {
      paddingHorizontal: 15,
      paddingTop: 9,
      paddingBottom: 15,
    },

    err: {
      fontFamily: Fonts.body,
      fontSize: 9,
      color: MO.errText,
      marginBottom: 8,
    },

    label: {
      fontFamily: Fonts.body,
      fontSize: 9.5,
      lineHeight: 12,
      color: MO.subText,
      marginBottom: 4,
    },

    gap: {
      marginTop: 16,
    },

    row: {
      marginTop: 15,
      flexDirection: 'row',
      gap: 8,
    },

    col: {
      flex: 1,
    },

    /* ── Selects ─────────────────────────────────────────────── */
    sel: {
      height: 31,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: MO.inputBgFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 1,
      paddingHorizontal: 8,
    },

    selText: {
      flex: 1,
      fontFamily: Fonts.body,
      fontSize: 11.5,
      color: MO.textText,
      marginRight: 3,
    },

    opts: {
      marginTop: 2,
      backgroundColor: MO.whiteFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 1,
      overflow: 'hidden',
    },

    opt: {
      height: 25,
      justifyContent: 'center',
      paddingHorizontal: 8,
    },

    optActive: {
      backgroundColor: 'rgba(22,165,29,0.10)',
    },

    optText: {
      fontFamily: Fonts.body,
      fontSize: 10,
      color: MO.textText,
    },

    optTextActive: {
      fontFamily: Fonts.bodyBold,
      color: MO.createText,
    },

    /* ── Date and time boxes ─────────────────────────────────── */
    boxRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },

    box: {
      width: 30,
      height: 30,
      backgroundColor: MO.inputBgFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 4,
      paddingHorizontal: 0,
      paddingVertical: 0,
      textAlign: 'center',
      fontSize: 11,
      fontFamily: Fonts.body,
      color: MO.textText,
    },

    boxYear: {
      width: 50,
      height: 30,
      backgroundColor: MO.inputBgFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 4,
      paddingHorizontal: 0,
      paddingVertical: 0,
      textAlign: 'center',
      fontSize: 11,
      fontFamily: Fonts.body,
      color: MO.textText,
    },

    sep: {
      fontFamily: Fonts.body,
      fontSize: 11,
      color: MO.subText,
    },

    /* ── Fusha ───────────────────────────────────────────────── */
    fieldInput: {
      height: 31,
      backgroundColor: MO.inputBgFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 1,
      paddingHorizontal: 8,
      paddingVertical: 0,
      fontSize: 11.5,
      fontFamily: Fonts.body,
      color: MO.textText,
    },

    fieldHint: {
      fontFamily: Fonts.body,
      fontSize: 9.5,
      lineHeight: 13,
      color: MO.subText,
      paddingVertical: 2,
    },

    fieldRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      height: 30,
      paddingHorizontal: 8,
      marginBottom: 4,
      backgroundColor: MO.inputBgFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 1,
    },

    fieldRowActive: {
      borderColor: MO.createBorder,
      backgroundColor: 'rgba(22,165,29,0.10)',
    },

    fieldRowBusy: {
      opacity: 0.55,
    },

    fieldName: {
      flex: 1,
      fontFamily: Fonts.body,
      fontSize: 11,
      color: MO.textText,
      marginRight: 6,
    },

    fieldState: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 9.5,
    },

    /* ── Note ────────────────────────────────────────────────── */
    textarea: {
      height: 76,
      backgroundColor: MO.inputBgFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 1,
      paddingHorizontal: 8,
      paddingVertical: 7,
      fontSize: 11.5,
      fontFamily: Fonts.body,
      color: MO.textText,
    },

    /* ── Actions ─────────────────────────────────────────────── */
    actions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 9,
      marginTop: 12,
    },

    btn: {
      height: 28,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 2,
    },

    btnCancel: {
      width: 74,
      backgroundColor: MO.cancelFill,
    },

    btnConfirm: {
      width: 74,
      backgroundColor: MO.createFill,
    },

    btnText: {
      fontFamily: Fonts.bodyMedium,
      fontSize: 10.5,
      color: MO.whiteText,
    },

    pressed: {
      opacity: 0.5,
    },
  }),
);
