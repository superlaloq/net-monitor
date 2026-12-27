const content = document.querySelector("#content");
const title = document.querySelector("#viewTitle");
const scanButton = document.querySelector("#scanButton");
const toast = document.querySelector("#toast");

const titles = {
  welcome: "Bienvenida",
  status: "Comprobar estado",
  logs: "Logs del sistema",
  traffic: "Tráfico actual",
  ips: "IP conectadas",
  history: "Histórico mensual",
  help: "Ayuda",
};

// Convierte valores acumulados del sistema en una unidad legible para el usuario.
const formatBytes = (bytes) => {
  if (!bytes) return "0 B/s";
  if (bytes < 1024) return `${bytes} B/s`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB/s`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB/s`;
};

const showToast = (message) => {
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2200);
};

async function api(path, options) {
  const response = await fetch(path, options);
  if (!response.ok) throw new Error(`Error ${response.status}`);
  return response.json();
}

function renderWelcome(status) {
  content.innerHTML = `
    <article class="card hero">
      <div class="hero-inner">
        <span class="badge ${status?.suspicious ? "critical" : "good"}">
          ${status?.suspicious ? "Alarma activa" : "Red bajo observación"}
        </span>
        <h2>Observa el pulso de tu red</h2>
        <p>Net Monitor compara IP conocidas, velocidad de transferencia y actividad histórica para detectar comportamientos anómalos.</p>
        <button class="primary-button" id="welcomeScan">Ejecutar primer escaneo</button>
      </div>
    </article>`;
  document.querySelector("#welcomeScan").addEventListener("click", () => scan());
}

function renderStatus(status) {
  const unknownCount = status.unknownIps?.length || 0;
  content.innerHTML = `
    <div class="grid grid-kpis">
      <article class="card"><div class="kpi-label">Estado del sensor</div><div class="kpi-value"><span class="status-dot ${status.suspicious ? "critical" : ""}"></span>${status.suspicious ? "Alarma" : "Normal"}</div></article>
      <article class="card"><div class="kpi-label">IP detectadas</div><div class="kpi-value">${status.ips?.length || 0}</div></article>
      <article class="card"><div class="kpi-label">IP desconocidas</div><div class="kpi-value">${unknownCount}</div></article>
      <article class="card"><div class="kpi-label">Uso respecto al umbral</div><div class="kpi-value">${Math.round(status.ratio * 100)}%</div></article>
    </div>
    <div class="grid" style="grid-template-columns: 1fr 1fr; margin-top:16px">
      <article class="card"><h3>Interfaces</h3>${status.interfaces?.length ? status.interfaces.map(i => `<p>${i.name}: <strong>${i.address}</strong></p>`).join("") : '<p class="empty">No se encontraron interfaces.</p>'}</article>
      <article class="card"><h3>Alertas</h3>${status.alerts?.length ? status.alerts.map(a => `<p><span class="status-dot ${a.severity}"></span><strong>${a.title}</strong><br><small>${a.detail}</small></p>`).join("") : '<p class="empty">Sin alertas activas.</p>'}</article>
    </div>`;
}

function renderLogs(logs) {
  content.innerHTML = `<article class="card"><h3>Eventos recientes</h3><div class="table-wrap"><table><thead><tr><th>Hora</th><th>Tipo</th><th>Severidad</th><th>Mensaje</th></tr></thead><tbody>${logs.length ? logs.map(log => `<tr><td>${new Date(log.at).toLocaleString("es-ES")}</td><td>${log.type}</td><td><span class="badge ${log.severity === "critical" ? "critical" : log.severity === "warning" ? "warning" : "good"}">${log.severity}</span></td><td>${log.message}</td></tr>`).join("") : '<tr><td colspan="4" class="empty">Aún no hay eventos.</td></tr>'}</tbody></table></div></article>`;
}

function renderTraffic(status) {
  const rx = status.traffic?.rxPerSecond || 0;
  const tx = status.traffic?.txPerSecond || 0;
  const ipTraffic = status.ipTraffic || [];
  const largest = Math.max(...ipTraffic.map((item) => item.rxPerSecond + item.txPerSecond), 1);

  const ipRows = ipTraffic.length
    ? ipTraffic.map((item) => {
        const total = item.rxPerSecond + item.txPerSecond;
        const width = Math.max(2, Math.round((total / largest) * 100));
        const rxWidth = total ? Math.round((item.rxPerSecond / total) * width) : 0;
        const txWidth = Math.max(0, width - rxWidth);
        return `
          <div class="ip-load-row">
            <div class="ip-load-label"><strong>${item.ip}</strong><span>${item.state}</span></div>
            <div class="ip-load-track" title="Carga estimada: ${formatBytes(total)}">
              <span class="ip-load-rx" style="width:${rxWidth}%"></span>
              <span class="ip-load-tx" style="width:${txWidth}%"></span>
            </div>
            <div class="ip-load-values"><span class="download">↓ ${formatBytes(item.rxPerSecond)}</span><span class="upload">↑ ${formatBytes(item.txPerSecond)}</span></div>
          </div>`;
      }).join("")
    : '<p class="empty">No hay IP remotas visibles en esta captura.</p>';

  content.innerHTML = `
    <div class="grid grid-kpis">
      <article class="card"><div class="kpi-label">Descarga actual</div><div class="kpi-value">${formatBytes(rx)}</div></article>
      <article class="card"><div class="kpi-label">Subida actual</div><div class="kpi-value">${formatBytes(tx)}</div></article>
      <article class="card"><div class="kpi-label">Umbral humano</div><div class="kpi-value">${formatBytes(status.threshold)}</div></article>
      <article class="card"><div class="kpi-label">Velocidad relativa</div><div class="kpi-value">${Math.round(status.ratio * 100)}%</div></article>
    </div>
    <div class="traffic-layout" style="margin-top:16px">
      <article class="card ip-load-card">
        <div class="card-heading"><div><h3>Carga por IP</h3><p>La versión actual reparte el tráfico agregado entre las IP remotas visibles. Las barras son una estimación clara, no una medición certificada por dispositivo.</p></div><span class="badge warning">Estimación</span></div>
        <div class="ip-load-list">${ipRows}</div>
      </article>
      <article class="card"><h3>Velocidad comparada</h3><div class="chart"><div class="bar" style="height:${Math.min(100, status.ratio * 50)}%"><span>Actual</span></div><div class="bar" style="height:${Math.min(100, status.baselineRx / status.threshold * 100)}%; background:#9ca8c5"><span>Histórico</span></div></div></article>
    </div>`;
}

function renderIps(status) {
  const ips = status.ips || [];
  content.innerHTML = `<article class="card"><h3>Dispositivos observados</h3><div class="table-wrap"><table><thead><tr><th>Dirección IP</th><th>MAC</th><th>Interfaz</th><th>Estado</th><th>Clasificación</th></tr></thead><tbody>${ips.length ? ips.map(ip => { const unknown = status.unknownIps?.some(item => item.ip === ip.ip); return `<tr><td><strong>${ip.ip}</strong></td><td>${ip.mac || "—"}</td><td>${ip.interface}</td><td>${ip.state}</td><td><span class="badge ${unknown ? "warning" : "good"}">${unknown ? "En observación" : "Conocida"}</span></td></tr>`; }).join("") : '<tr><td colspan="5" class="empty">No se detectaron IP activas. Escanea de nuevo.</td></tr>'}</tbody></table></div></article>`;
}

function renderHistory(history) {
  const values = history.slice(-12);
  const max = Math.max(...values.flatMap(v => [v.uniqueIps, v.averageRx / 1024 / 1024]), 1);
  content.innerHTML = `<article class="card"><h3>Usuarios únicos por mes</h3>${values.length ? `<div class="chart">${values.map(v => `<div class="bar" title="${v.uniqueIps} IP" style="height:${Math.max(8, v.uniqueIps / max * 100)}%"><span>${v.month.slice(5)}</span></div>`).join("")}</div>` : '<p class="empty">El histórico comienza después del primer escaneo mensual.</p>'}</article>`;
}

function renderHelp() {
  content.innerHTML = `
    <div class="grid help-grid">
      <article class="card"><h3>Interfaces de red</h3><p>Miden qué adaptadores tiene el equipo y qué dirección IPv4 usa cada uno. Las IP propias se consideran conocidas.</p></article>
      <article class="card"><h3>IP detectadas</h3><p>Proceden de <code>ip neigh</code> y <code>ss</code>. Una IP desconocida queda en observación hasta que también cumpla el criterio de volumen.</p></article>
      <article class="card"><h3>Tráfico recibido y enviado</h3><p>Se leen los contadores acumulados de <code>/proc/net/dev</code>. La aplicación calcula la diferencia desde la captura anterior y la convierte en bytes por segundo.</p></article>
      <article class="card"><h3>Carga por IP</h3><p>Esta fase reparte el tráfico agregado entre las IP remotas visibles. Las barras son una estimación clara, no una medición certificada por dispositivo.</p></article>
      <article class="card"><h3>Umbral de 4 MiB/s</h3><p>Es una referencia básica fija de esta fase. Si una IP desconocida coincide con velocidad superior al umbral, el estado pasa a crítico.</p></article>
      <article class="card"><h3>Histórico mensual</h3><p>Se guarda el máximo de IP únicas y tráfico observado durante el mes. La referencia muestra la media de hasta tres meses previos; antes usa 1 MiB/s.</p></article>
      <article class="card"><h3>Cómo se decide</h3><p>Primero se clasifican las IP. Después se suma entrada y salida. Solo si hay IP desconocida y el volumen supera el límite se activa la alarma.</p></article>
      <article class="card"><h3>Qué no significa</h3><p>Una IP desconocida o un pico no demuestra por sí solo que exista una intrusión. Esta herramienta es una primera capa local, no reemplaza firewalls ni IDS.</p></article>
      <article class="card"><h3>Alcance autorizado</h3><p>El análisis básico está completo. Nuevas capas estadísticas, aprendizaje automático o fuentes externas requieren una fase posterior autorizada.</p></article>
    </div>`;
}

async function loadView(view) {
  title.textContent = titles[view];
  if (view === "welcome") {
    try { renderWelcome(await api("/api/status")); } catch { renderWelcome(null); }
    return;
  }
  if (view === "help") {
    renderHelp();
    return;
  }
  try {
    if (view === "logs") return renderLogs(await api("/api/logs"));
    if (view === "history") return renderHistory(await api("/api/history"));
    const status = await api("/api/status");
    if (view === "status") renderStatus(status);
    if (view === "traffic") renderTraffic(status);
    if (view === "ips") renderIps(status);
  } catch (error) {
    content.innerHTML = `<article class="card"><h3>Error de conexión</h3><p class="empty">${error.message}</p></article>`;
  }
}

async function scan() {
  scanButton.disabled = true;
  scanButton.textContent = "Escaneando…";
  try {
    await api("/api/scan", { method: "POST" });
    showToast("Escaneo completado");
    const active = document.querySelector(".nav-item.active")?.dataset.view || "welcome";
    await loadView(active);
  } catch (error) {
    showToast(error.message);
  } finally {
    scanButton.disabled = false;
    scanButton.innerHTML = "<span>↻</span> Ejecutar escaneo";
  }
}

document.querySelectorAll(".nav-item").forEach(button => button.addEventListener("click", () => {
  document.querySelectorAll(".nav-item").forEach(item => item.classList.remove("active"));
  button.classList.add("active");
  loadView(button.dataset.view);
}));

document.querySelector("#themeToggle").addEventListener("click", () => {
  document.body.classList.toggle("dark");
  localStorage.setItem("net-monitor-theme", document.body.classList.contains("dark") ? "dark" : "light");
});

if (localStorage.getItem("net-monitor-theme") === "dark") document.body.classList.add("dark");
scanButton.addEventListener("click", scan);
setInterval(() => {
  const active = document.querySelector(".nav-item.active")?.dataset.view;
  if (active && active !== "welcome" && active !== "logs" && active !== "history") loadView(active);
}, 5000);

loadView("welcome");
