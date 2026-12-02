import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { fonts, shadow, theme } from "../theme";
import { StickerText } from "./StickerText";

type Props = {
  title: string;
  lead: string;
  action: string;
  showName?: boolean;
  kicker?: string;
  footer: string;
  onFooter: () => void;
  onGoogle?: () => Promise<void>;
  onSubmit: (values: { email: string; password: string; displayName: string }) => Promise<void>;
};

export function AuthScreen({ title, lead, action, showName, kicker, footer, onFooter, onGoogle, onSubmit }: Props) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError("");
    try {
      await onSubmit({ email: email.trim(), password, displayName: displayName.trim() });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not sign you in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.copy}>
        {kicker ? <Text style={styles.kicker}>{kicker}</Text> : null}
        <StickerText size={56} style={styles.title}>{title}</StickerText>
        <Text style={styles.lead}>{lead}</Text>
      </View>
      <View style={styles.form}>
        {showName ? (
          <Field label="Name" value={displayName} onChangeText={setDisplayName} autoCapitalize="words" />
        ) : null}
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry />
        {onGoogle ? (
          <Pressable style={styles.google} onPress={() => void runProvider(onGoogle, setError, setBusy)} disabled={busy}>
            <Text style={styles.googleText}>Continue with Google</Text>
          </Pressable>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable style={styles.button} onPress={() => void submit()} disabled={busy}>
          {busy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.buttonText}>{action}</Text>
          )}
        </Pressable>
        <Pressable onPress={onFooter}>
          <Text style={styles.footer}>{footer}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

async function runProvider(
  action: () => Promise<void>,
  setError: (value: string) => void,
  setBusy: (value: boolean) => void,
) {
  setBusy(true);
  setError("");
  try {
    await action();
  } catch (caught) {
    setError(caught instanceof Error ? caught.message : "Could not sign you in.");
  } finally {
    setBusy(false);
  }
}

function Field(props: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  secureTextEntry?: boolean;
  autoCapitalize?: "none" | "words";
  keyboardType?: "email-address";
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput
        value={props.value}
        onChangeText={props.onChangeText}
        secureTextEntry={props.secureTextEntry}
        autoCapitalize={props.autoCapitalize ?? "none"}
        keyboardType={props.keyboardType}
        autoCorrect={false}
        placeholderTextColor={theme.muted}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.bg,
    paddingHorizontal: 24,
    paddingTop: 72,
    paddingBottom: 36,
    justifyContent: "space-between",
  },
  copy: { gap: 12 },
  kicker: {
    color: theme.primary,
    fontFamily: fonts.heavy,
    letterSpacing: 1.2,
    fontSize: 13,
  },
  title: { marginLeft: -6 },
  lead: {
    color: theme.muted,
    fontFamily: fonts.body,
    fontSize: 18,
    lineHeight: 26,
    maxWidth: 420,
  },
  form: {
    gap: 14,
    backgroundColor: theme.card,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: theme.border,
    ...shadow,
  },
  field: { gap: 6 },
  label: {
    color: theme.muted,
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: 0.4,
  },
  input: {
    color: theme.text,
    fontFamily: fonts.body,
    fontSize: 17,
    backgroundColor: theme.bg,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  button: {
    backgroundColor: theme.primary,
    minHeight: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    color: "#FFFFFF",
    fontFamily: fonts.heavy,
    fontSize: 16,
  },
  footer: {
    color: theme.primary,
    fontFamily: fonts.bold,
    fontSize: 15,
    textAlign: "center",
    paddingVertical: 6,
  },
  error: {
    color: theme.danger,
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  google: {
    borderWidth: 1.5,
    borderColor: theme.border,
    backgroundColor: theme.card,
    borderRadius: 26,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
  },
  googleText: {
    color: theme.text,
    fontFamily: fonts.heavy,
    fontSize: 16,
  },
});
