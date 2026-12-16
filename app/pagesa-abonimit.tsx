import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import {
  useLocalSearchParams,
  useRouter,
} from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  useEffect,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/dashboard/dashboard-text';
import { Fonts } from '@/constants/theme';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { needsSubscription } from '@/lib/subscription-access';
import { useTheme } from '@/lib/theme';
import { useAppColors, usePaletteStyles, type AppColorsOf } from '@/lib/app-theme';
import { appAlert } from '@/lib/app-alert';
import { useLanguage } from '@/lib/i18n';

/**
 * Pagesa e abonimit — the club's plan picker.
 *
 * Plan names, prices and features mirror the web app's PaymentSetup page.
 * Choosing a plan opens a summary sheet that hands off to the real Paddle
 * checkout (`subscription-checkout`), where the card details are entered in
 * Paddle's own hosted form — no card data touches GoalHub. Reachable after
 * login from Settings → Subscription, and pushed automatically while the club
 * has never set up recurring billing.
 */

const C_LIGHT = {
  page: '#F7F9F8',
  text: '#17251E',
  gray: '#52645A',
  hint: '#5F7268',

  card: '#F7F9F8',
  cardBorder: 'rgba(100,140,190,0.30)',
  headLine: 'rgba(100,140,190,0.25)',
  rowLine: 'rgba(100,140,190,0.22)',

  green: '#2E7D5B',
  greenSoft: '#E9F7EF',
  greenLine: '#BFE3CF',

  red: '#B91C1C',
  redSoft: 'rgba(224,49,49,0.08)',
  redLine: 'rgba(224,49,49,0.32)',

  white: '#FFFFFF',
  scrim: 'rgba(0,0,0,0.45)',
};

const SEATS_INCLUDED = 30;

type Plan = {
  id: string;
  name: string;
  amount: number;
  desc: string;
  features: string[];
  popular?: boolean;
};

/** Prices mirror the web checkout: €30/month with 30 seats included, then
 * €1/month per extra user; Enterprise is €99/month with unlimited seats. */
const PLANS: Plan[] = [
  {
    id: 'professional',
    name: 'Professional',
    amount: 30,
    desc: 'Paketa e plotë për klube dhe akademi aktive',
    popular: true,
    features: [
      `Përfshin ${SEATS_INCLUDED} përdorues (lojtarë, prindër, trajnerë)`,
      '€1/muaj për çdo përdorues shtesë mbi 30',
      'Akses i plotë në 14+ module',
      'Tavolinë taktike me AI',
      'Raporte të avancuara dhe eksport të dhënash',
      'Suport teknik prioritar 24/7',
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    amount: 99,
    desc: 'Për liga, federata dhe organizata multi-klub',
    features: [
      'Gjithçka në Professional',
      'Përdorues dhe ekipe pa kufi',
      'Menaxhim multi-klub',
      'API i personalizuar dhe integrime',
      'Onboarding dhe migrim i dedikuar',
      'SLA 99.9% e garantuar',
    ],
  },
];

export default function SubscriptionPaymentScreen() {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const router = useRouter();
  const params = useLocalSearchParams<{ locked?: string }>();
  const { isDark } = useTheme();
  const { club, subscriptionActive, hasSubscription, status, refresh, signOut } = useSession();

  const [selected, setSelected] = useState<Plan | null>(null);
  const [checking, setChecking] = useState(false);

  // Locked = the club has never subscribed and its plan lapsed (any role), or
  // the router sent us here from a 402. Either way the app stays off-limits.
  const locked =
    needsSubscription({
      subscription_active: subscriptionActive,
      has_subscription: hasSubscription,
      club,
    }) || params.locked === '1';

  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
  }, [status, router]);

  /* The webhook may have just activated the plan, so re-read the club before
     letting a locked admin back in. */
  const checkStatus = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const fresh = await refresh();
      if (!fresh) {
        appAlert('Nuk mund të lidhemi me serverin', 'Kontrollo lidhjen dhe provo përsëri.');
        return;
      }
      // The lock lifts only once the club is actually paid. A fresh club's
      // trial counts as active in the verdict, so that cannot unlock it.
      const stillLocked = fresh.club?.subscription_status !== 'active';
      if (!stillLocked) {
        router.replace('/');
        return;
      }
      appAlert(
        'Abonimi nuk është aktiv',
        'Pagesa ende nuk është konfirmuar. Provo përsëri pas pak ose përfundo pagesën.',
      );
    } catch {
      appAlert('Nuk mund të lidhemi me serverin', 'Kontrollo lidhjen dhe provo përsëri.');
    } finally {
      setChecking(false);
    }
  };

  const priceOf = (plan: Plan) => `€${plan.amount}`;

  // The picker uses display ids while the API prices are keyed `pro`/`enterprise`.
  const startCheckout = () => {
    if (!selected) return;
    const plan = selected.id === 'professional' ? 'pro' : 'enterprise';
    setSelected(null);
    router.push({ pathname: '/subscription-checkout', params: { plan } } as never);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <View style={styles.header}>
        <View style={styles.colPad}>
          <View style={styles.headerRow}>
            {locked ? null : (
              <Pressable
                onPress={() => router.back()}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={tr('Kthehu prapa')}
                style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
              >
                <MaterialCommunityIcons name="chevron-left" size={I(24)} color={C.textText} />
              </Pressable>
            )}
            <View style={styles.headerText}>
              <Text style={styles.title}>Zgjidh planin</Text>
              <Text style={styles.subtitle}>Pagesa përmes Paddle</Text>
            </View>
          </View>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        <View style={styles.colPad}>
          {locked ? (
            <View style={styles.lockBanner}>
              <MaterialCommunityIcons name="lock-outline" size={I(17)} color={C.redText} />
              <Text style={styles.lockText}>
                Për të vazhduar në aplikacion duhet të zgjidhësh një plan dhe të përfundosh
                pagesën. Pa pagesë aplikacioni mbetet i bllokuar.
              </Text>
            </View>
          ) : null}

          <View style={styles.previewStrip}>
            <MaterialCommunityIcons name="eye-outline" size={I(16)} color={C.greenText} />
            <Text style={styles.previewText}>
              Zgjidh planin më poshtë. Të dhënat e kartës futen në checkout-in e sigurt të Paddle.
            </Text>
          </View>

          {PLANS.map((plan) => (
            <View
              key={plan.id}
              style={[styles.planCard, plan.popular && styles.planCardPopular]}
            >
              <View style={styles.planHeadRow}>
                <Text style={styles.planName}>{plan.name}</Text>
                {plan.popular ? (
                  <View style={styles.popPill}>
                    <MaterialCommunityIcons name="star-four-points" size={I(11)} color={C.greenText} />
                    <Text style={styles.popPillText}>Më i pëlqyeri</Text>
                  </View>
                ) : null}
              </View>

              <Text style={styles.planDesc}>{plan.desc}</Text>

              <View style={styles.priceRow}>
                <Text style={styles.price}>{priceOf(plan)}</Text>
                <Text style={styles.period}>/muaj</Text>
              </View>

              <View style={styles.features}>
                {plan.features.map((feature) => (
                  <View key={feature} style={styles.featureRow}>
                    <View style={styles.checkDot}>
                      <MaterialCommunityIcons name="check" size={I(11)} color={C.greenText} />
                    </View>
                    <Text style={styles.featureText}>{feature}</Text>
                  </View>
                ))}
              </View>

              <Pressable
                onPress={() => setSelected(plan)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.chooseBtn,
                  plan.popular && styles.chooseBtnPrimary,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.chooseBtnText,
                    plan.popular && styles.chooseBtnTextPrimary,
                  ]}
                >
                  Zgjidh planin
                </Text>
              </Pressable>
            </View>
          ))}

          <View style={styles.footer}>
            <MaterialCommunityIcons name="shield-check-outline" size={I(14)} color={C.grayText} />
            <Text style={styles.footerText}>Pagesa të sigurta · Powered by Paddle</Text>
          </View>

          {locked ? (
            <View style={styles.lockActions}>
              <Pressable
                onPress={checkStatus}
                disabled={checking}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.checkBtn,
                  checking && styles.pressed,
                  pressed && styles.pressed,
                ]}
              >
                {checking ? (
                  <ActivityIndicator color={C.whiteText} />
                ) : (
                  <Text style={styles.checkBtnText}>Kontrollo statusin</Text>
                )}
              </Pressable>
              <Pressable
                onPress={signOut}
                accessibilityRole="button"
                style={({ pressed }) => [styles.signOutBtn, pressed && styles.pressed]}
              >
                <Text style={styles.signOutText}>Dil nga llogaria</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Checkout summary — what the Paddle sheet will carry */}
      <Modal
        visible={!!selected}
        transparent
        animationType="fade"
        onRequestClose={() => setSelected(null)}
      >
        <Pressable style={styles.scrim} onPress={() => setSelected(null)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <View style={styles.sheetHead}>
              <View style={styles.sheetHeadText}>
                <Text style={styles.sheetTitle}>{selected?.name}</Text>
                <Text style={styles.sheetSub}>
                  {selected ? `${priceOf(selected)} / muaj` : ''}
                </Text>
              </View>
              <Pressable
                onPress={() => setSelected(null)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={tr('Mbyll')}
                style={({ pressed }) => [styles.sheetClose, pressed && styles.pressed]}
              >
                <MaterialCommunityIcons name="close" size={I(18)} color={C.textText} />
              </Pressable>
            </View>

            <View style={styles.sheetDivider} />

            <View style={styles.sheetBody}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Plani</Text>
                <Text style={styles.summaryValue}>{selected?.name}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Çmimi</Text>
                <Text style={styles.summaryValue}>
                  {selected ? `${priceOf(selected)} / muaj` : ''}
                </Text>
              </View>

              <View style={styles.sheetNote}>
                <MaterialCommunityIcons name="lock-outline" size={I(15)} color={C.grayText} />
                <Text style={styles.sheetNoteText}>
                  Vazhdon te checkout-i i sigurt i Paddle, ku futen të dhënat e kartës. Abonimi
                  rinovohet automatikisht çdo muaj.
                </Text>
              </View>

              <Pressable
                onPress={startCheckout}
                accessibilityRole="button"
                style={({ pressed }) => [styles.sheetBtn, pressed && styles.pressed]}
              >
                <Text style={styles.sheetBtnText}>Vazhdo te pagesa</Text>
              </Pressable>
              <Pressable
                onPress={() => setSelected(null)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.sheetCancel, pressed && styles.pressed]}
              >
                <Text style={styles.sheetCancelText}>Mbyll</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (C: AppColorsOf<typeof C_LIGHT>) => StyleSheet.create(
  scaled({
    safe: {
      flex: 1,
    },

    colPad: {
      alignSelf: 'center',
      width: '100%',
      paddingHorizontal: 27,
    },

    header: {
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
      paddingBottom: 28,
    },

    pressed: {
      opacity: 0.5,
    },

    /* ── Locked (lapsed subscription) ──────────────────────── */
    lockBanner: {
      marginTop: 6,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      backgroundColor: C.redSoftFill,
      borderWidth: 1,
      borderColor: C.redLineBorder,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },

    lockText: {
      flex: 1,
      fontFamily: Fonts.body,
      fontSize: 11.5,
      lineHeight: 16,
      color: C.textText,
    },

    lockActions: {
      marginTop: 10,
    },

    checkBtn: {
      height: 46,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: C.greenFill,
      borderRadius: 9,
    },

    checkBtnText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 14,
      lineHeight: 19,
      color: C.whiteText,
    },

    signOutBtn: {
      marginTop: 8,
      height: 46,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: C.redLineBorder,
      borderRadius: 9,
    },

    signOutText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 14,
      lineHeight: 19,
      color: C.redText,
    },

    previewStrip: {
      marginTop: 6,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: C.greenSoftFill,
      borderWidth: 1,
      borderColor: C.greenLineBorder,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 9,
    },

    previewText: {
      flex: 1,
      fontFamily: Fonts.body,
      fontSize: 11.5,
      lineHeight: 16,
      color: C.textText,
    },

    planCard: {
      marginTop: 14,
      backgroundColor: C.cardFill,
      borderWidth: 2,
      borderColor: C.cardBorderBorder,
      borderRadius: 10,
      paddingHorizontal: 16,
      paddingTop: 15,
      paddingBottom: 16,
    },

    planCardPopular: {
      borderColor: C.greenLineBorder,
    },

    planHeadRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },

    planName: {
      fontFamily: Fonts.bodyBold,
      fontSize: 18,
      lineHeight: 23,
      letterSpacing: -0.2,
      color: C.textText,
    },

    popPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      backgroundColor: C.greenSoftFill,
      borderWidth: 1,
      borderColor: C.greenLineBorder,
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },

    popPillText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 10,
      lineHeight: 13,
      color: C.greenText,
    },

    planDesc: {
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 17,
      color: C.grayText,
      marginTop: 3,
    },

    priceRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      marginTop: 12,
    },

    price: {
      fontFamily: Fonts.bodyBold,
      fontSize: 32,
      lineHeight: 36,
      letterSpacing: -0.8,
      color: C.textText,
    },

    period: {
      fontFamily: Fonts.body,
      fontSize: 13,
      lineHeight: 18,
      color: C.grayText,
      marginLeft: 4,
      marginBottom: 4,
    },

    features: {
      marginTop: 14,
      gap: 7,
    },

    featureRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },

    checkDot: {
      width: 18,
      height: 18,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: C.greenSoftFill,
    },

    featureText: {
      flex: 1,
      fontFamily: Fonts.body,
      fontSize: 12.5,
      lineHeight: 17,
      color: C.grayText,
    },

    chooseBtn: {
      marginTop: 16,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
      borderColor: C.greenLineBorder,
      borderRadius: 9,
    },

    chooseBtnPrimary: {
      backgroundColor: C.greenFill,
      borderColor: C.greenFill,
    },

    chooseBtnText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 14,
      lineHeight: 19,
      color: C.greenText,
    },

    chooseBtnTextPrimary: {
      color: C.whiteText,
    },

    footer: {
      marginTop: 18,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },

    footerText: {
      fontFamily: Fonts.body,
      fontSize: 11,
      lineHeight: 15,
      color: C.grayText,
    },

    /* ── Summary sheet ─────────────────────────────────────── */
    scrim: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: C.scrimFill,
    },

    sheet: {
      backgroundColor: C.cardFill,
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
      borderWidth: 1,
      borderColor: C.cardBorderBorder,
      paddingBottom: 24,
    },

    sheetHead: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingTop: 16,
      paddingBottom: 13,
    },

    sheetHeadText: {
      flex: 1,
    },

    sheetTitle: {
      fontFamily: Fonts.bodyBold,
      fontSize: 17,
      lineHeight: 22,
      color: C.textText,
    },

    sheetSub: {
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 16,
      color: C.grayText,
      marginTop: 1,
    },

    sheetClose: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 17,
      backgroundColor: C.greenSoftFill,
    },

    sheetDivider: {
      height: 1,
      backgroundColor: C.headLineBorder,
    },

    sheetBody: {
      paddingHorizontal: 20,
      paddingTop: 14,
    },

    summaryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 7,
    },

    summaryLabel: {
      fontFamily: Fonts.body,
      fontSize: 13,
      lineHeight: 18,
      color: C.grayText,
    },

    summaryValue: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 13,
      lineHeight: 18,
      color: C.textText,
    },

    sheetNote: {
      marginTop: 12,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      backgroundColor: C.greenSoftFill,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },

    sheetNoteText: {
      flex: 1,
      fontFamily: Fonts.body,
      fontSize: 11.5,
      lineHeight: 16,
      color: C.textText,
    },

    sheetBtn: {
      marginTop: 16,
      height: 46,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: C.greenFill,
      borderRadius: 9,
    },

    sheetBtnText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 14,
      lineHeight: 19,
      color: C.whiteText,
    },

    sheetCancel: {
      marginTop: 8,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },

    sheetCancelText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 14,
      lineHeight: 19,
      color: C.grayText,
    },
  }),
);
