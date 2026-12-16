import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import {
  useEffect,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/dashboard/dashboard-text';
import { Fonts } from '@/constants/theme';
import { getClub, updateClub } from '@/lib/api/club';
import { ApiError } from '@/lib/api/errors';
import type { ApiClubProfile } from '@/lib/api/types';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { useAppColors, usePaletteStyles, type AppColorsOf } from '@/lib/app-theme';
import { TextInput } from '@/components/ui/translated-text-input';
import { useLanguage } from '@/lib/i18n';

/**
 * Cilësimet e klubit — the second settings sub-page.
 *
 * Same light #F7F9F8 canvas and the same cards used on "Profil i klubit"
 * (Identitet Visual, Informacioni bazë, Kontaktet zyrtare, Rrjetet sociale,
 * Historia e klubit), plus one extra card at the end: Cilësimet e pagesave
 * (payment deadline day + tolerance window) with Anulo / Ruaj ndryshimet.
 */

const C_LIGHT = {
  page: '#F7F9F8',
  line: 'rgba(0,0,0,0.025)',

  card: '#FFFFFF',
  border: 'rgba(100,140,190,0.30)',
  fill: '#F7F9F8',
  headLine: 'rgba(30,40,35,0.10)',

  input: '#F4F7F5',
  inputBorder: '#DCE5DF',
  placeholder: '#A8A8A8',

  text: '#17251E',
  gray: '#52645A',

  green: '#2E7D5B',
  greenBright: '#2E7D5B',

  q1Bg: '#F2FBF5',
  q1Line: '#69C994',
  q1Btn: '#2E7D5B',

  swatchAway: '#F2EFE9',

  red: '#B91C1C',
};

const YEARS = Array.from({ length: 47 }, (_, i) => String(2026 - i)); // 2026 → 1980

const FCP = require('@/assets/dashboard/fcp.png');

/* ------------------------------------------------------------------ */
/* Small reusable form pieces                                          */
/* ------------------------------------------------------------------ */

type FieldProps = {
  label?: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  containerStyle?: object;
  flex?: boolean;
  keyboardType?: 'default' | 'numeric' | 'email-address' | 'url' | 'phone-pad';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  multiline?: boolean;
};

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  containerStyle,
  flex,
  keyboardType = 'default',
  autoCapitalize = 'sentences',
  multiline,
}: FieldProps) {
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  return (
    <View style={[styles.fieldWrap, flex && styles.fieldFlex, containerStyle]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.placeholderText}
        style={[styles.input, multiline && styles.textarea]}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        allowFontScaling={false}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
      />
    </View>
  );
}

type SelectFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  open: boolean;
  onToggle: (id: string | null) => void;
  flex?: boolean;
};

function SelectField({ id, label, value, onChange, options, open, onToggle, flex }: SelectFieldProps) {
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  return (
    <View style={[styles.fieldWrap, flex && styles.fieldFlex]}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        onPress={() => onToggle(open ? null : id)}
        accessibilityRole="button"
        style={({ pressed }) => [styles.select, pressed && styles.pressed]}
      >
        <Text
          style={[styles.selectText, !value && styles.placeholderText]}
          numberOfLines={1}
        >
          {value || 'Zgjidh…'}
        </Text>
        <MaterialCommunityIcons name="chevron-down" size={I(16)} color={C.grayText} />
      </Pressable>
      {open ? (
        <View style={styles.optBox}>
          <ScrollView
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
            style={styles.optList}
          >
            {options.map((o) => {
              const active = o === value;
              return (
                <Pressable
                  key={o}
                  onPress={() => {
                    onChange(o);
                    onToggle(null);
                  }}
                  style={({ pressed }) => [
                    styles.opt,
                    active && styles.optActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.optText, active && styles.optTextActive]}>{o}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

function ColorSwatch({ label, color }: { label: string; color: string }) {
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  return (
    <View style={styles.swatchCol}>
      <View style={styles.swatchOuter}>
        <View style={[styles.swatchInner, { backgroundColor: color }]} />
      </View>
      <Text style={styles.swatchLabel}>{label}</Text>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

type Form = {
  officialName: string;
  shortName: string;
  foundationYear: string;
  licenseNumber: string;
  city: string;
  country: string;
  address: string;
  federation: string;
  category: string;
  contactEmail: string;
  phone: string;
  website: string;
  facebook: string;
  instagram: string;
  youtube: string;
  twitter: string;
  history: string;
};

const INITIAL_FORM: Form = {
  officialName: '',
  shortName: '',
  foundationYear: '',
  licenseNumber: '',
  city: '',
  country: '',
  address: '',
  federation: '',
  category: '',
  contactEmail: '',
  phone: '',
  website: '',
  facebook: '',
  instagram: '',
  youtube: '',
  twitter: '',
  history: '',
};

/** Flattens the API record onto the form's field names; nulls read as blanks. */
function toForm(club: ApiClubProfile): Form {
  const text = (v: string | null) => v ?? '';
  return {
    officialName: text(club.name),
    shortName: text(club.abbreviation),
    foundationYear: club.founded_year == null ? '' : String(club.founded_year),
    licenseNumber: text(club.license_number),
    city: text(club.city),
    country: text(club.country),
    address: text(club.address),
    federation: text(club.federation),
    category: text(club.category),
    contactEmail: text(club.email),
    phone: text(club.phone),
    website: text(club.website),
    facebook: text(club.facebook),
    instagram: text(club.instagram),
    youtube: text(club.youtube),
    twitter: text(club.twitter),
    history: text(club.description),
  };
}

export default function ClubSettingsScreen() {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const router = useRouter();
  const { token, signOut } = useSession();

  const [form, setForm] = useState<Form>(INITIAL_FORM);
  const [openSel, setOpenSel] = useState<string | null>(null);
  const [showLogo, setShowLogo] = useState(false);

  const [dueDay, setDueDay] = useState('5');
  const [tolerance, setTolerance] = useState('10');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    getClub(token, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const club = res.data;
        setForm(toForm(club));
        if (club.fee_due_day != null) setDueDay(String(club.fee_due_day));
        if (club.fee_grace_days != null) setTolerance(String(club.fee_grace_days));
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
            : 'Nuk mund të ngarkohen cilësimet e klubit.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, signOut, router]);

  const set = (k: keyof Form) => (v: string) => {
    setSaved(false);
    setForm((p) => ({ ...p, [k]: v }));
  };

  const setNumber = (setter: (v: string) => void) => (v: string) => {
    setSaved(false);
    setter(v.replace(/[^0-9]/g, ''));
  };

  const save = async () => {
    if (!token || saving) return;
    setSaving(true);
    setError(null);
    setSaved(false);

    const optional = (v: string) => {
      const trimmed = v.trim();
      return trimmed === '' ? null : trimmed;
    };
    const optionalInt = (v: string) => {
      const trimmed = v.trim();
      return trimmed === '' ? null : Number(trimmed);
    };

    try {
      const updated = await updateClub(token, {
        name: form.officialName.trim(),
        abbreviation: optional(form.shortName),
        address: optional(form.address),
        city: optional(form.city),
        country: optional(form.country),
        phone: optional(form.phone),
        email: optional(form.contactEmail),
        website: optional(form.website),
        founded_year: form.foundationYear ? Number(form.foundationYear) : null,
        federation: optional(form.federation),
        category: optional(form.category),
        license_number: optional(form.licenseNumber),
        facebook: optional(form.facebook),
        instagram: optional(form.instagram),
        youtube: optional(form.youtube),
        twitter: optional(form.twitter),
        description: optional(form.history),
        fee_due_day: optionalInt(dueDay),
        fee_grace_days: optionalInt(tolerance),
      });
      setForm(toForm(updated.data));
      if (updated.data.fee_due_day != null) setDueDay(String(updated.data.fee_due_day));
      if (updated.data.fee_grace_days != null) setTolerance(String(updated.data.fee_grace_days));
      setSaved(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        signOut();
        router.replace('/login');
        return;
      }
      setError(
        err instanceof ApiError && err.status === 422
          ? 'Disa fusha nuk plotësojnë kushtet. Kontrollo email-in, faqen e internetit, lidhjet sociale dhe ditët e pagesës.'
          : err instanceof ApiError && err.status === 0
            ? 'Nuk mund të lidhemi me serverin. Kontrollo lidhjen.'
            : 'Nuk mund të ruhen ndryshimet.',
      );
    } finally {
      setSaving(false);
    }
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
                <Text style={styles.title}>Cilësimet e klubit</Text>
                <Text style={styles.subtitle}>Identiteti dhe informacioni i klubit</Text>
              </View>
            </View>
          </View>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >
          <View style={styles.colPad}>
            {/* Load / save feedback sits above the cards. */}
            {error ? (
              <View style={styles.stateRow}>
                <Text style={styles.stateError}>{error}</Text>
              </View>
            ) : loading ? (
              <View style={styles.stateRow}>
                <ActivityIndicator color={C.greenBrightText} />
              </View>
            ) : saved ? (
              <View style={styles.stateRow}>
                <Text style={styles.stateSaved}>Ndryshimet u ruajtën.</Text>
              </View>
            ) : null}

            {/* ── Identitet Visual ─────────────────────────────── */}
            <View style={[styles.card, { marginTop: 12 }]}>
              <View style={styles.cardHead}>
                <Text style={styles.cardHeadText}>Identitet Visual</Text>
              </View>

              <View style={styles.logoZone}>
                <Pressable
                  onPress={() => setShowLogo((v) => !v)}
                  accessibilityRole="button"
                  accessibilityLabel={tr('Ngarko ose ndrysho logon')}
                  style={({ pressed }) => [styles.logoButton, pressed && styles.pressed]}
                >
                  {showLogo ? (
                    <View style={styles.crestWrap}>
                      <Image source={FCP} style={styles.crest} resizeMode="contain" />
                      <View style={styles.logoBadge}>
                        <MaterialCommunityIcons
                          name="cloud-upload-outline"
                          size={I(13)}
                          color="#FFFFFF"
                        />
                      </View>
                    </View>
                  ) : (
                    <View style={styles.logoCircle}>
                      <MaterialCommunityIcons
                        name="cloud-upload-outline"
                        size={I(24)}
                        color="#FFFFFF"
                      />
                    </View>
                  )}
                </Pressable>
                <Text style={styles.logoHint}>Ngarko/Ndrysho logon</Text>
              </View>

              <View style={styles.colors}>
                <Text style={styles.colorsLabel}>Ngjyrat Zyrtare</Text>
                <View style={styles.swatches}>
                  <ColorSwatch label="Home" color={C.greenText} />
                  <ColorSwatch label="Away" color={C.swatchAwayText} />
                  <ColorSwatch label="Third" color="#000000" />
                </View>
              </View>
            </View>

            {/* ── Informacioni baze ────────────────────────────── */}
            <View style={[styles.card, styles.cardGap]}>
              <View style={styles.cardHead}>
                <Text style={styles.cardHeadText}>Informacioni baze</Text>
              </View>
              <View style={styles.cardBody}>
                <View style={styles.gridRow}>
                  <Field label="Emri Zyrtar" value={form.officialName} onChangeText={set('officialName')} flex />
                  <Field label="Shkurtesa" value={form.shortName} onChangeText={set('shortName')} autoCapitalize="characters" flex />
                </View>
                <View style={styles.gridRow}>
                  <SelectField id="foundation" label="Viti i themelimit" value={form.foundationYear} onChange={set('foundationYear')} options={YEARS} open={openSel === 'foundation'} onToggle={setOpenSel} flex />
                  <Field label="Nr. i Licencës" value={form.licenseNumber} onChangeText={set('licenseNumber')} flex />
                </View>
                <View style={styles.gridRow}>
                  <Field label="Qyteti" value={form.city} onChangeText={set('city')} flex />
                  <Field label="Shteti" value={form.country} onChangeText={set('country')} flex />
                </View>
                <Field label="Adresa" value={form.address} onChangeText={set('address')} />
                <View style={styles.gridRow}>
                  <Field label="Federata" value={form.federation} onChangeText={set('federation')} flex />
                  <Field label="Kategoria" value={form.category} onChangeText={set('category')} flex />
                </View>
              </View>
            </View>

            {/* ── Kontaktet zyrtare ────────────────────────────── */}
            <View style={[styles.card, styles.cardGap]}>
              <View style={styles.cardHead}>
                <Text style={styles.cardHeadText}>Kontaktet zyrtare</Text>
              </View>
              <View style={styles.cardBody}>
                <View style={styles.gridRow}>
                  <Field label="Email Zyrtar" value={form.contactEmail} onChangeText={set('contactEmail')} keyboardType="email-address" autoCapitalize="none" flex />
                  <Field label="Nr. Tel" value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" autoCapitalize="none" flex />
                </View>
                <Field label="Faqja e internetit" value={form.website} onChangeText={set('website')} keyboardType="url" autoCapitalize="none" />
              </View>
            </View>

            {/* ── Rrjetet sociale ──────────────────────────────── */}
            <View style={[styles.card, styles.cardGap]}>
              <View style={styles.cardHead}>
                <Text style={styles.cardHeadText}>Rrjetet sociale</Text>
              </View>
              <View style={styles.cardBody}>
                <View style={styles.gridRow}>
                  <Field label="Facebook" value={form.facebook} onChangeText={set('facebook')} autoCapitalize="none" flex />
                  <Field label="Instagram" value={form.instagram} onChangeText={set('instagram')} autoCapitalize="none" flex />
                </View>
                <View style={styles.gridRow}>
                  <Field label="Youtube" value={form.youtube} onChangeText={set('youtube')} autoCapitalize="none" flex />
                  <Field label="Twitter/X" value={form.twitter} onChangeText={set('twitter')} autoCapitalize="none" flex />
                </View>
              </View>
            </View>

            {/* ── Historia e klubit ────────────────────────────── */}
            <View style={[styles.card, styles.cardGap]}>
              <View style={styles.cardHead}>
                <Text style={styles.cardHeadText}>Historia e klubit</Text>
              </View>
              <View style={styles.cardBody}>
                <Field
                  label="Përshkrim:"
                  value={form.history}
                  onChangeText={set('history')}
                  multiline
                  placeholder="Shkruaj historinë e klubit…"
                />
              </View>
            </View>

            {/* ── Cilësimet e pagesave ─────────────────────────── */}
            <View style={[styles.card, styles.cardGap]}>
              <View style={styles.cardHead}>
                <Text style={styles.cardHeadText}>Cilësimet e pagesave</Text>
              </View>
              <View style={styles.cardBody}>
                <Text style={styles.payLabel}>Dita e afatit të pagesës:</Text>
                <View style={styles.payRow}>
                  <TextInput
                    value={dueDay}
                    onChangeText={setNumber(setDueDay)}
                    keyboardType="number-pad"
                    maxLength={2}
                    allowFontScaling={false}
                    style={styles.paySquare}
                  />
                  <Text style={styles.payText}>e çdo muaji (p.sh. 5 = deri më 5 të muajit)</Text>
                </View>
                <Text style={styles.payNote}>
                  Muaji i parë proporcional → afati = kjo ditë e muajit pasues
                </Text>

                <View style={styles.paySpacer} />

                <Text style={styles.payLabel}>Periudha e tolerancës (ditë):</Text>
                <View style={styles.payRow}>
                  <TextInput
                    value={tolerance}
                    onChangeText={setNumber(setTolerance)}
                    keyboardType="number-pad"
                    maxLength={2}
                    allowFontScaling={false}
                    style={styles.paySquare}
                  />
                  <Text style={styles.payText}>ditë pas afatit → statusi kalon në Skaduar</Text>
                </View>
                <Text style={styles.payNote}>0 = skadon pas afatit     30 = një muaj tolerancë</Text>
              </View>
            </View>

            {/* ── Actions (outside the cards) ──────────────────── */}
            <View style={styles.actions}>
              <Pressable
                onPress={() => router.back()}
                accessibilityRole="button"
                style={({ pressed }) => [styles.btn, styles.btnCancel, pressed && styles.pressed]}
              >
                <Text style={styles.btnText}>Anulo</Text>
              </Pressable>
              <Pressable
                onPress={save}
                disabled={saving}
                accessibilityRole="button"
                accessibilityLabel={tr('Ruaj ndryshimet')}
                style={({ pressed }) => [
                  styles.btn,
                  styles.btnSave,
                  saving && styles.btnDisabled,
                  pressed && styles.pressed,
                ]}
              >
                {saving ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.btnText}>Ruaj ndryshimet</Text>
                )}
              </Pressable>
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
      paddingBottom: 46,
    },

    /* Generic info card */
    card: {
      backgroundColor: C.fillFill,
      borderWidth: 2,
      borderColor: C.borderBorder,
      borderRadius: 7,
    },

    cardGap: {
      marginTop: 10,
    },

    cardHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingHorizontal: 12,
      paddingTop: 9,
      paddingBottom: 8,
      borderBottomWidth: 1,
      borderBottomColor: C.headLineBorder,
      borderTopLeftRadius: 6,
      borderTopRightRadius: 6,
    },

    cardHeadText: {
      fontFamily: Fonts.bodyBold,
      fontSize: 15,
      color: C.textText,
    },

    cardBody: {
      paddingHorizontal: 15,
      paddingVertical: 10,
    },

    /* Logo upload */
    logoZone: {
      height: 120,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: C.fillFill,
      borderBottomWidth: 1,
      borderBottomColor: C.headLineBorder,
    },

    logoButton: {
      alignItems: 'center',
    },

    logoCircle: {
      width: 55,
      height: 55,
      borderRadius: 24,
      backgroundColor: C.greenBrightFill,
      alignItems: 'center',
      justifyContent: 'center',
    },

    crestWrap: {
      position: 'relative',
      width: 54,
      height: 54,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: C.cardFill,
      borderRadius: 27,
      borderWidth: 1,
      borderColor: C.borderBorder,
    },

    crest: {
      width: 0,
      height: 40,
    },

    logoBadge: {
      position: 'absolute',
      right: -2,
      bottom: -2,
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: C.greenBrightFill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: '#FFFFFF',
    },

    logoHint: {
      fontFamily: Fonts.body,
      fontSize: 12,
      color: C.grayText,
      marginTop: 8,
    },

    /* Official colors */
    colors: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      paddingVertical: 6,
      paddingHorizontal: 15,
    },

    colorsLabel: {
      fontFamily: Fonts.bodyBold,
      fontSize: 13.5,
      color: C.textText,
    },

    swatches: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 12,
    },

    swatchCol: {
      alignItems: 'center',
    },

    swatchOuter: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: C.cardFill,
      borderWidth: 1,
      borderColor: 'rgba(0,0,0,0.16)',
      alignItems: 'center',
      justifyContent: 'center',
    },

    swatchInner: {
      width: 26,
      height: 26,
      borderRadius: 13,
      borderWidth: 1,
      borderColor: 'rgba(30,40,35,0.12)',
    },

    swatchLabel: {
      fontFamily: Fonts.body,
      fontSize: 10,
      color: C.grayText,
      marginTop: 2,
    },

    /* Form primitives */
    gridRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
    },

    fieldWrap: {
      marginBottom: 8,
    },

    fieldFlex: {
      flex: 1,
    },

    label: {
      fontFamily: Fonts.body,
      fontSize: 12,
      color: C.grayText,
      marginBottom: 3,
    },

    input: {
      height: 44,
      backgroundColor: C.inputFill,
      borderWidth: 0.5,
      borderColor: C.inputBorderBorder,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 0,
      fontSize: 13.5,
      lineHeight: 18,
      fontFamily: Fonts.body,
      color: C.textText,
    },

    textarea: {
      height: 80,
      paddingTop: 7,
      paddingBottom: 7,
    },

    /* Custom select */
    select: {
      height: 46,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: C.inputFill,
      borderWidth: 0.5,
      borderColor: C.inputBorderBorder,
      borderRadius: 2,
      paddingHorizontal: 9,
    },

    selectText: {
      fontFamily: Fonts.body,
      fontSize: 12,
      color: C.textText,
      flex: 1,
    },

    placeholderText: {
      color: C.placeholderText,
    },

    optBox: {
      marginTop: 3,
      backgroundColor: C.cardFill,
      borderWidth: 0.5,
      borderColor: C.inputBorderBorder,
      borderRadius: 3,
      overflow: 'hidden',
    },

    optList: {
      maxHeight: 116,
    },

    opt: {
      minHeight: 40,
      justifyContent: 'center',
      paddingHorizontal: 12,
    },

    optActive: {
      backgroundColor: 'rgba(7, 155, 88, 0.10)',
    },

    optText: {
      fontFamily: Fonts.body,
      fontSize: 12.5,
      color: C.textText,
    },

    optTextActive: {
      fontFamily: Fonts.bodyBold,
      color: C.greenText,
    },

    /* Cilësimet e pagesave */
    payLabel: {
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 16,
      color: C.grayText,
      marginBottom: 6,
    },

    payRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },

    paySquare: {
      width: 40,
      height: 40,
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: C.inputBorderBorder,
      borderRadius: 8,
      paddingHorizontal: 0,
      paddingVertical: 0,
      textAlign: 'center',
      fontSize: 14,
      fontFamily: Fonts.body,
      color: C.textText,
    },

    payText: {
      flex: 1,
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 16,
      color: C.grayText,
      marginLeft: 8,
    },

    payNote: {
      fontFamily: Fonts.body,
      fontSize: 11,
      lineHeight: 15,
      color: C.grayText,
      marginTop: 5,
    },

    paySpacer: {
      height: 14,
    },

    /* Actions below the cards */
    actions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 9,
      marginTop: 14,
    },

    btn: {
      height: 44,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 18,
    },

    btnCancel: {
      backgroundColor: C.redFill,
    },

    btnSave: {
      backgroundColor: C.greenFill,
    },

    btnText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 13,
      lineHeight: 18,
      color: '#FFFFFF',
    },

    btnDisabled: {
      opacity: 0.6,
    },

    /* Load / save feedback */
    stateRow: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 12,
      paddingTop: 12,
    },

    stateError: {
      fontFamily: Fonts.body,
      fontSize: 12.5,
      lineHeight: 16,
      color: C.redText,
      textAlign: 'center',
    },

    stateSaved: {
      fontFamily: Fonts.body,
      fontSize: 12.5,
      lineHeight: 16,
      color: C.greenText,
      textAlign: 'center',
    },

    pressed: {
      opacity: 0.5,
    },
  }),
);
