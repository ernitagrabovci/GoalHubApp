import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import {
  useLocalSearchParams,
  useRouter,
} from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import WebView, { type WebViewMessageEvent } from 'react-native-webview';

import { Text } from '@/components/dashboard/dashboard-text';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Fonts, Radius } from '@/constants/theme';
import { ApiError } from '@/lib/api/errors';
import { getCheckoutSessionUrl } from '@/lib/api/subscription';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { needsPaymentSetup, needsSubscription } from '@/lib/subscription-access';
import { useTheme } from '@/lib/theme';
import { useAppColors, usePaletteStyles, type AppColorsOf } from '@/lib/app-theme';
import { appAlert } from '@/lib/app-alert';
import { useLanguage } from '@/lib/i18n';

/**
 * Paddle checkout embedded from the web app. The API mints a signed URL that
 * opens a web session and renders the plan picker; card details are entered in
 * Paddle's own checkout inside the WebView, so no card data touches GoalHub.
 *
 * The web page talks back through `postMessage`: `subscription:completed`
 * (payment accepted — poll the club until the webhook activates it),
 * `subscription:closed` (back out) and `subscription:error`.
 */

const C_LIGHT = {
  page: '#F7F9F8',
  text: '#17251E',
  gray: '#52645A',
  hint: '#5F7268',

  surface: '#FFFFFF',
  border: '#DCE5DF',

  green: '#2E7D5B',
  greenSoft: '#E9F7EF',
  greenLine: '#BFE3CF',
};

type Phase = 'loading' | 'error' | 'checkout' | 'activating' | 'slow';

/** Webhook latency allowance: 0, 2, 5, 10, 15, 20, 25, 30 seconds. */
const POLL_DELAYS = [0, 2000, 5000, 10000, 15000, 20000, 25000, 30000];

export default function SubscriptionCheckoutScreen() {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const router = useRouter();
  const { isDark } = useTheme();
  const {
    token,
    user,
    club,
    subscriptionActive,
    hasSubscription,
    status,
    refresh,
    signOut,
  } = useSession();
  const params = useLocalSearchParams<{ plan?: string }>();
  const plan =
    params.plan === 'pro' || params.plan === 'enterprise' ? params.plan : undefined;

  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [attempt, setAttempt] = useState(0);
  const [paymentAccepted, setPaymentAccepted] = useState(false);

  const mountedRef = useRef(true);
  const finishedRef = useRef(false);
  const activatingRef = useRef(false);
  const pollRunRef = useRef(0);

  // The root navigator keeps a gated club off every screen; leaving only once
  // the session itself reports the club paid avoids racing its redirect (which
  // would bounce us to the plan picker right after a successful checkout).
  const gated =
    status === 'signedIn' &&
    (needsSubscription({
      subscription_active: subscriptionActive,
      has_subscription: hasSubscription,
      club,
    }) ||
      needsPaymentSetup({ user, club }));

  // First-time users pay right after they sign in. Once the webhook confirms
  // the plan, end the session and return to the login screen instead of
  // re-entering the app on a half-refreshed session.
  useEffect(() => {
    if (!paymentAccepted || gated || finishedRef.current) return;
    finishedRef.current = true;
    signOut();
  }, [paymentAccepted, gated, signOut]);

  useEffect(() => {
    if (!finishedRef.current || status !== 'signedOut') return;
    // Drop the gated screens from history first, so signing back in lands on
    // the dashboard with no stale plan picker underneath.
    router.dismissAll();
    router.replace('/login');
  }, [status, router]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Mint the signed web session. The URL expires in two minutes, so it is
  // fetched right before the WebView mounts, never cached.
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    getCheckoutSessionUrl(token, plan, controller.signal)
      .then((res) => {
        if (controller.signal.aborted || !mountedRef.current) return;
        setUrl(res.url);
        setPhase('checkout');
      })
      .catch((err) => {
        if (controller.signal.aborted || !mountedRef.current) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
          return;
        }
        if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
          setError(
            'Serveri nuk e mbështet ende pagesën online. Përditëso serverin dhe provo përsëri.',
          );
          setPhase('error');
          return;
        }
        setError(
          err instanceof ApiError && err.status !== 0 && err.message
            ? err.message
            : 'Nuk mund të lidhemi me serverin. Kontrollo lidhjen.',
        );
        setPhase('error');
      });

    return () => controller.abort();
  }, [token, plan, attempt, signOut, router]);

  // Paddle accepted the payment; the club flips to active when the webhook
  // lands. Poll through the usual webhook latency instead of making the user
  // stare at a dead screen.
  const pollStatus = useCallback(async () => {
    const run = ++pollRunRef.current;
    for (const delay of POLL_DELAYS) {
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      if (!mountedRef.current || pollRunRef.current !== run) return;
      try {
        const fresh = await refresh();
        if (!mountedRef.current || pollRunRef.current !== run) return;
        // Only the paid status lifts the gate; a fresh club's trial verdict
        // is already `true`, so it would otherwise finish before the webhook.
        if (fresh?.club?.subscription_status === 'active') {
          setPaymentAccepted(true);
          return;
        }
      } catch {
        // Keep polling; a transient network error is not a verdict.
      }
    }
    if (mountedRef.current && pollRunRef.current === run) setPhase('slow');
  }, [refresh]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      let data: { type?: string; message?: string } | null = null;
      try {
        data = JSON.parse(event.nativeEvent.data);
      } catch {
        return;
      }
      if (!data?.type) return;

      if (data.type === 'subscription:completed') {
        // The messages are native events, so a second one can arrive before
        // React re-renders `phase`; a ref keeps this one-shot and lets the
        // close guard below see the activation immediately.
        if (activatingRef.current || finishedRef.current) return;
        activatingRef.current = true;
        setPhase('activating');
        pollStatus();
        return;
      }

      // Paddle closes its overlay right after a successful payment; that
      // `closed` must not pop the screen while activation is in progress.
      if (data.type === 'subscription:closed') {
        if (activatingRef.current || finishedRef.current) return;
        router.back();
        return;
      }

      if (data.type === 'subscription:error') {
        appAlert('Pagesa nuk u përfundua', data.message || 'Provo përsëri.');
      }
    },
    [pollStatus, router],
  );

  // Paddle's overlay links the support button to `mailto:help@paddle.com`.
  // The WebView can't render a mailto navigation and would swap the checkout
  // for an error page, so hand non-http schemes to the OS and keep the page.
  const handleShouldStartLoadWithRequest = useCallback((request: { url: string }) => {
    if (/^https?:/i.test(request.url)) return true;
    Linking.openURL(request.url).catch(() => {});
    return false;
  }, []);

  const retry = () => {
    setPhase('loading');
    setError(null);
    setUrl(null);
    setAttempt((n) => n + 1);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <View style={styles.header}>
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
          <Text style={styles.title}>Pagesa</Text>
          <Text style={styles.subtitle}>Checkout i sigurt nga Paddle</Text>
        </View>
      </View>

      {phase === 'activating' || phase === 'slow' ? (
        <View style={styles.center}>
          <View style={styles.badge}>
            <MaterialCommunityIcons name="check" size={I(30)} color={C.greenText} />
          </View>
          <Text style={styles.centerTitle}>
            {phase === 'slow' ? 'Pagesa u pranua' : 'Po aktivizohet abonimi'}
          </Text>
          <Text style={styles.centerText}>
            {phase === 'slow'
              ? 'Aktivizimi mund të vonojë pak. Provo ta kontrollosh statusin pas disa sekondash.'
              : 'Na duhet një moment që pagesa të konfirmohet nga Paddle.'}
          </Text>

          {phase === 'slow' ? (
            <View style={styles.actions}>
              <AnimatedPressable
                style={styles.primary}
                onPress={() => {
                  setPhase('activating');
                  pollStatus();
                }}
                accessibilityRole="button"
              >
                <Text style={styles.primaryText}>Kontrollo statusin</Text>
              </AnimatedPressable>
              <AnimatedPressable
                style={styles.ghost}
                onPress={() => router.back()}
                accessibilityRole="button"
              >
                <Text style={styles.ghostText}>Mbyll</Text>
              </AnimatedPressable>
            </View>
          ) : (
            <ActivityIndicator style={styles.spinner} color={C.greenText} />
          )}
        </View>
      ) : phase === 'error' ? (
        <View style={styles.center}>
          <MaterialCommunityIcons
            name="alert-circle-outline"
            size={I(34)}
            color={C.grayText}
          />
          <Text style={styles.centerTitle}>Nuk mund të hapet pagesa</Text>
          <Text style={styles.centerText}>{error}</Text>
          <View style={styles.actions}>
            <AnimatedPressable style={styles.primary} onPress={retry} accessibilityRole="button">
              <Text style={styles.primaryText}>Provo përsëri</Text>
            </AnimatedPressable>
            <AnimatedPressable
              style={styles.ghost}
              onPress={() => router.back()}
              accessibilityRole="button"
            >
              <Text style={styles.ghostText}>Mbyll</Text>
            </AnimatedPressable>
          </View>
        </View>
      ) : !url ? (
        <View style={styles.center}>
          <ActivityIndicator color={C.greenText} />
          <Text style={styles.centerText}>Po hapet pagesa…</Text>
        </View>
      ) : (
        <WebView
          source={{ uri: url }}
          style={styles.web}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          thirdPartyCookiesEnabled
          sharedCookiesEnabled
          webviewDebuggingEnabled
          setSupportMultipleWindows={false}
          onShouldStartLoadWithRequest={handleShouldStartLoadWithRequest}
          onMessage={handleMessage}
          onError={() => {
            setError('Nuk mund të ngarkohet pagesa. Kontrollo lidhjen me internetin.');
            setPhase('error');
          }}
          startInLoadingState
          renderLoading={() => (
            <View style={styles.center}>
              <ActivityIndicator color={C.greenText} />
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const createStyles = (C: AppColorsOf<typeof C_LIGHT>) =>
  StyleSheet.create(
    scaled({
      safe: {
        flex: 1,
        backgroundColor: C.pageFill,
      },

      header: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 18,
        paddingTop: 6,
        paddingBottom: 12,
      },

      backBtn: {
        width: 36,
        height: 36,
        marginLeft: -6,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: Radius.sm,
      },

      headerText: {
        flex: 1,
      },

      title: {
        fontFamily: Fonts.bodyBold,
        fontSize: 19,
        lineHeight: 24,
        letterSpacing: -0.3,
        color: C.textText,
      },

      subtitle: {
        fontFamily: Fonts.body,
        fontSize: 12,
        lineHeight: 16,
        color: C.grayText,
      },

      web: {
        flex: 1,
        backgroundColor: C.pageFill,
      },

      center: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 32,
        gap: 8,
      },

      badge: {
        width: 64,
        height: 64,
        marginBottom: 6,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 32,
        backgroundColor: C.greenSoftFill,
        borderWidth: 1,
        borderColor: C.greenLineBorder,
      },

      centerTitle: {
        fontFamily: Fonts.bodyBold,
        fontSize: 18,
        lineHeight: 24,
        letterSpacing: -0.3,
        textAlign: 'center',
        color: C.textText,
      },

      centerText: {
        fontFamily: Fonts.body,
        fontSize: 13,
        lineHeight: 19,
        textAlign: 'center',
        color: C.grayText,
      },

      spinner: {
        marginTop: 10,
      },

      actions: {
        alignSelf: 'stretch',
        marginTop: 18,
        gap: 10,
      },

      primary: {
        height: 50,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: C.greenFill,
        borderWidth: 1,
        borderColor: C.greenLineBorder,
        borderRadius: Radius.md,
      },

      primaryText: {
        fontFamily: Fonts.bodyBold,
        fontSize: 15,
        color: '#FFFFFF',
      },

      ghost: {
        height: 46,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: Radius.md,
      },

      ghostText: {
        fontFamily: Fonts.bodySemiBold,
        fontSize: 14,
        color: C.hintText,
      },

      pressed: {
        opacity: 0.6,
      },
    })
  );
