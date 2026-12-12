import { isClerkAPIResponseError, useSignIn, useSignUp, useSSO } from '@clerk/expo';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuthScreenRedirect } from '@/lib/guard';
import { makeIndexStyles } from '@/styles/index';
import { colors } from '@/styles/theme';

type EmailStep = 'email' | 'code';
type AuthMode = 'signIn' | 'signUp';

function clerkErrorMessage(err: unknown, fallback: string): string {
  if (isClerkAPIResponseError(err)) {
    const first = err.errors?.[0];
    if (first?.code === 'form_code_incorrect' || first?.code === 'verification_failed') {
      return "That code isn't right. Check the email and try again.";
    }
    if (first?.code === 'verification_expired') {
      return 'That code expired. Tap Resend code for a new one.';
    }
    if (first?.longMessage) return first.longMessage;
    if (first?.message) return first.message;
  }
  if (err && typeof err === 'object' && 'errors' in err) {
    const errors = (err as { errors?: Array<{ code?: string; longMessage?: string; message?: string }> }).errors;
    const first = errors?.[0];
    if (first?.code === 'form_code_incorrect' || first?.code === 'verification_failed') {
      return "That code isn't right. Check the email and try again.";
    }
    if (first?.code === 'verification_expired') {
      return 'That code expired. Tap Resend code for a new one.';
    }
    if (first?.longMessage) return first.longMessage;
    if (first?.message) return first.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export default function SignInScreen() {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? colors.dark : colors.light;
  const styles = useMemo(() => makeIndexStyles(c), [c]);

  const { checking } = useAuthScreenRedirect('index');
  const { startSSOFlow } = useSSO();
  const { signIn, fetchStatus: signInFetchStatus } = useSignIn();
  const { signUp, fetchStatus: signUpFetchStatus } = useSignUp();

  const [emailStep, setEmailStep] = useState<EmailStep>('email');
  const [authMode, setAuthMode] = useState<AuthMode>('signIn');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    void WebBrowser.warmUpAsync();
    return () => {
      void WebBrowser.coolDownAsync();
    };
  }, []);

  useEffect(() => {
    if (__DEV__) {
      console.log('[Hisaab] SSO redirect URL:', Linking.createURL('/'));
    }
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const busy =
    loadingGoogle ||
    loadingEmail ||
    signInFetchStatus === 'fetching' ||
    signUpFetchStatus === 'fetching';

  async function handleGoogle() {
    setError(null);
    setLoadingGoogle(true);
    try {
      const redirectUrl = Linking.createURL('/');
      const { createdSessionId, setActive } = await startSSOFlow({
        strategy: 'oauth_google',
        redirectUrl,
      });
      if (createdSessionId && setActive) {
        await setActive({ session: createdSessionId });
      }
    } catch (err) {
      setError(clerkErrorMessage(err, 'Could not sign in with Google. Try again.'));
    } finally {
      setLoadingGoogle(false);
    }
  }

  async function sendEmailCode(isResend = false) {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }

    setError(null);
    setLoadingEmail(true);
    try {
      if (isResend && emailStep === 'code') {
        if (authMode === 'signIn') {
          const { error: resendErr } = await signIn.emailCode.sendCode();
          if (resendErr) {
            setError(clerkErrorMessage(resendErr, 'Could not resend code. Try again.'));
            return;
          }
        } else {
          const { error: resendErr } = await signUp.verifications.sendEmailCode();
          if (resendErr) {
            setError(clerkErrorMessage(resendErr, 'Could not resend code. Try again.'));
            return;
          }
        }
        setCooldown(30);
        setCode('');
        return;
      }

      const { error: siErr } = await signIn.emailCode.sendCode({ emailAddress: trimmed });
      if (!siErr) {
        setAuthMode('signIn');
        setEmailStep('code');
        setCooldown(30);
        return;
      }

      const code0 = (siErr as { errors?: Array<{ code?: string }> }).errors?.[0]?.code;
      if (code0 === 'form_identifier_not_found') {
        const { error: suCreateErr } = await signUp.create({ emailAddress: trimmed });
        if (suCreateErr) {
          setError(clerkErrorMessage(suCreateErr, 'Could not send code. Try again.'));
          return;
        }
        const { error: suSendErr } = await signUp.verifications.sendEmailCode();
        if (suSendErr) {
          setError(clerkErrorMessage(suSendErr, 'Could not send code. Try again.'));
          return;
        }
        setAuthMode('signUp');
        setEmailStep('code');
        setCooldown(30);
        return;
      }

      setError(clerkErrorMessage(siErr, 'Could not send code. Try again.'));
    } catch (err) {
      setError(clerkErrorMessage(err, 'Could not send code. Try again.'));
    } finally {
      setLoadingEmail(false);
    }
  }

  async function verifyCode() {
    const trimmedCode = code.trim();
    if (trimmedCode.length < 6) {
      setError('Enter the 6-digit code from your email.');
      return;
    }

    setError(null);
    setLoadingEmail(true);
    try {
      if (authMode === 'signIn') {
        const { error: vErr } = await signIn.emailCode.verifyCode({ code: trimmedCode });
        if (vErr) {
          setError(clerkErrorMessage(vErr, "That code isn't right. Check the email and try again."));
          return;
        }
        if (signIn.status === 'complete') {
          await signIn.finalize();
        } else {
          setError('Could not finish sign-in. Try again.');
        }
      } else {
        const { error: vErr } = await signUp.verifications.verifyEmailCode({ code: trimmedCode });
        if (vErr) {
          setError(clerkErrorMessage(vErr, "That code isn't right. Check the email and try again."));
          return;
        }
        if (signUp.status === 'complete') {
          await signUp.finalize();
        } else {
          setError('Could not finish sign-up. Try again.');
        }
      }
    } catch (err) {
      setError(clerkErrorMessage(err, "That code isn't right. Check the email and try again."));
    } finally {
      setLoadingEmail(false);
    }
  }

  if (checking) {
    return (
      <SafeAreaView style={[styles.safe, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={c.primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.container}>
            <View style={styles.header}>
              <Text style={styles.brand}>Hisaab</Text>
              <Text style={styles.subtitle}>
                Split bills with friends. Pay back with UPI.
              </Text>
            </View>

            <View style={styles.card}>
              <Pressable
                style={({ pressed }) => [
                  styles.primaryButton,
                  pressed && styles.primaryButtonPressed,
                  busy && styles.disabled,
                ]}
                onPress={handleGoogle}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Continue with Google"
              >
                {loadingGoogle ? (
                  <ActivityIndicator color={c.onPrimary} />
                ) : (
                  <Text style={styles.primaryButtonText}>Continue with Google</Text>
                )}
              </Pressable>

              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>or</Text>
                <View style={styles.dividerLine} />
              </View>

              {emailStep === 'email' ? (
                <>
                  <View style={styles.fieldGroup}>
                    <Text style={styles.label}>Email</Text>
                    <TextInput
                      style={[styles.input, error ? styles.inputError : null]}
                      value={email}
                      onChangeText={(t) => {
                        setEmail(t);
                        if (error) setError(null);
                      }}
                      placeholder="you@example.com"
                      placeholderTextColor={c.textFaint}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete="email"
                      editable={!busy}
                      returnKeyType="done"
                      onSubmitEditing={() => void sendEmailCode(false)}
                    />
                    {error ? (
                      <Text style={styles.errorText} accessibilityLiveRegion="polite">
                        {error}
                      </Text>
                    ) : (
                      <Text style={styles.helper}>
                        We will send a 6-digit code. No password needed.
                      </Text>
                    )}
                  </View>

                  <Pressable
                    style={({ pressed }) => [
                      styles.secondaryButton,
                      pressed && styles.secondaryButtonPressed,
                      (busy || !email.trim()) && styles.disabled,
                    ]}
                    onPress={() => void sendEmailCode(false)}
                    disabled={busy || !email.trim()}
                    accessibilityRole="button"
                    accessibilityLabel="Send code"
                  >
                    {loadingEmail ? (
                      <ActivityIndicator color={c.text} />
                    ) : (
                      <Text style={styles.secondaryButtonText}>Send code</Text>
                    )}
                  </Pressable>
                </>
              ) : (
                <>
                  <View style={styles.fieldGroup}>
                    <Text style={styles.label}>6-digit code</Text>
                    <Text style={styles.helper}>Sent to {email.trim().toLowerCase()}</Text>
                    <TextInput
                      style={[styles.input, error ? styles.inputError : null]}
                      value={code}
                      onChangeText={(t) => {
                        setCode(t.replace(/\D/g, '').slice(0, 6));
                        if (error) setError(null);
                      }}
                      placeholder="123456"
                      placeholderTextColor={c.textFaint}
                      keyboardType="number-pad"
                      maxLength={6}
                      autoComplete="one-time-code"
                      editable={!busy}
                      returnKeyType="done"
                      onSubmitEditing={() => void verifyCode()}
                    />
                    {error ? (
                      <Text style={styles.errorText} accessibilityLiveRegion="polite">
                        {error}
                      </Text>
                    ) : null}
                  </View>

                  <Pressable
                    style={({ pressed }) => [
                      styles.primaryButton,
                      pressed && styles.primaryButtonPressed,
                      (busy || code.length < 6) && styles.disabled,
                    ]}
                    onPress={() => void verifyCode()}
                    disabled={busy || code.length < 6}
                    accessibilityRole="button"
                    accessibilityLabel="Verify code"
                  >
                    {loadingEmail ? (
                      <ActivityIndicator color={c.onPrimary} />
                    ) : (
                      <Text style={styles.primaryButtonText}>Verify code</Text>
                    )}
                  </Pressable>

                  <View style={styles.linkRow}>
                    <Pressable
                      style={styles.linkButton}
                      onPress={() => void sendEmailCode(true)}
                      disabled={busy || cooldown > 0}
                    >
                      <Text
                        style={cooldown > 0 ? styles.linkTextMuted : styles.linkText}
                      >
                        {cooldown > 0 ? `Resend code (${cooldown}s)` : 'Resend code'}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={styles.linkButton}
                      onPress={() => {
                        setEmailStep('email');
                        setCode('');
                        setError(null);
                        void signIn.reset();
                        void signUp.reset();
                      }}
                      disabled={busy}
                    >
                      <Text style={styles.linkText}>Change email</Text>
                    </Pressable>
                  </View>
                </>
              )}
              <View nativeID="clerk-captcha" />
            </View>

            <Text style={styles.footerNote}>
              For you and your friends. Not on the Play Store or App Store.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
