import { isNetworkError } from '@/lib/errors';
import { isClerkAPIResponseError, useSignIn, useSignUp, useSSO } from '@clerk/expo';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Skeleton, TextField } from '@/components/ui';
import { useAuthScreenRedirect } from '@/lib/guard';
import { makeIndexStyles } from '@/styles/index';
import { useTheme } from '@/styles/theme';

type EmailStep = 'email' | 'code';
type AuthMode = 'signIn' | 'signUp';

function clerkErrorMessage(err: unknown, fallback: string): string {
  if (isNetworkError(err)) return "You're offline. Check your internet.";
  if (isClerkAPIResponseError(err)) {
    const first = err.errors?.[0];
    if (first?.code === 'form_code_incorrect' || first?.code === 'verification_failed') {
      return 'That code is not right. Check the email and try again.';
    }
    if (first?.code === 'verification_expired') {
      return 'That code expired. Tap Resend code for a new one.';
    }
    if (first?.longMessage) return first.longMessage;
    if (first?.message) return first.message;
  }
  if (err && typeof err === 'object' && 'errors' in err) {
    const errors = (
      err as { errors?: { code?: string; longMessage?: string; message?: string }[] }
    ).errors;
    const first = errors?.[0];
    if (first?.code === 'form_code_incorrect' || first?.code === 'verification_failed') {
      return 'That code is not right. Check the email and try again.';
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
  const c = useTheme();
  const styles = useMemo(() => makeIndexStyles(c), [c]);

  const { checking, profileError, retryProfile } = useAuthScreenRedirect('index');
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

      const code0 = (siErr as { errors?: { code?: string }[] }).errors?.[0]?.code;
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
          setError(
            clerkErrorMessage(vErr, 'That code is not right. Check the email and try again.')
          );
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
          setError(
            clerkErrorMessage(vErr, 'That code is not right. Check the email and try again.')
          );
          return;
        }
        if (signUp.status === 'complete') {
          await signUp.finalize();
        } else {
          setError('Could not finish sign-up. Try again.');
        }
      }
    } catch (err) {
      setError(
        clerkErrorMessage(err, 'That code is not right. Check the email and try again.')
      );
    } finally {
      setLoadingEmail(false);
    }
  }

  if (profileError) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.scroll}>
          <View style={styles.container}>
            <Card>
              <Text style={styles.brand}>We couldn’t load your profile</Text>
              <Text style={styles.subtitle}>Check your internet and try again.</Text>
              <Button label="Try again" onPress={retryProfile} />
            </Card>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (checking) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.scroll}>
          <View style={styles.container}>
            <Card tone="structure">
              <Skeleton width="40%" height={32} />
              <Skeleton width="75%" height={18} />
            </Card>
            <Card>
              <Skeleton width="100%" height={48} />
              <Skeleton width="100%" height={48} />
            </Card>
          </View>
        </View>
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
            <View style={styles.headerCard}>
              <Text style={styles.heroBrand}>Hisaab</Text>
              <Text style={styles.heroSubtitle}>
                Split bills with friends. Pay back with UPI.
              </Text>
            </View>

            <Card>
              <Button
                label="Continue with Google"
                variant="primary"
                loading={loadingGoogle}
                disabled={busy}
                onPress={() => void handleGoogle()}
                fullWidth
              />

              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>or</Text>
                <View style={styles.dividerLine} />
              </View>

              {emailStep === 'email' ? (
                <>
                  <TextField
                    label="Email"
                    value={email}
                    onChangeText={(t) => {
                      setEmail(t);
                      if (error) setError(null);
                    }}
                    placeholder="you@example.com"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                    editable={!busy}
                    returnKeyType="done"
                    onSubmitEditing={() => void sendEmailCode(false)}
                    error={error}
                    helper={error ? undefined : 'We will send a 6-digit code. No password needed.'}
                  />

                  <Button
                    label="Send code"
                    variant="secondary"
                    loading={loadingEmail}
                    disabled={busy || !email.trim()}
                    onPress={() => void sendEmailCode(false)}
                    fullWidth
                  />
                </>
              ) : (
                <>
                  <TextField
                    label="6-digit code"
                    value={code}
                    onChangeText={(t) => {
                      setCode(t.replace(/\D/g, '').slice(0, 6));
                      if (error) setError(null);
                    }}
                    placeholder="123456"
                    keyboardType="number-pad"
                    maxLength={6}
                    autoComplete="one-time-code"
                    editable={!busy}
                    returnKeyType="done"
                    onSubmitEditing={() => void verifyCode()}
                    helper={`Sent to ${email.trim().toLowerCase()}`}
                    error={error}
                  />

                  <Button
                    label="Verify code"
                    variant="primary"
                    loading={loadingEmail}
                    disabled={busy || code.length < 6}
                    onPress={() => void verifyCode()}
                    fullWidth
                  />

                  <View style={styles.linkRow}>
                    <Pressable
                      style={styles.linkButton}
                      onPress={() => void sendEmailCode(true)}
                      disabled={busy || cooldown > 0}
                    >
                      <Text style={cooldown > 0 ? styles.linkTextMuted : styles.linkText}>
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
            </Card>

            <Text style={styles.footerNote}>
              For you and your friends. Not on the Play Store or App Store.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
