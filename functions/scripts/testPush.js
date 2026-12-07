/**
 * Envia um push de teste para UM usuário, com o mesmo conteúdo da Cloud
 * Function. Não lê nem altera o banco: serve só para ver a notificação.
 *
 * Uso (a partir da pasta functions/):
 *   node scripts/testPush.js <uid> [semana|amanha|venceu] [--investment <id>] [--name "Nome"]
 *
 * Exemplos:
 *   node scripts/testPush.js abc123 amanha
 *   node scripts/testPush.js abc123 venceu --investment -Nx123 --name "cota reserva"
 *
 * Credenciais:
 *   ONESIGNAL_APP_ID vem de functions/.env.
 *   ONESIGNAL_REST_API_KEY vem da variável de ambiente ou, se ausente, do
 *   Secret Manager via `firebase functions:secrets:access`.
 */
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");
const { NOTIFICATION_TYPES, buildOneSignalPayload } = require("../notifications");

const ONESIGNAL_URL = "https://api.onesignal.com/notifications?c=push";

const TYPES = {
  semana: NOTIFICATION_TYPES.dueInWeek,
  amanha: NOTIFICATION_TYPES.dueTomorrow,
  venceu: NOTIFICATION_TYPES.matured,
};

function loadDotEnv() {
  const file = path.join(__dirname, "..", ".env");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
}

function parseArgs(argv) {
  const args = { uid: null, kind: "amanha", investment: "teste", name: "Reserva" };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--investment") args.investment = argv[++i];
    else if (a === "--name") args.name = argv[++i];
    else positional.push(a);
  }
  [args.uid, args.kind = args.kind] = positional;
  return args;
}

function getRestApiKey() {
  if (process.env.ONESIGNAL_REST_API_KEY) return process.env.ONESIGNAL_REST_API_KEY;
  return execSync("firebase functions:secrets:access ONESIGNAL_REST_API_KEY", {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
}

async function main() {
  loadDotEnv();
  const args = parseArgs(process.argv.slice(2));
  const notification = TYPES[args.kind];

  if (!args.uid || !notification) {
    console.error('Uso: node scripts/testPush.js <uid> [semana|amanha|venceu] [--investment <id>] [--name "Nome"]');
    process.exit(1);
  }

  const appId = process.env.ONESIGNAL_APP_ID;
  if (!appId) {
    console.error("ONESIGNAL_APP_ID não encontrado em functions/.env.");
    process.exit(1);
  }

  const payload = buildOneSignalPayload({
    appId,
    uid: args.uid,
    notification,
    name: args.name,
    investmentId: args.investment,
  });

  console.log("Enviando:", payload.headings.pt, "—", payload.contents.pt);

  const response = await fetch(ONESIGNAL_URL, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Key ${getRestApiKey()}`,
    },
    body: JSON.stringify(payload),
  });

  const result = await response.json().catch(() => ({}));
  console.log(`HTTP ${response.status}`, result);
  if (!response.ok || result.errors) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
