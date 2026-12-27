// Capas de datos de Net Monitor:
// 1. Captura interfaces, vecinos, conexiones y contadores del kernel.
// 2. Guarda resúmenes mensuales y eventos locales.
// 3. Compara IP desconocidas con el umbral básico fijo de esta fase.
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFile } = require("child_process");

// Todos los datos persistentes quedan dentro del proyecto.
const DATA_DIR = path.join(__dirname, "..", "..", "data");
const HISTORY_FILE = path.join(DATA_DIR, "history.json");
const LOG_FILE = path.join(DATA_DIR, "events.json");

fs.mkdirSync(DATA_DIR, { recursive: true });

// Lectura tolerante: un archivo ausente o dañinado no detiene el monitor.
const readJson = (file, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
};

const writeJson = (file, value) => {
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
};

// Ejecuta utilidades Linux con un límite corto para evitar bloqueos.
const run = (command, args = []) => new Promise((resolve, reject) => {
  execFile(command, args, { timeout: 4000 }, (error, stdout) => {
    if (error) reject(error);
    else resolve(stdout);
  });
});

// El historial de confianza inicial contiene localhost y las IP propias.
const knownIps = new Set(["127.0.0.1", "::1"]);
let previousNetwork = null;
let previousAt = Date.now();

// Identificador anual mensual usado para conservar hasta 24 resúmenes.
function monthKey(date = new Date()) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function appendEvent(event) {
  const events = readJson(LOG_FILE, []);
  events.unshift({ id: Date.now(), at: new Date().toISOString(), ...event });
  writeJson(LOG_FILE, events.slice(0, 500));
}

async function getNetworkInterfaces() {
  const interfaces = os.networkInterfaces();
  const result = [];
  for (const [name, addresses] of Object.entries(interfaces)) {
    for (const address of addresses || []) {
      if (address.family === "IPv4") {
        result.push({ name, address: address.address, internal: address.internal });
        if (!address.internal) knownIps.add(address.address);
      }
    }
  }
  return result;
}

// ip neigh identifica vecinos visibles; ss aporta conexiones activas.
async function getConnectedIps() {
  const found = new Map();
  try {
    const arp = await run("ip", ["neigh"]);
    for (const line of arp.split("\n")) {
      const match = line.match(/^([\d.]+)\s+dev\s+(\S+).*\b(lladdr\s+([\w:]+)|FAILED|STALE|REACHABLE)/);
      if (!match) continue;
      found.set(match[1], {
        ip: match[1],
        mac: match[4] || null,
        interface: match[2],
        state: line.includes("REACHABLE") ? "reachable" : line.includes("STALE") ? "stale" : "unknown",
      });
    }
  } catch {
    // Sin permisos o sin ip neigh, el resto del monitor sigue disponible.
  }

  try {
    const ss = await run("ss", ["-Hntu"]);
    for (const line of ss.split("\n")) {
      const candidates = [...line.matchAll(/(?:^|\s)(\d{1,3}(?:\.\d{1,3}){3}|\[?[a-fA-F0-9:*]+\]?):\d+/g)];
      for (const candidate of candidates) {
        const ip = candidate[1].replace(/[[\]]/g, "");
        if (!ip.includes(".") || ip.startsWith("127.") || ip.startsWith("0.")) continue;
        if (!found.has(ip)) found.set(ip, { ip, mac: null, interface: "unknown", state: "active" });
      }
    }
  } catch {}

  return [...found.values()];
}

// Lee contadores acumulados del kernel y los transforma en velocidad por segundo.
async function getInterfaceBytes() {
  const content = await fs.promises.readFile("/proc/net/dev", "utf8");
  const now = Date.now();
  const values = {};
  for (const line of content.split("\n").slice(2)) {
    const match = line.trim().match(/^([^:]+):\s*(\d+)\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+(\d+)/);
    if (!match) continue;
    values[match[1]] = { rx: Number(match[2]), tx: Number(match[3]) };
  }

  let totalRx = 0;
  let totalTx = 0;
  for (const [name, value] of Object.entries(values)) {
    if (name === "lo") continue;
    totalRx += value.rx;
    totalTx += value.tx;
  }

  const elapsedSeconds = Math.max((now - previousAt) / 1000, 1);
  const result = previousNetwork
    ? {
        rxPerSecond: Math.max(0, Math.round((totalRx - previousNetwork.rx) / elapsedSeconds)),
        txPerSecond: Math.max(0, Math.round((totalTx - previousNetwork.tx) / elapsedSeconds)),
      }
    : { rxPerSecond: 0, txPerSecond: 0 };

  previousNetwork = { rx: totalRx, tx: totalTx };
  previousAt = now;
  return result;
}

// Conserva el máximo observado por mes para no perder picos de actividad.
function ensureMonthlySnapshot(ips, traffic) {
  const history = readJson(HISTORY_FILE, []);
  const month = monthKey();
  const existing = history.find((item) => item.month === month);
  const snapshot = {
    month,
    uniqueIps: [...new Set(ips.map((ip) => ip.ip))].length,
    averageRx: traffic.rxPerSecond,
    averageTx: traffic.txPerSecond,
    updatedAt: new Date().toISOString(),
  };

  if (existing) {
    existing.uniqueIps = Math.max(existing.uniqueIps, snapshot.uniqueIps);
    existing.averageRx = Math.max(existing.averageRx, snapshot.averageRx);
    existing.averageTx = Math.max(existing.averageTx, snapshot.averageTx);
    existing.updatedAt = snapshot.updatedAt;
  } else {
    history.push(snapshot);
  }
  writeJson(HISTORY_FILE, history.slice(-24));
}

async function getStatus() {
  const interfaces = await getNetworkInterfaces();
  const ips = await getConnectedIps();
  const traffic = await getInterfaceBytes();

  // La versión básica no puede atribuir bytes a una IP mediante /proc/net/dev.
  // Mientras no exista medición por proceso/IP, reparte la carga visible de
  // forma uniforme entre las IP remotas detectadas y lo marca como estimación.
  const visibleIps = ips.filter((ip) => !knownIps.has(ip.ip));
  const ipCount = Math.max(visibleIps.length, 1);
  const ipTraffic = visibleIps.map((ip) => ({
    ip: ip.ip,
    mac: ip.mac,
    interface: ip.interface,
    state: ip.state,
    rxPerSecond: Math.round(traffic.rxPerSecond / ipCount),
    txPerSecond: Math.round(traffic.txPerSecond / ipCount),
    estimated: true,
  })).sort((a, b) => (b.rxPerSecond + b.txPerSecond) - (a.rxPerSecond + a.txPerSecond));

  ensureMonthlySnapshot(ips, traffic);

  const history = readJson(HISTORY_FILE, []);
  const prior = history.filter((item) => item.month !== monthKey()).slice(-3);
  const baselineRx = prior.length
    ? Math.round(prior.reduce((sum, item) => sum + item.averageRx, 0) / prior.length)
    : 1024 * 1024;

  // Una IP desconocida sola no activa alarma: también debe superar el umbral.
  const unknown = ips.filter((item) => !knownIps.has(item.ip));
  const totalRate = traffic.rxPerSecond + traffic.txPerSecond;
  const humanVolumeThreshold = 4 * 1024 * 1024;
  const ratio = humanVolumeThreshold ? totalRate / humanVolumeThreshold : 0;

  const suspicious = unknown.length > 0 && ratio > 1;
  const alerts = [];

  if (suspicious) {
    alerts.push({
      severity: "critical",
      title: "Tráfico anómalo de una IP desconocida",
      detail: `${unknown.length} IP desconocida(s) detectada(s) con velocidad actual por encima del umbral.`,
      at: new Date().toISOString(),
    });
  } else if (unknown.length > 0) {
    alerts.push({
      severity: "warning",
      title: "IP desconocida en observación",
      detail: `${unknown.length} IP desconocida(s) observada(s); el volumen aún está dentro del umbral.`,
      at: new Date().toISOString(),
    });
  }

  if (alerts.length) appendEvent({ type: "scan", severity: alerts[0].severity, message: alerts[0].title });

  return {
    healthy: true,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    interfaces,
    traffic,
    ipTraffic,
    trafficAttribution: "estimated",
    ips,
    unknownIps: unknown,
    threshold: humanVolumeThreshold,
    baselineRx,
    suspicious,
    ratio: Math.round(ratio * 100) / 100,
    alerts,
  };
}

module.exports = {
  getStatus,
  getConnectedIps,
  getLogs: () => readJson(LOG_FILE, []),
  getHistory: () => readJson(HISTORY_FILE, []),
  appendEvent,
};
