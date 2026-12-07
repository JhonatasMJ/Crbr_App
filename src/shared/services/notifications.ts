import Constants from "expo-constants";
import { router } from "expo-router";
import { Platform } from "react-native";
import {
  LogLevel,
  type NotificationClickEvent,
  OneSignal,
} from "react-native-onesignal";

/** Tipos enviados pela Cloud Function em `data.type`. */
type InvestmentNotificationType =
  | "investment-due-tomorrow"
  | "investment-maturity";

type InvestmentNotificationData = {
  type?: InvestmentNotificationType;
  investmentId?: string;
};

let initialized = false;

function isSupported(): boolean {
  return Platform.OS === "ios" || Platform.OS === "android";
}

/**
 * Inicializa o SDK do OneSignal (uma vez) e trata o toque na notificação,
 * abrindo o investimento correspondente.
 */
export function initPushNotifications(): void {
  if (initialized || !isSupported()) return;

  const appId = Constants.expoConfig?.extra?.oneSignalAppId as
    | string
    | undefined;
  if (!appId) {
    console.warn("EXPO_PUBLIC_ONESIGNAL_APP_ID não configurado.");
    return;
  }

  try {
    if (__DEV__) OneSignal.Debug.setLogLevel(LogLevel.Warn);
    OneSignal.initialize(appId);

    OneSignal.Notifications.addEventListener("click", (event: NotificationClickEvent) => {
      const data = (event.notification.additionalData ??
        {}) as InvestmentNotificationData;
      if (data.investmentId) {
        router.push({
          pathname: "/(drawer)/manage-investment",
          params: { investmentId: data.investmentId },
        });
      }
    });

    initialized = true;
  } catch (error) {
    // Ex.: Expo Go, que não tem o módulo nativo do OneSignal.
    console.error("Erro ao inicializar o OneSignal", error);
  }
}

/**
 * Vincula este dispositivo ao usuário (external_id = uid do Firebase) e pede
 * permissão de notificação. A Cloud Function envia os pushes por external_id.
 */
export async function registerForPushNotificationsAsync(
  uid: string,
): Promise<void> {
  if (!initialized) return;
  try {
    OneSignal.login(uid);
    if (!(await OneSignal.Notifications.getPermissionAsync())) {
      await OneSignal.Notifications.requestPermission(true);
    }
  } catch (error) {
    console.error("Erro ao registrar push notifications", error);
  }
}

/** Desvincula o dispositivo do usuário (logout) para parar de receber pushes. */
export async function unregisterPushNotificationsAsync(
  _uid?: string,
): Promise<void> {
  if (!initialized) return;
  try {
    OneSignal.logout();
  } catch (error) {
    console.error("Erro ao remover vínculo do OneSignal", error);
  }
}
