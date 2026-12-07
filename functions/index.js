const { onSchedule } = require("firebase-functions/v2/scheduler");
const { defineSecret, defineString } = require("firebase-functions/params");
const { logger } = require("firebase-functions");
const { initializeApp } = require("firebase-admin/app");
const { getDatabase } = require("firebase-admin/database");
const { NOTIFICATION_TYPES, buildOneSignalPayload } = require("./notifications");

initializeApp();

/** App ID do OneSignal (não é segredo): definido em functions/.env. */
const ONESIGNAL_APP_ID = defineString("ONESIGNAL_APP_ID");
/** REST API Key do OneSignal: `firebase functions:secrets:set ONESIGNAL_REST_API_KEY`. */
const ONESIGNAL_REST_API_KEY = defineSecret("ONESIGNAL_REST_API_KEY");

const ONESIGNAL_URL = "https://api.onesignal.com/notifications?c=push";
const TIME_ZONE = "America/Sao_Paulo";
const ACTIVE_STATUS = "ativo";
const SEND_CONCURRENCY = 10;

function todayInSaoPaulo() {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const get = (type) => Number(parts.find((p) => p.type === type)?.value);
  return { day: get("day"), month: get("month"), year: get("year") };
}

function addDays({ day, month, year }, amount) {
  const date = new Date(Date.UTC(year, month - 1, day + amount));
  return {
    day: date.getUTCDate(),
    month: date.getUTCMonth() + 1,
    year: date.getUTCFullYear(),
  };
}

/** `endDate` é salvo como "dd/MM/yyyy" (ver src/shared/utils/investmentDates.ts). */
function parseBrDate(value) {
  const [day, month, year] = String(value).split("/").map(Number);
  if (!day || !month || !year) return null;
  return { day, month, year };
}

function toComparable({ day, month, year }) {
  return year * 10000 + month * 100 + day;
}

/** Decide qual aviso (se algum) um investimento deve receber hoje. */
function pickNotification(investment, today) {
  const status = String(investment.status ?? "").trim().toLowerCase();
  if (status !== ACTIVE_STATUS) return null;

  const endDate = parseBrDate(investment.endDate);
  if (!endDate) return null;

  const end = toComparable(endDate);

  let notification = null;
  if (end <= toComparable(today)) {
    notification = NOTIFICATION_TYPES.matured;
  } else if (end === toComparable(addDays(today, 1))) {
    notification = NOTIFICATION_TYPES.dueTomorrow;
  } else if (end === toComparable(addDays(today, 7))) {
    notification = NOTIFICATION_TYPES.dueInWeek;
  }

  return notification && !investment[notification.flag] ? notification : null;
}

/** Envia um push para todos os dispositivos do usuário (external_id = uid). */
async function sendOneSignalPush({ uid, notification, name, investmentId }) {
  const response = await fetch(ONESIGNAL_URL, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Key ${ONESIGNAL_REST_API_KEY.value()}`,
    },
    body: JSON.stringify(
      buildOneSignalPayload({
        appId: ONESIGNAL_APP_ID.value(),
        uid,
        notification,
        name,
        investmentId,
      }),
    ),
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    logger.error("Falha ao enviar push pelo OneSignal", {
      uid,
      status: response.status,
      result,
    });
    return false;
  }

  if (result.errors) {
    // Ex.: usuário sem dispositivo inscrito. Não é falha de envio.
    logger.warn("OneSignal retornou avisos", { uid, errors: result.errors });
  }

  return true;
}

/**
 * Roda 1x/dia e envia três tipos de aviso para investimentos ativos:
 * - 7 dias antes do vencimento (`dueInWeekNotifiedAt`);
 * - 1 dia antes do vencimento (`dueTomorrowNotifiedAt`);
 * - no dia do vencimento ou depois (`maturityNotifiedAt`).
 */
exports.checkInvestmentMaturities = onSchedule(
  {
    schedule: "0 9 * * *",
    timeZone: TIME_ZONE,
    region: "southamerica-east1",
    secrets: [ONESIGNAL_REST_API_KEY],
  },
  async () => {
    const db = getDatabase();
    const usersSnap = await db.ref("users").get();
    if (!usersSnap.exists()) {
      logger.info("Nenhum usuário encontrado.");
      return;
    }

    const today = todayInSaoPaulo();
    const pending = [];

    usersSnap.forEach((userSnap) => {
      const uid = userSnap.key;
      userSnap.child("investments").forEach((invSnap) => {
        const investment = invSnap.val();
        if (!investment) return;

        const notification = pickNotification(investment, today);
        if (!notification) return;

        const investmentId = invSnap.key;
        const name = investment.investmentName || investment.name || "";

        pending.push({
          uid,
          notification,
          name,
          investmentId,
          flagPath: `users/${uid}/investments/${investmentId}/${notification.flag}`,
        });
      });
    });

    if (pending.length === 0) {
      logger.info("Nenhum aviso de vencimento para enviar hoje.");
      return;
    }

    logger.info(`Enviando ${pending.length} aviso(s) de vencimento.`);

    const updates = {};
    for (let i = 0; i < pending.length; i += SEND_CONCURRENCY) {
      const chunk = pending.slice(i, i + SEND_CONCURRENCY);
      const results = await Promise.all(chunk.map(sendOneSignalPush));
      chunk.forEach((item, index) => {
        // Só marca como notificado se o envio deu certo, para tentar de novo amanhã.
        if (results[index]) updates[item.flagPath] = Date.now();
      });
    }

    if (Object.keys(updates).length > 0) {
      await db.ref().update(updates);
    }
  },
);
