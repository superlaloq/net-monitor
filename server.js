// Servidor HTTP de Net Monitor. Express sirve la interfaz estática y las API locales.
const express = require("express");
require("dotenv").config();
const monitor = require("./src/services/monitor");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static("public"));

// Estado completo: combina salud, tráfico, IP e histórico para el dashboard.
app.get("/health", async (_req, res) => {
  try {
    const status = await monitor.getStatus();
    res.json({ status: status.healthy ? "ok" : "degraded", ...status });
  } catch (error) {
    res.status(500).json({ status: "error", message: error.message });
  }
});

app.get("/api/status", async (_req, res) => {
  try {
    res.json(await monitor.getStatus());
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/traffic", async (_req, res) => {
  try {
    const status = await monitor.getStatus();
    res.json({ traffic: status.traffic, threshold: status.threshold, ratio: status.ratio });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/ips", async (_req, res) => {
  try {
    res.json(await monitor.getStatus());
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Lectura pura: no modifica los datos registrados.
app.get("/api/logs", (_req, res) => res.json(monitor.getLogs()));
app.get("/api/history", (_req, res) => res.json(monitor.getHistory()));

// Escaneo manual explícito: genera una captura y deja constancia del evento.
app.post("/api/scan", async (_req, res) => {
  try {
    const status = await monitor.getStatus();
    monitor.appendEvent({
      type: "manual-scan",
      severity: status.suspicious ? "critical" : "info",
      message: `Escaneo manual: ${status.ips.length} IP(s) detectada(s)`,
    });
    res.json(status);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Chrome puede solicitar este descriptor automáticamente al abrir DevTools.
app.get("/.well-known/appspecific/com.chrome.devtools.json", (_req, res) => res.json({}));

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Servidor ejecutándose en http://localhost:${PORT}`);
});
