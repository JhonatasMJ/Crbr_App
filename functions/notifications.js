/**
 * Conteúdo e aparência das notificações de vencimento.
 * Usado pela Cloud Function (index.js) e pelo teste local (scripts/testPush.js).
 */

/**
 * Aparência no Android. Os campos vazios são ignorados.
 * - smallIcon: nome do ícone empacotado no app pelo plugin (`smallIcons` no
 *   app.config.js). Sem ele, o Android usa o ícone padrão do OneSignal.
 * - largeIcon / bigPicture: URL pública de imagem (ex.: Firebase Storage).
 * - accentColor: cor ARGB do ícone/título, ex.: "FF1E88E5".
 */
const APPEARANCE = {
  smallIcon: "",
  largeIcon:
    "https://firebasestorage.googleapis.com/v0/b/investimento-a36df.firebasestorage.app/o/public%2Fnotification_icon.png?alt=media&token=c757f99c-d586-4ddc-b326-701937af8bac",
  bigPicture: "",
  // Dourado da logo (#F6AC09).
  accentColor: "FFF6AC09",
};

/**
 * "cota reserva" → "Reserva"; "CDB 12 meses" → "CDB 12 Meses" (mesma regra
 * do capitalizeWords do app). Tira o "cota" do início para o título não
 * ficar "Sua cota Cota Reserva".
 */
function formatQuotaName(raw) {
  return String(raw ?? "")
    .trim()
    .replace(/^cota\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

const quota = (name) => (name ? `Sua cota ${name}` : "Sua cota");

/**
 * Cada tipo de aviso tem seu próprio campo de controle no investimento, para
 * que cada um seja enviado uma única vez.
 */
const NOTIFICATION_TYPES = {
  dueInWeek: {
    type: "investment-due-in-week",
    flag: "dueInWeekNotifiedAt",
    title: (name) => `${quota(name)} vence em 7 dias!`,
    body: () => "Que tal já ir pensando: resgatar ou reinvestir?",
  },
  dueTomorrow: {
    type: "investment-due-tomorrow",
    flag: "dueTomorrowNotifiedAt",
    title: (name) => `${quota(name)} vence amanhã!`,
    body: () => "Já dá para planejar: resgatar ou reinvestir?",
  },
  matured: {
    type: "investment-maturity",
    flag: "maturityNotifiedAt",
    title: (name) => `${quota(name)} venceu hoje!`,
    body: () => "Chegou a hora de resgatar ou reinvestir.",
  },
};

/** Monta o corpo da requisição para a API do OneSignal. */
function buildOneSignalPayload({ appId, uid, notification, name, investmentId }) {
  const quotaName = formatQuotaName(name);
  const title = notification.title(quotaName);
  const body = notification.body(quotaName);

  const payload = {
    app_id: appId,
    target_channel: "push",
    include_aliases: { external_id: [uid] },
    // A API exige "en"; "pt" é usado em aparelhos em português.
    headings: { en: title, pt: title },
    contents: { en: body, pt: body },
    data: { investmentId, type: notification.type },
  };

  if (APPEARANCE.smallIcon) payload.small_icon = APPEARANCE.smallIcon;
  if (APPEARANCE.largeIcon) payload.large_icon = APPEARANCE.largeIcon;
  if (APPEARANCE.bigPicture) payload.big_picture = APPEARANCE.bigPicture;
  if (APPEARANCE.accentColor) payload.android_accent_color = APPEARANCE.accentColor;

  return payload;
}

module.exports = { NOTIFICATION_TYPES, buildOneSignalPayload };
