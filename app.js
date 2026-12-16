/*
 * Previa del sorteo en vivo.
 *
 * - La hora, la plataforma y el link del live salen de config.json.
 *   Cada 15 s la página vuelve a leerlo y aplica los cambios SIN recargar.
 * - Cada 15 s también compara index.html, styles.css y app.js con los que
 *   había al abrir. Si cambiaron (nuevo deploy en Vercel), recarga sola.
 * - La cuenta atrás usa la hora del servidor (cabecera Date), así no depende
 *   de que el reloj del celular de cada persona esté bien.
 */
(() => {
  const CHECK_EVERY_MS = 15000;
  const WATCHED_FILES = ["./", "styles.css", "app.js"];
  const TZ = "America/Santiago";

  const PLATFORMS = {
    facebook: "Facebook",
    instagram: "Instagram",
    tiktok: "TikTok",
    youtube: "YouTube",
    zoom: "Zoom",
  };

  const $ = (id) => document.getElementById(id);
  const el = {
    body: document.body,
    notice: $("notice"),
    eyebrow: $("eyebrow"),
    title: $("title"),
    when: $("when"),
    unitD: $("unit-d"),
    d: $("d"), h: $("h"), m: $("m"), s: $("s"),
    badge: $("live-badge"),
    link: $("live-link"),
    linkText: $("live-link-text"),
    dot: $("platform-dot"),
    pending: $("pending"),
    pendingTitle: $("pending-title"),
    platforms: $("platforms"),
    meeting: $("meeting"),
    meetingId: $("meeting-id"),
    meetingIdRow: $("meeting-id-row"),
    meetingPass: $("meeting-pass"),
    meetingPassRow: $("meeting-pass-row"),
    share: $("share"),
    toast: $("toast"),
  };

  let config = null;
  let liveAtMs = NaN;
  let clockOffset = 0; // hora del servidor - hora local
  let baseline = null; // huellas de los archivos al abrir
  let reloading = false;

  const now = () => Date.now() + clockOffset;
  const pad = (n) => String(n).padStart(2, "0");

  /* ---------- Huella simple de un texto (FNV-1a) ---------- */
  function hash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(36);
  }

  async function fetchFresh(path) {
    const sep = path.includes("?") ? "&" : "?";
    const res = await fetch(`${path}${sep}_=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return res;
  }

  function syncClock(res, sentAt) {
    const date = res.headers.get("date");
    if (!date) return;
    const server = Date.parse(date);
    if (Number.isNaN(server)) return;
    const local = (sentAt + Date.now()) / 2;
    // La cabecera Date sólo tiene precisión de 1 s; ignorar diferencias pequeñas.
    const diff = server - local;
    clockOffset = Math.abs(diff) > 2000 ? diff : 0;
  }

  /* ---------- Configuración (hora, link) ---------- */
  async function loadConfig() {
    const sentAt = Date.now();
    const res = await fetchFresh("config.json");
    syncClock(res, sentAt);
    const next = await res.json();
    if (JSON.stringify(next) !== JSON.stringify(config)) {
      config = next;
      applyConfig();
    }
  }

  function applyConfig() {
    liveAtMs = Date.parse(config.liveAt);

    if (!Number.isNaN(liveAtMs)) {
      const d = new Date(liveAtMs);
      const day = new Intl.DateTimeFormat("es-CL", {
        timeZone: TZ, weekday: "long", day: "numeric", month: "long",
      }).format(d);
      const time = new Intl.DateTimeFormat("es-CL", {
        timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false,
      }).format(d);
      el.when.textContent = `${day[0].toUpperCase()}${day.slice(1)} · ${time} hrs (hora de Chile)`;
    }

    const key = (config.platform || "").toLowerCase().trim();
    const name = PLATFORMS[key] || "";
    const url = (config.liveUrl || "").trim();

    el.dot.className = `platform-dot ${key}`;
    if (url) {
      el.link.href = url;
      el.link.hidden = false;
      el.pending.hidden = true;
    } else {
      el.link.removeAttribute("href");
      el.link.hidden = true;
      el.pending.hidden = false;
    }
    el.link.dataset.platform = name;
    el.link.dataset.key = key;

    // Si ya se sabe la plataforma, mostrar sólo esa
    el.pendingTitle.textContent = name
      ? `El link de ${name} aparecerá aquí.`
      : "El link del live aparecerá aquí.";
    if (name) {
      el.platforms.innerHTML = "";
      const chip = document.createElement("span");
      chip.className = `chip chip-${key}`;
      chip.textContent = name;
      el.platforms.appendChild(chip);
    }

    // Datos de la reunión (Zoom): ID y código, si están en config.json
    const meetingId = String(config.meetingId || "").trim();
    const passcode = String(config.passcode || "").trim();
    el.meetingId.textContent = meetingId;
    el.meetingIdRow.hidden = !meetingId;
    el.meetingPass.textContent = passcode;
    el.meetingPassRow.hidden = !passcode;
    el.meeting.hidden = !(key === "zoom" && url);

    if (config.notice) {
      el.notice.textContent = config.notice;
      el.notice.hidden = false;
    } else {
      el.notice.hidden = true;
    }

    // Forzar a rehacer los textos (p. ej. si cambió la plataforma)
    el.body.dataset.state = "";
    tick();
  }

  /* ---------- Cuenta atrás ---------- */
  function setState(state) {
    if (el.body.dataset.state === state) return;
    el.body.dataset.state = state;

    const name = el.link.dataset.platform;
    if (state === "live") {
      el.eyebrow.textContent = "¡Comenzó el sorteo!";
      el.title.innerHTML = "Estamos<br>en vivo.";
      el.badge.hidden = false;
      el.linkText.textContent = name ? `Entrar al live en ${name}` : "Entrar al live";
      document.title = "🔴 En vivo · Sorteo rifa solidaria";
    } else if (state === "ended") {
      el.eyebrow.textContent = "Sorteo finalizado";
      el.title.innerHTML = "¡Gracias por<br>ayudar!";
      el.badge.hidden = true;
      el.linkText.textContent = name ? `Ver la grabación en ${name}` : "Ver la grabación";
      // Una reunión de Zoom no queda grabada en el mismo link
      if (el.link.dataset.key === "zoom") { el.link.hidden = true; el.meeting.hidden = true; }
      document.title = "Sorteo finalizado · Rifa solidaria";
    } else {
      el.eyebrow.textContent = "Sorteo en vivo";
      el.title.innerHTML = "Hoy se sortean<br>los 7 premios.";
      el.badge.hidden = true;
      el.linkText.textContent = name ? `Ir al live en ${name}` : "Ir al live";
      document.title = "Sorteo en vivo · Rifa solidaria por Osvaldo Terán";
    }
  }

  function tick() {
    if (!config || Number.isNaN(liveAtMs)) return;

    if (config.ended) { setState("ended"); return; }

    const left = liveAtMs - now();
    if (left <= 0) { setState("live"); return; }

    setState("countdown");

    const total = Math.floor(left / 1000);
    const days = Math.floor(total / 86400);
    el.unitD.hidden = days === 0;
    el.d.textContent = days;
    el.h.textContent = pad(Math.floor((total % 86400) / 3600));
    el.m.textContent = pad(Math.floor((total % 3600) / 60));
    el.s.textContent = pad(total % 60);
  }

  /* ---------- Detectar nuevo deploy ---------- */
  async function fingerprint() {
    const parts = await Promise.all(
      WATCHED_FILES.map((f) => fetchFresh(f).then((r) => r.text()))
    );
    return parts.map(hash).join(".");
  }

  async function checkForUpdate() {
    if (reloading) return;
    const current = await fingerprint();
    if (baseline === null) { baseline = current; return; }
    if (current !== baseline) {
      reloading = true;
      el.toast.hidden = false;
      // Refrescar la caché del navegador para que la recarga traiga lo nuevo
      await Promise.allSettled(
        WATCHED_FILES.map((f) => fetch(f, { cache: "reload" }))
      );
      setTimeout(() => location.reload(), 800);
    }
  }

  /* ---------- Bucle de revisión ---------- */
  let checking = false;
  async function check() {
    if (checking || reloading) return;
    checking = true;
    try {
      await Promise.allSettled([loadConfig(), checkForUpdate()]);
    } finally {
      checking = false;
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") check();
  });
  window.addEventListener("online", check);

  /* ---------- Compartir ---------- */
  el.share.addEventListener("click", async () => {
    const data = { title: document.title, text: "Hoy es el sorteo de la rifa por Osvaldo Terán. ¡Acompáñanos en vivo!", url: location.href };
    try {
      if (navigator.share) await navigator.share(data);
      else {
        await navigator.clipboard.writeText(location.href);
        el.share.textContent = "¡Link copiado!";
        setTimeout(() => (el.share.textContent = "Compartir esta página"), 2000);
      }
    } catch { /* cancelado */ }
  });

  /* ---------- Formulario "Quiero sumarme" (mismo que la rifa) ---------- */
  const PRICE = 2000;
  const PHONE = "56944860633";
  const quantity = $("quantity");
  const minus = $("quantity-minus");
  const plus = $("quantity-plus");
  const amount = $("total-amount");
  const formError = $("form-error");
  const fmt = new Intl.NumberFormat("es-CL");
  const formatCLP = (value) => "$" + fmt.format(value);
  const validQuantity = (value) => {
    const n = Number(value);
    return value.trim() !== "" && Number.isInteger(n) && n >= 1 && n <= 1000;
  };

  function updateQuantity() {
    const valid = validQuantity(quantity.value);
    const n = Number(quantity.value);
    amount.textContent = valid ? formatCLP(n * PRICE) : "—";
    minus.disabled = !valid || n <= 1;
    plus.disabled = !valid || n >= 1000;
    $("quantity-plural").textContent = n === 1 ? "" : "s";
    $("ticket-count").textContent = valid ? `${fmt.format(n)} ${n === 1 ? "número" : "números"}` : "—";
    quantity.setCustomValidity(valid ? "" : "Ingresa una cantidad entera entre 1 y 1.000.");
    if (valid) formError.textContent = "";
    document.querySelectorAll(".quick-picks button").forEach((b) =>
      b.setAttribute("aria-pressed", String(valid && Number(b.dataset.qty) === n))
    );
  }

  quantity.addEventListener("input", updateQuantity);
  quantity.addEventListener("change", updateQuantity);
  minus.addEventListener("click", () => {
    if (validQuantity(quantity.value) && Number(quantity.value) > 1) { quantity.value = Number(quantity.value) - 1; updateQuantity(); }
  });
  plus.addEventListener("click", () => {
    if (validQuantity(quantity.value) && Number(quantity.value) < 1000) { quantity.value = Number(quantity.value) + 1; updateQuantity(); }
  });
  document.querySelectorAll(".quick-picks button").forEach((b) =>
    b.addEventListener("click", () => { quantity.value = b.dataset.qty; updateQuantity(); })
  );

  $("participation-form").addEventListener("submit", (event) => {
    event.preventDefault();
    // Si ya empezó el live (o terminó), no se aceptan más pedidos
    if (el.body.dataset.state !== "countdown") return;
    if (!event.currentTarget.reportValidity()) return;
    const n = Number(quantity.value);
    const name = $("participant-name").value.trim();
    const preferred = $("preferred-numbers").value.trim();
    const message = [
      `¡Hola! ${name ? "Soy " + name + ". " : ""}Quiero apoyar la rifa a beneficio de la operación de Osvaldo Terán.`,
      `Me gustaría participar con ${n} ${n === 1 ? "número" : "números"} (${formatCLP(n * PRICE)} en total).`,
      preferred ? `Si están disponibles, prefiero estos números: ${preferred}.` : "",
      "¿Me confirman la disponibilidad y cómo puedo realizar el pago? ¡Muchas gracias!",
    ].filter(Boolean).join("\n\n");
    const link = document.createElement("a");
    link.href = `https://wa.me/${PHONE}?text=${encodeURIComponent(message)}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    document.body.appendChild(link);
    link.click();
    link.remove();
  });

  updateQuantity();

  check();
  setInterval(check, CHECK_EVERY_MS);
  setInterval(tick, 250);
})();
