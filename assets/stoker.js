window.MINI_APP_API_BASE = "https://193.168.46.133";
;
const $ = (id) => document.getElementById(id);
const form = $("form");
const telegram = window.Telegram?.WebApp;
const initData = telegram?.initData || "";
const teamStartToken = /^jointeam_([0-9a-f]{32})$/.exec(new URLSearchParams(initData).get("start_param") || "")?.[1];
const isTelegram = Boolean(initData);
const MINI_APP_LINK = "https://t.me/Stoker_tg_bot/app?startapp=test&mode=fullscreen";
const primaryApiBase = window.MINI_APP_API_BASE || "";
let fallbackApiBase = window.MINI_APP_API_FALLBACK || "";
let activeApiBase = primaryApiBase;
let step = 0;
const registrationBackPages = [];
let seasonSelected = false;
let media = null;
let mediaUrl = null;
let mediaCheckId = 0;
let checkingVideo = false;
let submitting = false;
let editing = false;
let removeSavedMedia = false;
const previewMode = !isTelegram;
let resortGroups = [{name: "Красная Поляна", all: "any",
  zones: {polyana: "КП", rosa: "Роза Хутор", alpika: "Альпика", laura: "Лаура"}}];

function apiUrl(route, base = activeApiBase) {
  return base ? new URL("api/" + route, base.replace(/\/+$/, "") + "/") : "api/" + route;
}

function needsNgrokHeader(url) {
  const host = new URL(url, location.href).hostname;
  return /\.ngrok-free\.(?:app|dev)$|\.ngrok\.app$/.test(host);
}

function apiHeaders(url, headers = {}) {
  return needsNgrokHeader(url) ? {"ngrok-skip-browser-warning": "1", ...headers} : headers;
}

const todayISO = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow" }).format(new Date());
const seasonYear = Number(todayISO.slice(0, 4)) + Number(todayISO.slice(5) > "05-31");
let settings = { today: todayISO, season_end: `${seasonYear}-05-31`, max_video_duration: 15 };
let options = {
  sport: { ski: "⛷ Лыжи", snow: "🏂 Сноуборд", both: "🎿 Лыжи и сноуборд" },
  level: { beginner: "Начинающий", middle: "Средний", advanced: "Продвинутый", expert: "Эксперт" },
  resort: { any: "Красная Поляна · любая зона", polyana: "Красная Поляна · КП", rosa: "Роза Хутор",
    alpika: "Красная Поляна · Альпика", laura: "Красная Поляна · Лаура" },
  style: { piste: "По трассам", freeride: "Фрирайд", both: "Фрирайд и по трассам" },
};

function renderChoices() {
  Object.entries(options).forEach(([field, values]) => {
    if (field === "resort") return;
    const container = $(`${field}-options`);
    const chosen = form.elements[field]?.value;
    container.replaceChildren();
    Object.entries(values).forEach(([value, label]) => {
      const wrapper = document.createElement("label");
      wrapper.className = "choice";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = field;
      input.value = value;
      input.checked = value === chosen;
      const text = document.createElement("span");
      text.textContent = label;
      wrapper.append(input, text);
      container.append(wrapper);
    });
  });
}

function resortGroup(code) {
  return resortGroups.find(group => group.all === code || Object.prototype.hasOwnProperty.call(group.zones, code));
}

function renderResortField(code) {
  const group = resortGroup(code);
  $("resort").value = group ? code : "";
  $("resort-field").textContent = group ? options.resort[code] || group.name : "Выбрать курорт";
}

function formatDate(value) {
  if (!value) return "";
  return value.split("-").reverse().join(".");
}

function dateOffset(days) {
  const date = new Date(`${settings.today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function updateDates() {
  $("until").min = settings.today;
  $("season-date").textContent = formatDate(settings.season_end);
  $("season").hidden = settings.season_end < settings.today;
  if ($("season").hidden) seasonSelected = false;
  syncDateChoices();
}

function syncDateChoices() {
  $("season").setAttribute("aria-pressed", String(seasonSelected));
  let quickDateSelected = false;
  document.querySelectorAll(".date-option").forEach((button) => {
    const chosen = !seasonSelected && $("until").value === dateOffset(Number(button.dataset.offset));
    if (chosen) quickDateSelected = true;
    button.setAttribute("aria-pressed", String(chosen));
  });
  $("until").closest(".date-input").classList.toggle("selected", Boolean($("until").value) && !quickDateSelected && !seasonSelected);
  updateNext();
}

function collect() {
  return {
    name: $("name").value.trim(),
    age: Number($("age").value),
    bio: $("bio").value.trim(),
    sport: form.elements.sport.value,
    level: form.elements.level.value,
    resort: form.elements.resort.value,
    style: form.elements.style.value,
    until: seasonSelected ? settings.season_end : $("until").value,
    season: seasonSelected,
  };
}

function hasContact(value) {
  return /@\s*[\w.]{2,}|(?:https?:\/\/|www\.|t\.me\/|telegram\.me\/|tg:\/\/)|(?<!\d)\+?\d[\d ()-]{7,}\d/i.test(value);
}

function validity() {
  const profile = collect();
  const name = profile.name.length > 0 && profile.name.length <= 32 && !hasContact(profile.name);
  const age = Number.isInteger(profile.age) && profile.age >= 18 && profile.age <= 99;
  const bio = profile.bio.length <= 250 && !hasContact(profile.bio);
  const date = Boolean(profile.until && profile.until >= settings.today);
  const riding = ["sport", "level", "resort", "style"].every((field) => Boolean(options[field][profile[field]]));
  return { name, age, bio, date, personal: name && age && bio, riding: riding && date };
}

function setError(id, message) {
  const element = $(id);
  element.textContent = message || "";
  element.hidden = !message;
  const field = id === "date-error" ? $("until") : $(id.replace("-error", ""));
  if (field) field.setAttribute("aria-invalid", String(Boolean(message)));
}

function updateNext() {
  if (!step || step > 3 || !form.elements.sport) return;
  const valid = validity();
  $("next").disabled = submitting || (step === 1 && !valid.personal) || (step === 2 && !valid.riding)
    || (step === 3 && (!valid.personal || !valid.riding || checkingVideo));
}

function updateFieldErrors() {
  const valid = validity();
  setError("name-error", $("name").value && !valid.name ? "Укажи имя без контактных данных." : "");
  setError("age-error", $("age").value && !valid.age ? "Укажи возраст от 18 до 99 лет." : "");
  setError("bio-error", !valid.bio ? "Контактами можно обменяться после взаимного отклика." : "");
  setError("date-error", $("until").value && !valid.date ? "Выбери сегодняшнюю или будущую дату." : "");
  $("bio-count").textContent = `${$("bio").value.length} / 250`;
}

function swapScreen(screen) {
  $("app").classList.toggle("is-registering", screen === "registration");
  $("back").hidden = $("step-count").hidden = screen !== "registration";
  ["startup", "welcome", "registration", "home"].forEach((id) => { $(id).hidden = id !== screen; });
  window.scrollTo(0, 0);
}

function showStep(value) {
  if (submitting) return;
  if (step === 0 && value > 0) {
    registrationBackPages.length = 0;
    registrationBackPages[1] = captureBackPage(editing ? $("view") : $("welcome"));
  } else if (value === step + 1) {
    registrationBackPages[value] = captureBackPage($("registration"));
  }
  if (value === 0) {
    step = 0;
    registrationBackPages.length = 0;
    telegram?.BackButton?.hide();
    if (editing) {
      editing = false;
      clearMedia();
      openTab("profile");
      return;
    }
    swapScreen("welcome");
    return;
  }
  step = value;
  swapScreen("registration");
  document.querySelectorAll(".step").forEach((section) => { section.hidden = Number(section.dataset.step) !== step; });
  document.querySelectorAll(".progress span").forEach((bar, index) => bar.classList.toggle("active", index < step));
  document.querySelector(".progress").setAttribute("aria-valuenow", String(step));
  $("step-count").textContent = `${step} / 3`;
  $("next").firstChild.textContent = step === 3 ? (editing ? "Сохранить " : "Создать анкету ") : "Продолжить ";
  document.querySelector('[data-step="1"] h1').textContent = editing ? "Изменить профиль" : "Создать профиль";
  setError("submit-error", "");
  if (step === 3) renderReview();
  telegram?.BackButton?.show();
  updateNext();
}

function renderReview() {
  const data = collect();
  const card = $("review-card");
  card.replaceChildren();
  const title = document.createElement("p");
  title.className = "review-name";
  title.textContent = `${data.name}, ${data.age}`;
  card.append(title);
  const lines = [
    `${options.sport[data.sport]} · ${options.level[data.level]} уровень`,
    `📍 ${options.resort[data.resort]}`,
    `🏔 ${options.style[data.style]}`,
    `📅 Катаюсь до ${data.season ? `конца сезона (${formatDate(data.until)})` : formatDate(data.until)}`,
  ];
  lines.forEach((value) => {
    const line = document.createElement("p");
    line.className = "review-meta";
    line.textContent = value;
    card.append(line);
  });
  if (data.bio) {
    const quote = document.createElement("blockquote");
    quote.textContent = data.bio;
    card.append(quote);
  }
}

function clearMedia() {
  mediaCheckId += 1;
  checkingVideo = false;
  if (mediaUrl) URL.revokeObjectURL(mediaUrl);
  mediaUrl = null;
  media = null;
  $("media").value = "";
  $("image-preview").removeAttribute("src");
  $("video-preview").removeAttribute("src");
  $("video-preview").removeAttribute("poster");
  $("video-preview").removeAttribute("crossorigin");
  $("video-preview").muted = false;
  $("media-preview").hidden = true;
  $("choose-media").hidden = false;
}

function videoDuration(url) {
  return new Promise(resolve => {
    const probe = document.createElement("video");
    probe.preload = "metadata";
    const finish = duration => {
      clearTimeout(timer);
      probe.onloadedmetadata = probe.onerror = null;
      probe.removeAttribute("src");
      probe.load();
      resolve(duration);
    };
    const timer = setTimeout(() => finish(null), 5000);
    probe.onloadedmetadata = () => finish(Number.isFinite(probe.duration) ? probe.duration : null);
    probe.onerror = () => finish(null);
    probe.src = url;
  });
}

async function chooseMedia(file) {
  setError("media-error", "");
  if (!file) return;
  const isImage = ["image/jpeg", "image/png", "image/webp"].includes(file.type);
  const isVideo = ["video/mp4", "video/quicktime"].includes(file.type) || (!file.type && /\.(mp4|mov)$/i.test(file.name));
  if (!isImage && !isVideo) {
    setError("media-error", "Выбери фото JPG, PNG, WebP или видео MP4/MOV.");
    return;
  }
  const limit = (isVideo ? 30 : 10) * 1024 * 1024;
  if (file.size > limit) {
    setError("media-error", `Максимальный размер — ${isVideo ? 30 : 10} МБ.`);
    return;
  }
  clearMedia();
  media = file;
  mediaUrl = URL.createObjectURL(file);
  if (isVideo) {
    const selection = mediaCheckId;
    checkingVideo = true;
    updateNext();
    const duration = await videoDuration(mediaUrl);
    if (selection !== mediaCheckId) return;
    checkingVideo = false;
    if (duration != null && duration > settings.max_video_duration) {
      clearMedia();
      setError("media-error", `Видео должно быть не длиннее ${settings.max_video_duration} секунд.`);
      updateNext();
      return;
    }
  }
  $("image-preview").hidden = !isImage;
  $("video-preview").hidden = !isVideo;
  $(isImage ? "image-preview" : "video-preview").src = mediaUrl;
  $("media-preview").hidden = false;
  $("choose-media").hidden = true;
  updateNext();
}

async function submitProfile() {
  if (submitting || checkingVideo) return;
  submitting = true;
  updateNext();
  $("next").firstChild.textContent = media && (
    media.type.startsWith("video/") || /\.(mp4|mov)$/i.test(media.name)
  ) ? "Обрабатываем видео… " : "Сохраняем анкету… ";
  $("next").setAttribute("aria-busy", "true");
  setError("submit-error", "");
  const payload = new FormData();
  const profile = { ...collect(), remove_media: removeSavedMedia };
  payload.set("profile", JSON.stringify(profile));
  if (media) payload.set("media", media, media.name);
  try {
    let updatedHome;
    if (previewMode) {
      await savePreview(profile, media);
    } else {
      updatedHome = await requestAPI(editing ? "profile" : "register", {method: editing ? "PUT" : "POST", body: payload});
    }
    const destination = editing ? "profile" : "dashboard";
    editing = false;
    clearMedia();
    await openSavedProfile(destination, updatedHome);
  } catch (error) {
    setError("submit-error", error.message || "Не удалось сохранить анкету. Попробуй ещё раз.");
  } finally {
    submitting = false;
    $("next").firstChild.textContent = editing ? "Сохранить " : "Создать анкету ";
    $("next").removeAttribute("aria-busy");
    updateNext();
  }
}

async function openSavedProfile(destination, data) {
  const retry = $("startup-retry");
  retry.disabled = true;
  try {
    if (destination === "dashboard" && data && teamStartToken) await openTeamInviteLink(data, teamStartToken);
    else await openTab(destination, data);
    try { telegram?.HapticFeedback?.notificationOccurred("success"); } catch { /* Optional feedback. */ }
  } catch (error) {
    console.error("Could not open the saved profile", error);
    swapScreen("startup");
    $("startup-message").textContent = "Анкета сохранена. Не удалось открыть приложение.";
    document.querySelector(".startup-spinner").hidden = true;
    retry.hidden = false;
    retry.onclick = () => openSavedProfile(destination, data);
  } finally {
    retry.disabled = false;
  }
}

function goBack() {
  if ($("resort-picker").open) {
    $("resort-picker").close();
    return;
  }
  if ($("photo-viewer")?.open) {
    $("photo-viewer").close();
    return;
  }
  if (step >= 1 && step <= 3) showStep(step - 1);
}

renderChoices();
renderResortField("");
updateDates();

$("start").onclick = () => showStep(1);
$("back").addEventListener("click", goBack);
$("edit-profile").addEventListener("click", () => showStep(1));
form.addEventListener("input", () => { updateFieldErrors(); updateNext(); });
form.addEventListener("change", () => { updateFieldErrors(); updateNext(); });
$("resort-field").onclick = () => showResortPicker();
form.addEventListener("submit", (event) => {
  event.preventDefault();
  if ($("next").disabled) return;
  if (step < 3) showStep(step + 1);
  else submitProfile();
});

document.querySelectorAll(".date-option").forEach((button) => {
  button.addEventListener("click", () => {
    seasonSelected = false;
    $("until").value = dateOffset(Number(button.dataset.offset));
    syncDateChoices();
    updateFieldErrors();
  });
});
$("until").addEventListener("change", () => { seasonSelected = false; syncDateChoices(); });
$("season").addEventListener("click", () => {
  seasonSelected = !seasonSelected;
  if (seasonSelected) $("until").value = "";
  syncDateChoices();
  updateFieldErrors();
});
$("choose-media").addEventListener("click", () => $("media").click());
$("media").addEventListener("change", () => chooseMedia($("media").files[0]));
$("remove-media").addEventListener("click", () => {
  removeSavedMedia = true;
  clearMedia();
  setError("media-error", "");
  updateNext();
});

function updateFullscreenLayout() {
  $("app").classList.toggle("is-fullscreen", Boolean(telegram?.isFullscreen));
}

if (telegram) {
  updateFullscreenLayout();
  try { telegram.ready?.(); } catch { /* Continue if the client bridge is unavailable. */ }
  try {
    telegram.onEvent?.("fullscreenChanged", updateFullscreenLayout);
    telegram.onEvent?.("safeAreaChanged", updateFullscreenLayout);
    telegram.onEvent?.("contentSafeAreaChanged", updateFullscreenLayout);
    telegram.BackButton?.onClick?.(goBack);
    telegram.expand?.();
    if (isTelegram && !telegram.isFullscreen && telegram.isVersionAtLeast?.("8.0")) {
      telegram.requestFullscreen?.();
    }
  } catch {
    /* A failed window or fullscreen request must not block startup. */
  }
  try {
    telegram.disableVerticalSwipes?.();
    telegram.setHeaderColor("#000000");
    telegram.setBackgroundColor("#000000");
  } catch { /* Older Telegram versions can use their default colors. */ }
  if (isTelegram && telegram.initDataUnsafe?.user?.first_name) $("name").value = telegram.initDataUnsafe.user.first_name.slice(0, 32);
}

function applySettings(data) {
  settings = { ...settings, ...data };
  $("media-limit").textContent = `Фото до 10 МБ · видео до ${settings.max_video_duration} сек и 30 МБ`;
  if (data.options && JSON.stringify(data.options) !== JSON.stringify(options)) { options = data.options; renderChoices(); }
  if (data.resort_groups && JSON.stringify(data.resort_groups) !== JSON.stringify(resortGroups)) {
    resortGroups = data.resort_groups;
    renderResortField($("resort").value);
  }
  updateDates();
}

const settingsUrl = apiUrl("settings");
const settingsReady = isTelegram ? Promise.resolve() : fetch(settingsUrl, {headers: apiHeaders(settingsUrl)})
  .then((response) => response.json()).then(applySettings)
  .catch(() => { /* Keep the same form available for a browser preview. */ });
;
const photoViewer = $("photo-viewer");
const photoStage = $("photo-stage");
const photoFull = $("photo-full");
let photoSession = null;
let photoScale = 1;
let photoX = 0;
let photoY = 0;
let lastPhotoTap = 0;
const photoPointers = new Map();
let photoGesture = null;

function clampPhoto() {
  const width = photoStage.clientWidth;
  const height = photoStage.clientHeight;
  if (!photoFull.naturalWidth || !photoFull.naturalHeight) return;
  const fit = Math.min(width / photoFull.naturalWidth, height / photoFull.naturalHeight);
  const limitX = Math.max(0, (photoFull.naturalWidth * fit * photoScale - width) / 2);
  const limitY = Math.max(0, (photoFull.naturalHeight * fit * photoScale - height) / 2);
  photoX = Math.min(limitX, Math.max(-limitX, photoX));
  photoY = Math.min(limitY, Math.max(-limitY, photoY));
}

function drawPhoto() {
  clampPhoto();
  photoFull.style.transform = `translate(${photoX}px, ${photoY}px) scale(${photoScale})`;
  if (photoScale > 1.25) void loadPhotoDetail();
}

function photoPoint(event) {
  const bounds = photoStage.getBoundingClientRect();
  return {x: event.clientX - bounds.left - bounds.width / 2,
          y: event.clientY - bounds.top - bounds.height / 2};
}

function gestureGeometry() {
  const [first, second] = photoPointers.values();
  return second ? {x: (first.x + second.x) / 2, y: (first.y + second.y) / 2,
                   distance: Math.hypot(first.x - second.x, first.y - second.y)}
                : first ? {...first, distance: 0} : null;
}

function beginPhotoGesture() {
  const geometry = gestureGeometry();
  photoGesture = geometry && {...geometry, scale: photoScale, panX: photoX, panY: photoY,
    started: performance.now(), moved: false, multiple: photoPointers.size > 1};
}

function zoomPhoto(scale, point) {
  const next = Math.max(1, Math.min(4, scale));
  const factor = next / photoScale;
  photoX = point.x - (point.x - photoX) * factor;
  photoY = point.y - (point.y - photoY) * factor;
  photoScale = next;
  drawPhoto();
}

async function loadPhotoDetail() {
  const session = photoSession;
  if (!session || session.detailRequested || previewMode) return;
  session.detailRequested = true;
  const person = session.person;
  const query = new URLSearchParams({size: "detail", version: person.media_version || ""});
  if (person.invite_token) query.set("invite", person.invite_token);
  try {
    const blob = await withDeadline(session.controller.signal, 30000, async signal => {
      const url = apiUrl("media/" + person.public_id + "?" + query);
      const response = await fetch(url, {
        signal, headers: apiHeaders(url, {Authorization: "tma " + initData}), cache: "no-store"
      });
      if (!response.ok) throw new Error("Фото недоступно");
      return response.blob();
    });
    if (photoSession !== session || session.controller.signal.aborted) return;
    const url = URL.createObjectURL(blob);
    // Keep the displayed image until the detailed version has decoded.
    const detailed = new Image();
    detailed.src = url;
    try { await detailed.decode(); }
    catch { URL.revokeObjectURL(url); return; }
    if (photoSession !== session) { URL.revokeObjectURL(url); return; }
    session.detailUrl = url;
    photoFull.src = url;
  } catch { /* The optimized picture remains visible and can still be zoomed. */ }
}

function showPhoto(person, displayedUrl) {
  if (photoViewer.open || !displayedUrl) return;
  photoSession = {person, controller: new AbortController(), detailRequested: false, detailUrl: null};
  photoScale = 1;
  photoX = photoY = 0;
  lastPhotoTap = 0;
  photoPointers.clear();
  photoGesture = null;
  photoFull.alt = person.name;
  photoFull.src = displayedUrl;
  photoFull.style.transform = "";
  photoViewer.showModal();
  telegram?.BackButton?.show();
  void loadPhotoDetail();
}

photoFull.addEventListener("load", drawPhoto);
$("photo-close").onclick = () => photoViewer.close();
photoViewer.addEventListener("close", () => {
  photoSession?.controller.abort();
  if (photoSession?.detailUrl) URL.revokeObjectURL(photoSession.detailUrl);
  photoSession = null;
  photoFull.removeAttribute("src");
  photoPointers.clear();
  photoGesture = null;
  telegram?.BackButton?.hide();
});

photoStage.addEventListener("pointerdown", event => {
  if (event.button !== 0 || photoPointers.size >= 2) return;
  photoStage.setPointerCapture(event.pointerId);
  photoPointers.set(event.pointerId, photoPoint(event));
  beginPhotoGesture();
});

photoStage.addEventListener("pointermove", event => {
  if (!photoPointers.has(event.pointerId) || !photoGesture) return;
  photoPointers.set(event.pointerId, photoPoint(event));
  const current = gestureGeometry();
  const start = photoGesture;
  if (Math.hypot(current.x - start.x, current.y - start.y) > 8 || photoPointers.size > 1) start.moved = true;
  if (photoPointers.size === 2 && start.distance > 0) {
    photoScale = Math.max(1, Math.min(4, start.scale * current.distance / start.distance));
    const factor = photoScale / start.scale;
    photoX = current.x - (start.x - start.panX) * factor;
    photoY = current.y - (start.y - start.panY) * factor;
  } else if (photoScale > 1) {
    photoX = start.panX + current.x - start.x;
    photoY = start.panY + current.y - start.y;
  }
  drawPhoto();
});

function endPhotoPointer(event) {
  if (!photoPointers.has(event.pointerId)) return;
  const tap = event.type === "pointerup" && photoGesture && !photoGesture.moved
    && !photoGesture.multiple && photoPointers.size === 1 && performance.now() - photoGesture.started < 300;
  const point = photoPoint(event);
  photoPointers.delete(event.pointerId);
  if (photoPointers.size) {
    beginPhotoGesture();
    photoGesture.multiple = true;
  } else {
    photoGesture = null;
    if (tap) {
      const now = performance.now();
      if (lastPhotoTap && now - lastPhotoTap < 320) {
        zoomPhoto(photoScale > 1 ? 1 : 2.5, point);
        lastPhotoTap = 0;
      } else lastPhotoTap = now;
    } else lastPhotoTap = 0;
  }
}

photoStage.addEventListener("pointerup", endPhotoPointer);
photoStage.addEventListener("pointercancel", endPhotoPointer);
photoStage.addEventListener("lostpointercapture", endPhotoPointer);
photoStage.addEventListener("wheel", event => {
  event.preventDefault();
  zoomPhoto(photoScale * Math.exp(-event.deltaY * .002), photoPoint(event));
}, {passive: false});
window.addEventListener("resize", () => { if (photoViewer.open) drawPhoto(); });

// Prevent the WebView itself from zooming; the photo viewer implements its own zoom.
for (const name of ["gesturestart", "gesturechange", "gestureend"]) {
  document.addEventListener(name, event => event.preventDefault(), {passive: false});
}
document.addEventListener("touchmove", event => {
  if (event.touches.length > 1 && event.cancelable) event.preventDefault();
}, {passive: false});
;
function renderDashboard() {
  const bar = el("div", "dashboard-bar");
  const identity = el("div", "dashboard-group");
  const shortcuts = el("div", "dashboard-group");
  const avatar = button("Мой профиль", "dashboard-avatar", () => openTab("profile"));
  avatar.textContent = "";
  avatar.setAttribute("aria-label", "Мой профиль");
  avatar.append(portrait(home.profile, true), el("span", "dashboard-profile-dot"));

  const notifications = button("Уведомления", "dashboard-icon dashboard-notifications", openNotifications, "bell");
  notifications.append(el("span", "dashboard-dot"));
  const friends = button("Друзья", "dashboard-icon", showFriends, "people");
  const location = button("Выбрать курорт", "dashboard-icon", showResortPicker, "peak");
  identity.append(avatar, notifications);
  shortcuts.append(friends, location);
  bar.append(identity, shortcuts);

  const hero = el("section", "dashboard-hero");
  const group = resortGroup(home.profile.resort);
  const zone = group?.zones[home.profile.resort];
  const activeLocation = button(zone || group?.name || "Выбрать курорт", "dashboard-location", showResortPicker);
  if (group && zone && group.name !== zone) activeLocation.title = group.name + " · " + zone;
  activeLocation.prepend(icon("pin"));
  activeLocation.append(icon("chevronNext"));
  const title = el("h1", "dashboard-title", "Найди компанию\nдля катания на\nлыжах и сноуборде");
  hero.append(activeLocation, title);

  const routes = el("div", "dashboard-routes");
  const search = button("Поиск команд", "dashboard-route", openTeamSearch);
  search.prepend(icon("people"));
  const invite = button("Пригласить друзей", "dashboard-invite", showInvite);
  invite.prepend(icon("share"));
  routes.append(search, invite);
  const scene = el("div", "dashboard-scene");
  scene.append(bar, hero);
  view.append(scene, routes);
  updateDashboardNotificationBadge();
}

function updateDashboardNotificationBadge() {
  const dot = view.querySelector(".dashboard-notifications .dashboard-dot");
  if (dot) dot.hidden = !(chatRequests(home).length || home.friend_requests?.length || home.team_notices?.length
    || home.team_invites?.length
    || home.matches.some(person => person.unread) || home.group_dialogs?.some(room => room.unread)
    || home.profile.until < home.today);
}

const resortPicker = $("resort-picker");
$("close-resorts").onclick = () => resortPicker.close();
resortPicker.onclick = event => {
  if (event.target !== resortPicker) return;
  const bounds = resortPicker.getBoundingClientRect();
  if (event.clientY < bounds.top || event.clientX < bounds.left || event.clientX > bounds.right) {
    resortPicker.close();
  }
};

function showResortPicker() {
  const inForm = !$("registration").hidden;
  const current = inForm ? $("resort").value : home.profile.resort;
  const grid = $("resort-grid");
  const chips = $("resort-chips");
  const save = resortPicker.querySelector(".resort-save");
  const choices = new Map();
  let selected = current;

  function chooseZone(group, code) {
    selected = code;
    choices.set(group.all, code);
    for (const chip of chips.children) chip.setAttribute("aria-pressed", String(chip.value === code));
  }

  function chooseGroup(group) {
    for (const tile of grid.children) tile.setAttribute("aria-pressed", String(tile.value === group?.all));
    save.disabled = !group || (!inForm && loading);
    chips.replaceChildren();
    const zones = Object.entries(group?.zones || {});
    $("resort-zones").hidden = !zones.length;
    if (!group) return;
    if (zones.length) {
      for (const [code, name] of [[group.all, "Любая зона"], ...zones]) {
        const chip = button(name, "resort-chip", () => chooseZone(group, code));
        chip.value = code;
        chips.append(chip);
      }
    }
    chooseZone(group, choices.get(group.all) || group.all);
  }

  const initial = resortGroup(current);
  if (initial) choices.set(initial.all, current);
  grid.replaceChildren();
  for (const group of resortGroups) {
    const tile = button(group.name, "resort-tile", () => chooseGroup(group));
    tile.value = group.all;
    tile.append(icon("check"));
    grid.append(tile);
  }
  chooseGroup(initial);
  save.textContent = inForm ? "Выбрать" : "Сохранить";
  save.onclick = () => {
    if (!selected || (!inForm && loading)) return;
    resortPicker.close();
    if (inForm) {
      renderResortField(selected);
      updateNext();
    } else if (selected !== current) {
      void act("resort", null, {resort: selected});
    }
  };
  resortPicker.showModal();
  resortPicker.querySelector(".resort-options").scrollTop = 0;
}

function renderDemoRooms() {
  view.append(el("p", "rooms-caption", "Демо-команды · вступление пока недоступно"));
  const shared = {state: "open", resort: home.profile.resort, date: settings.today};
  renderTeamCards(view, [
    {...shared, id: "1", title: "Первый подъём", level: "middle", size: 3, capacity: 6},
    {...shared, id: "2", title: "Спокойные спуски", level: "beginner", size: 2, capacity: 5},
    {...shared, id: "3", title: "Вечер на склоне", level: null, size: 4, capacity: 6, date: dateOffset(1)},
  ], settings.today);
}

function openNotifications() {
  const content = el("div", "notification-list");
  fillNotifications(content);
  showSheet("Уведомления", content);
  void refreshHome(true, true, {allowSheet: true}).then(() => {
    if (content.isConnected && sheet.open) fillNotifications(content);
  });
}

let refreshingMessageNotices = false;
let messageNoticesRevision = 0;
let lastNotices = null;
let lastNoticesPoll = 0;

function retainMessageMedia(people, previous) {
  const known = new Map(previous.map(person => [person.public_id, person]));
  return people.map(person => {
    const old = known.get(person.public_id);
    if (old && old.media_version === person.media_version && person.media) {
      for (const key of ["preview", "avatar", "video_ticket"]) {
        if (old[key]) person[key] = old[key];
      }
    }
    return person;
  });
}

async function refreshMessageNotices() {
  if (refreshingMessageNotices || document.hidden || $("home").hidden || loading || !settings.team_notifications) return;
  refreshingMessageNotices = true;
  lastNoticesPoll = Date.now();
  const revision = messageNoticesRevision;
  const previous = home;
  try {
    const version = lastNotices?.home === previous && lastNotices.revision === revision ? lastNotices.version : "";
    const data = await teamRequest(versionedRoute("team-notifications", version));
    if ($("home").hidden || loading || revision !== messageNoticesRevision || home !== previous) return;
    if (data.unchanged) return;
    lastNotices = {home: previous, revision, version: data.version};
    delete data.version;
    if (data.matches) data.matches = retainMessageMedia(data.matches, home.matches);
    if (data.incoming_requests) data.incoming_requests = retainMessageMedia(data.incoming_requests, chatRequests(home));
    if (data.friend_requests) data.friend_requests = retainMessageMedia(data.friend_requests, home.friend_requests || []);
    const changed = Object.entries(data).some(([key, value]) => JSON.stringify(home[key]) !== JSON.stringify(value));
    if (!changed) return;
    Object.assign(home, data);
    updateDashboardNotificationBadge();
    updateMessageBadge();
    const content = sheet.open && sheet.querySelector(".notification-list");
    if (content) fillNotifications(content);
    const directory = sheet.open && sheet.querySelector(".friend-directory");
    if (directory) fillFriends(directory);
    if (tab === "meetings" && meetingSection !== "history" && !directThread && !sheet.open) renderHome();
  } catch { /* The next refresh will retry without interrupting the current screen. */ }
  finally { refreshingMessageNotices = false; }
}

setInterval(() => {
  const inChat = directThread || (tab === "rooms" && teamRoomId);
  if (!inChat || Date.now() - lastNoticesPoll >= 9500) void refreshMessageNotices();
}, 3500);

function notificationItems() {
  const requests = [], chats = [], teams = [];
  const go = action => () => {
    sheet.close();
    action();
  };
  const openRoom = room => go(() => openTeam(room.id, "messages"));
  const openRequest = (show, person) => () => {
    show(person);
    $("sheet-body").prepend(button("← К уведомлениям", "text-button picker-back", () => {
      backSheet();
      fillNotifications(sheet.querySelector(".notification-list"));
    }));
  };
  if (home.profile.until < home.today) {
    requests.push({title: "Период катания закончился", detail: "Обнови даты в профиле",
      symbol: "date", action: go(editOwn), categories: []});
  }
  for (const person of home.friend_requests || []) {
    requests.push({title: person.name, detail: "Запрос в друзья", person, symbol: "personPlus",
      categories: ["requests"], action: openRequest(showFriendRequest, person)});
  }
  for (const person of chatRequests(home)) {
    requests.push({title: person.name, detail: "Запрос на общение", person, symbol: "like",
      categories: ["requests"], action: openRequest(showChatRequest, person)});
  }
  for (const invite of home.team_invites || []) {
    requests.push({title: invite.title, detail: invite.sender + " приглашает в команду",
      symbol: "people", categories: ["requests", "teams"], action: openRoom(invite)});
  }

  for (const person of home.matches) {
    if (!person.unread) continue;
    chats.push({title: person.name, detail: person.last_message || "Новое сообщение", person,
      time: person.last_message_at, count: person.unread_count, unread: true,
      categories: ["chats"], action: go(() => openDirectChat(person))});
  }

  // A team's messages, new riders and recruitment status all lead to the same conversation.
  const rooms = new Map();
  for (const room of home.group_dialogs || []) {
    if (room.unread) rooms.set(room.id, {room, events: []});
  }
  for (const notice of home.team_notices || []) {
    if (!rooms.has(notice.id)) rooms.set(notice.id, {room: notice, events: []});
    const text = notice.kind === "ready" ? "Набор завершён" : notice.count > 1
      ? "Новые участники · " + notice.count : notice.name + " теперь в команде";
    rooms.get(notice.id).events.push(text);
  }
  for (const {room, events} of rooms.values()) {
    const item = {title: room.title, symbol: "people", categories: ["teams"], action: openRoom(room),
      detail: events.join(" · ")};
    if (room.unread) {
      item.categories.push("chats");
      item.time = room.last_message_at;
      item.count = room.unread_count;
      item.unread = true;
      item.event = item.detail;
      item.detail = room.last_message || "Новое сообщение";
      chats.push(item);
    } else {
      teams.push(item);
    }
  }
  chats.sort((a, b) => (b.time || "").localeCompare(a.time || ""));
  const matches = home.matches.filter(person => !person.unread && !person.last_message_id).slice(0, 3)
    .map(person => ({title: person.name, detail: "Взаимная симпатия · Написать", person, symbol: "like",
      categories: ["chats"], action: go(() => openDirectChat(person))}));
  return [...requests, ...chats, ...teams, ...matches];
}

function notificationRow(item) {
  const row = button("", "notice-row", item.action);
  const mark = el("span", "notice-mark");
  if (item.person) mark.append(portrait(item.person, true));
  if (item.symbol) {
    const glyph = el("span", "notice-glyph " + item.symbol);
    glyph.append(icon(item.symbol));
    mark.append(glyph);
  }
  const text = el("span", "notice-copy");
  text.append(el("strong", "", item.title));
  if (item.event) text.append(el("span", "notice-event", item.event));
  text.append(el("span", "", item.detail));
  const tail = messageMeta(item.time, item.unread, item.count);
  if (!item.unread) tail.append(icon("chevronNext"));
  row.append(mark, text, tail);
  return row;
}

function fillNotifications(content) {
  const items = notificationItems();
  for (const frame of content.querySelectorAll(".avatar")) {
    portraitObserver?.unobserve(frame);
    lazyPortraits.delete(frame);
  }
  if (!items.length) {
    const empty = el("div", "notice-empty");
    empty.append(icon("bell"), el("strong", "", "Новых уведомлений нет"),
      el("p", "", "Здесь появятся запросы, сообщения и новости твоих команд."));
    content.replaceChildren(empty);
    return;
  }
  const filters = [["all", "Все"], ["requests", "Запросы"], ["chats", "Чаты"], ["teams", "Команды"]]
    .filter(([id]) => id === "all" || items.some(item => item.categories.includes(id)));
  const tabs = el("div", "notice-filters");
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "Виды уведомлений");
  const list = el("div", "notice-feed");
  const rows = items.map(notificationRow);
  const select = id => {
    content.dataset.filter = id;
    for (const tab of tabs.children) tab.setAttribute("aria-pressed", String(tab.dataset.id === id));
    rows.forEach((row, i) => { row.hidden = id !== "all" && !items[i].categories.includes(id); });
  };
  for (const [id, label] of filters) {
    const tab = button(label, "notice-filter", () => {
      select(id);
      list.scrollTop = 0;
    });
    tab.dataset.id = id;
    tabs.append(tab);
  }
  const showFilters = filters.length > 2 && items.some(item => item.categories.length < filters.length - 1);
  const active = showFilters && filters.some(([id]) => id === content.dataset.filter) ? content.dataset.filter : "all";
  const scroll = content.querySelector(".notice-feed")?.scrollTop || 0;
  list.append(...rows);
  list.style.setProperty("--feed-height", Math.min(items.length * 82, 430) + "px");
  select(active);
  content.replaceChildren(...(showFilters ? [tabs, list] : [list]));
  list.scrollTop = scroll;
}

function isFriend(person) {
  return home.friends?.some(friend => friend.public_id === person.public_id) || false;
}

function friendButton(person, compact = false) {
  if (isFriend(person)) {
    return compact ? friendMenuButton(person) : el("span", "friend-status", "В друзьях");
  }
  const pending = home.sent_friend_requests?.includes(person.public_id);
  const incoming = home.friend_requests?.find(request => request.public_id === person.public_id);
  const label = pending ? "Запрос отправлен"
    : incoming ? "Ответить на запрос" : "Добавить в друзья";
  const symbol = pending ? "check" : "personPlus";
  const control = button(label, compact ? "meeting-friend friend-toggle" : "choice friend-toggle", () => {
    if (incoming) showFriendRequest(incoming);
    else void act("request_friend", person);
  }, compact ? symbol : undefined);
  control.toggleAttribute("data-friend-waiting", Boolean(pending));
  if (!compact) control.prepend(icon(symbol));
  return control;
}

function removeFriendAction(person) {
  return button("Убрать из друзей", "sheet-action danger friend-remove", () => act("remove_friend", person));
}

function friendMenuButton(person) {
  return button("Действия с другом", "round-button friend-menu",
    () => showSheet(person.name, removeFriendAction(person)), "more");
}

function showFriendRequest(person) {
  const content = el("div", "friend-preview");
  content.append(portrait(person), details(person, profileMenuButton(person)));
  const decisions = el("div", "friend-decisions");
  decisions.append(
    button("Отклонить", "choice friend-decision", () => act("decline_friend", person)),
    button("Принять", "primary friend-decision", () => act("accept_friend", person))
  );
  showSheet("Запрос в друзья", content, decisions);
}

function showFriends() {
  const panel = el("div", "friend-directory");
  const tabs = el("div", "notice-filters");
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "Разделы друзей");
  const search = el("input", "friend-search");
  search.type = "search";
  search.placeholder = "Поиск по имени";
  search.setAttribute("aria-label", search.placeholder);
  const list = el("div", "friend-feed");
  const status = el("p", "friend-result");
  status.setAttribute("role", "status");
  const invite = button("Пригласить друзей", "primary directory-invite", () => {
    showInvite();
    $("sheet-body").prepend(button("← К друзьям", "text-button picker-back", backSheet));
  });
  invite.prepend(icon("share"));
  panel.append(tabs, search, list, status, invite);
  for (const [id, label] of [["friends", "Мои"], ["requests", "Заявки"], ["possible", "Возможные"]]) {
    const control = button(label, "notice-filter", () => {
      if (panel.dataset.section === id) return;
      panel.dataset.section = id;
      search.value = "";
      list.scrollTop = 0;
      fillFriends(panel);
    });
    control.dataset.id = id;
    if (id === "possible") control.setAttribute("aria-label", "Возможные друзья");
    tabs.append(control);
  }
  search.oninput = () => {
    list.scrollTop = 0;
    fillFriends(panel);
  };
  panel.dataset.section = home.friend_requests?.length ? "requests" : "friends";
  fillFriends(panel);
  showSheet("Друзья", panel);
  void refreshHome(true, true, {allowSheet: true}).then(() => {
    if (sheet.open && panel.isConnected) fillFriends(panel);
  });
}

function fillFriends(panel, message = "", failed = false) {
  const section = panel.dataset.section;
  const requests = home.friend_requests || [];
  const incoming = new Set(requests.map(person => person.public_id));
  const groups = {
    friends: home.friends || [],
    requests,
    possible: (home.possible_friends || []).filter(person => !incoming.has(person.public_id)),
  };
  const people = groups[section];
  const status = panel.querySelector(".friend-result");
  status.textContent = message;
  status.classList.toggle("failed", failed);
  for (const tab of panel.querySelectorAll(".notice-filter")) {
    tab.setAttribute("aria-pressed", String(tab.dataset.id === section));
    tab.querySelector("small")?.remove();
    const count = groups[tab.dataset.id].length;
    if (count && tab.dataset.id !== "possible") tab.append(el("small", "", count > 99 ? "99+" : String(count)));
  }
  const search = panel.querySelector(".friend-search");
  search.hidden = people.length < 6 && !search.value;
  const query = search.value.trim().toLowerCase();
  const list = panel.querySelector(".friend-feed");
  const scroll = list.scrollTop;
  const rows = people.filter(person => person.name.toLowerCase().includes(query))
    .map(person => directoryRow(person, section));
  if (!rows.length) {
    const [title, hint] = query ? ["Никого не нашли", "Попробуй другое имя."] : {
      friends: ["Здесь будут твои друзья", "Пригласи друзей в Stoker или добавь тех, с кем уже катался."],
      requests: ["Новых заявок нет", "Здесь появятся запросы в друзья."],
      possible: ["Пока нет рекомендаций", "После катания здесь появятся участники твоей команды."],
    }[section];
    const empty = el("div", "notice-empty");
    empty.append(icon(section === "requests" ? "personPlus" : "people"), el("strong", "", title), el("p", "", hint));
    rows.push(empty);
  }
  for (const frame of list.querySelectorAll(".avatar")) {
    portraitObserver?.unobserve(frame);
    lazyPortraits.delete(frame);
  }
  list.replaceChildren(...rows);
  list.scrollTop = scroll;
}

function directoryRow(person, section) {
  const row = el("div", "directory-row");
  const open = button("", "directory-profile", () => {
    if (section === "requests") {
      showFriendRequest(person);
      $("sheet-body").prepend(button("← К друзьям", "text-button picker-back", backSheet));
    } else if (section === "possible") showTeammate(person);
    else showFriend(person);
  });
  const label = el("span", "notice-copy");
  const sent = home.sent_friend_requests?.includes(person.public_id);
  const resort = resortGroup(person.resort);
  const location = resort?.all === person.resort ? resort.name : options.resort[person.resort];
  const subtitle = section === "possible" ? (sent ? "Запрос отправлен" : "Из прошлой команды")
    : person.friend_source === "invite" ? "По твоему приглашению" : location;
  label.append(el("strong", "", person.name), el("span", "", subtitle));
  open.append(portrait(person, true), label);
  row.append(open);
  const quickAction = (title, action, symbol, kind = "") => {
    const control = button(title + " · " + person.name, "directory-action friend-decision " + kind,
      () => act(action, person), symbol);
    row.append(control);
  };
  if (section === "requests") {
    quickAction("Отклонить", "decline_friend", "pass");
    quickAction("Принять", "accept_friend", "check", "directory-confirm");
  } else if (section === "possible") {
    quickAction("Скрыть", "dismiss_teammate", "pass");
    if (!sent) quickAction("Добавить в друзья", "request_friend", "personPlus", "directory-confirm");
  } else {
    const match = home.matches.find(item => item.public_id === person.public_id);
    if (match) row.append(button("Написать · " + person.name, "directory-action", () => {
      sheet.close();
      openDirectChat(match);
    }, "send"));
    else open.append(icon("chevronNext"));
  }
  return row;
}

function showTeammate(person) {
  const back = button("← К друзьям", "text-button picker-back", backSheet);
  const content = el("div", "friend-preview");
  content.append(portrait(person), details(person, profileMenuButton(person)), friendButton(person));
  showSheet("Профиль райдера", back, content);
}

function showFriend(person) {
  const back = button("← К друзьям", "text-button picker-back", backSheet);
  const match = home.matches.find(item => item.public_id === person.public_id);
  const content = el("div", "friend-preview");
  content.append(portrait(person), details(person, profileMenuButton(person)));
  if (match) {
    content.append(button("Открыть личный чат", "primary", () => {
      sheet.close();
      openDirectChat(match);
    }));
  }
  showSheet("Профиль друга", back, content);
}

const INVITE_MESSAGE = "Поедем кататься? Найдём своих на склоне в Stoker.";

function showInvite() {
  const link = home.invite_link;
  if (!link) return showSheet("Пригласить друзей", el("p", "sheet-caption", "Приглашения доступны в Telegram."));
  const send = button("Поделиться в Telegram", "primary", () => shareInvite(link, send));
  const copy = button("Скопировать ссылку", "choice", async () => {
    try {
      await navigator.clipboard.writeText(link);
      copy.textContent = "Ссылка скопирована";
    } catch {
      const field = el("input", "invite-link");
      field.value = link;
      field.readOnly = true;
      field.setAttribute("aria-label", "Ссылка-приглашение");
      $("sheet-body").append(field);
      field.select();
      copy.hidden = true;
    }
  });
  const actions = el("div", "invite-actions");
  actions.append(copy, button("Показать QR-код приглашения", "choice invite-qr-button", showInviteQR, "qr"));
  showSheet("Пригласить друзей", el("p", "sheet-caption",
    "Когда друг создаст анкету по ссылке, он получит запрос в друзья."), send, actions);
}

function showInviteQR() {
  const panel = el("div", "invite-qr");
  const status = el("p", "sheet-caption");
  status.setAttribute("role", "status");
  const code = el("img", "invite-qr-image");
  code.alt = "QR-код с приглашением в Stoker";
  code.hidden = true;
  const retry = button("Повторить", "choice", load);
  retry.hidden = true;
  panel.append(code, status, retry);
  showSheet("QR-приглашение", button("← Назад", "text-button picker-back", backSheet), panel);
  void load();

  async function load() {
    retry.hidden = true;
    status.textContent = "Готовим QR-код…";
    try {
      const {png} = await withDeadline(null, 8000, signal => requestAPI("invite/qr", {signal}));
      if (!panel.isConnected || !sheet.open) return;
      if (!png) throw new Error("Missing QR image");
      code.src = "data:image/png;base64," + png;
      code.hidden = false;
      status.textContent = "Попроси друга отсканировать код камерой телефона.";
    } catch {
      if (!panel.isConnected || !sheet.open) return;
      status.textContent = "Не удалось загрузить QR-код.";
      retry.hidden = false;
    }
  }
}

async function shareInvite(link, control) {
  if (telegram?.shareMessage && telegram.isVersionAtLeast?.("8.0")) {
    control.disabled = true;
    try {
      const prepared = await withDeadline(null, 6000, signal => requestAPI("invite", {method: "POST", signal}));
      if (control.isConnected && prepared.id) {
        telegram.shareMessage(prepared.id);
        return;
      }
      if (!control.isConnected) return;
    } catch { /* Older clients and transient API failures can use the Telegram share link. */ }
    finally { control.disabled = false; }
  }
  if (!control.isConnected) return;
  openTelegramShare(link, INVITE_MESSAGE);
}

function openTelegramShare(link, text) {
  const share = "https://t.me/share/url?" + new URLSearchParams({url: link, text});
  if (telegram?.openTelegramLink) telegram.openTelegramLink(share);
  else location.href = share;
}
;
let backSwipe = null;
let backSwipeSettling = false;
const reduceNavigationMotion = matchMedia("(prefers-reduced-motion: reduce)");
const backButtonPages = new WeakMap();

const tabBar = document.querySelector(".tabs");
const tabButtons = Array.from(tabBar.querySelectorAll("[data-tab]"));
let currentTabIndex = 0;
let tabGesture = null;
let suppressDragClick = false;

function moveTabIndicator(position) {
  const index = Math.round(position);
  tabBar.style.setProperty("--tab-shift", position * 100 + "%");
  // Stretch halfway between icons and round out as the lens reaches a stop.
  tabBar.style.setProperty("--tab-stretch", 1.04 + .36 * Math.abs(position - index));
  tabButtons.forEach((button, i) => button.classList.toggle("tab-selected", i === index));
}

function selectNavigationTab(name) {
  currentTabIndex = tabButtons.findIndex(button => button.dataset.tab === name);
  tabButtons.forEach((button, i) => button.setAttribute("aria-current", i === currentTabIndex ? "page" : "false"));
  if (!tabGesture) moveTabIndicator(currentTabIndex);
}

function openNavigationTab(name) {
  if (name === "rooms") return openTeamSearch();
  return openTab(name);
}

tabBar.addEventListener("pointerdown", event => {
  const button = event.target.closest("[data-tab]");
  if (!button || !event.isPrimary || event.button !== 0 || tabGesture) return;
  button.setPointerCapture(event.pointerId);
  const index = tabButtons.indexOf(button);
  tabGesture = {id: event.pointerId, startX: event.clientX, bounds: tabBar.getBoundingClientRect(),
    index, dragging: false};
  tabBar.toggleAttribute("data-held", true);
  moveTabIndicator(index);
});

function trackTabGesture(event) {
  const gesture = tabGesture;
  if (!gesture || gesture.id !== event.pointerId) return;
  if (!gesture.dragging && Math.abs(event.clientX - gesture.startX) < 5) return;
  gesture.dragging = true;
  tabBar.toggleAttribute("data-dragging", true);
  const slot = gesture.bounds.width / tabButtons.length;
  const position = (event.clientX - gesture.bounds.left) / slot - .5;
  const clamped = Math.max(0, Math.min(tabButtons.length - 1, position));
  const index = Math.round(clamped);
  if (index !== gesture.index) {
    gesture.index = index;
    try { telegram?.HapticFeedback?.selectionChanged?.(); } catch { /* Optional on older clients. */ }
  }
  moveTabIndicator(clamped);
}

function finishTabGesture(event) {
  const gesture = tabGesture;
  if (!gesture || (event.pointerId != null && event.pointerId !== gesture.id)) return;
  const released = event.type === "pointerup";
  if (released) trackTabGesture(event);
  tabGesture = null;
  tabBar.removeAttribute("data-held");
  tabBar.removeAttribute("data-dragging");
  const outside = event.clientY < gesture.bounds.top - 48 || event.clientY > gesture.bounds.bottom + 48;
  // Pointer capture can deliver a click to the starting button after a drag.
  suppressDragClick = true;
  if (released && !outside && (!gesture.dragging || gesture.index !== currentTabIndex || tab === "search")) {
    void openNavigationTab(tabButtons[gesture.index].dataset.tab);
  } else {
    moveTabIndicator(currentTabIndex);
  }
}

tabBar.addEventListener("pointermove", trackTabGesture);
for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
  tabBar.addEventListener(type, finishTabGesture);
}
window.addEventListener("blur", finishTabGesture);
tabBar.addEventListener("contextmenu", event => event.preventDefault());
tabBar.addEventListener("click", event => {
  const button = event.target.closest("[data-tab]");
  if (button && (!suppressDragClick || event.detail === 0)) void openNavigationTab(button.dataset.tab);
  suppressDragClick = false;
});

function cloneBackContent(source) {
  const content = source.cloneNode(true);
  content.removeAttribute("id");
  content.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
  for (const video of content.querySelectorAll("video")) {
    video.removeAttribute("autoplay");
    video.removeAttribute("src");
    video.replaceChildren();
  }
  return content;
}

function captureBackPage(source = $("view")) {
  const content = cloneBackContent(source);
  content.classList.add("back-swipe-page");
  if (source.id === "view") content.classList.add("back-swipe-view");
  const bounds = source.getBoundingClientRect();
  const log = source.querySelector(".team-chat-log");
  if (log) {
    content.classList.add("back-swipe-chat");
    content.style.height = bounds.height + "px";
    content.style.paddingBottom = getComputedStyle(source).paddingBottom;
  }
  const top = bounds.top - document.querySelector(".topbar").getBoundingClientRect().bottom;
  return {content, top, scroll: window.scrollY, chatScroll: log?.scrollTop};
}

function swipeBackButton(control, previous) {
  control.setAttribute("data-swipe-back", "");
  backButtonPages.set(control, previous);
  return control;
}

function backSwipeTarget() {
  if (photoViewer.open) {
    const session = photoSession;
    if (photoScale > 1) return null;
    return {surface: photoViewer, back: () => photoViewer.close(),
      current: () => photoViewer.open && photoSession === session && photoScale === 1};
  }
  if (sheet.open || resortPicker.open) return null;
  if (!$("registration").hidden && step > 0 && !submitting) {
    const currentStep = step;
    return {surface: $("registration"), back: goBack, previous: registrationBackPages[step],
      current: () => !$("registration").hidden && step === currentStep && !submitting && !sheet.open};
  }
  if ($("home").hidden) return null;
  const control = view.querySelector("[data-swipe-back]");
  const current = anchor => !$("home").hidden && !sheet.open && !photoViewer.open && anchor.isConnected;
  if (control) {
    return {surface: view, back: () => control.click(), previous: backButtonPages.get(control),
      current: () => current(control)};
  }
  if (tab === "profile") {
    const anchor = view.firstElementChild;
    return {surface: view, back: () => openTab("dashboard"), previous: dashboardBackPage,
      current: () => Boolean(anchor && current(anchor))};
  }
  return null;
}

function prepareBackSwipe(gesture) {
  const {surface, previous} = gesture;
  const box = surface.getBoundingClientRect();
  surface.setAttribute("data-back-swiping", "");
  if (surface === photoViewer) return;
  const underlay = el("div", "back-swipe-underlay");
  const page = previous?.content.cloneNode(true) || el("div", "back-swipe-page");
  const shade = el("div", "back-swipe-shade");
  underlay.inert = true;
  underlay.setAttribute("aria-hidden", "true");
  const headerBottom = document.querySelector(".topbar").getBoundingClientRect().bottom;
  const top = Math.max(box.top, headerBottom);
  const viewport = window.visualViewport;
  const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
  Object.assign(underlay.style, {top: top + "px", left: box.left + "px", width: box.width + "px",
    height: Math.max(0, bottom - top) + "px"});
  page.style.top = (headerBottom - top + (previous?.top || 0)) + "px";
  surface.style.setProperty("--back-swipe-height", Math.max(0, bottom - box.top) + "px");
  underlay.append(page, shade);
  surface.before(underlay);
  const log = page.querySelector(".team-chat-log");
  if (log) log.scrollTop = previous.chatScroll;
  Object.assign(gesture, {underlay, page, shade});
}

function backSwipeLayers(gesture, x) {
  const remaining = 1 - x / gesture.width;
  const layers = [[gesture.surface, {transform: `translate3d(${x}px,0,0)`}]];
  if (gesture.underlay) {
    layers.push([gesture.page, {transform: `translate3d(${-28 * remaining}%,0,0)`}],
      [gesture.shade, {opacity: .32 * remaining}]);
  }
  return layers;
}

async function finishBackSwipe(gesture, back = false) {
  if (!gesture.locked) return;
  const {surface, previous} = gesture;
  backSwipeSettling = true;
  try {
    if (!reduceNavigationMotion.matches && gesture.current()) {
      const end = back ? gesture.width : 0;
      const frames = backSwipeLayers(gesture, end);
      const timing = {duration: back ? 250 : 300, easing: "cubic-bezier(.22,.75,.22,1)", fill: "forwards"};
      const animations = backSwipeLayers(gesture, gesture.offset).map(([node, from], index) =>
        node.animate([from, frames[index][1]], timing));
      await Promise.allSettled(animations.map(animation => animation.finished));
      animations.forEach(animation => animation.cancel());
    }
  } finally {
    gesture.underlay?.remove();
    surface.removeAttribute("data-back-swiping");
    surface.style.removeProperty("transform");
    surface.style.removeProperty("--back-swipe-height");
    backSwipeSettling = false;
  }
  if (back && gesture.current()) {
    gesture.back();
    if (previous) window.scrollTo(0, previous.scroll);
  }
}

function takeBackSwipe() {
  const gesture = backSwipe;
  backSwipe = null;
  document.removeEventListener("touchmove", trackBackSwipe);
  return gesture;
}

function trackBackSwipe(event) {
  const gesture = backSwipe;
  const touch = event.touches[0];
  if (event.touches.length !== 1 || touch.identifier !== gesture.id || !gesture.current()) {
    void finishBackSwipe(takeBackSwipe());
    return;
  }
  const dx = touch.clientX - gesture.x;
  const dy = Math.abs(touch.clientY - gesture.y);
  if (!gesture.locked) {
    if (dx < -10 || (dy > 12 && dy >= dx)) {
      takeBackSwipe();
      return;
    }
    if (dx < 10 || dx < dy * 1.4) return;
    gesture.locked = true;
    if (!reduceNavigationMotion.matches) prepareBackSwipe(gesture);
  }
  if (event.cancelable) event.preventDefault();
  const elapsed = event.timeStamp - gesture.time;
  if (elapsed > 0) gesture.velocity = (touch.clientX - gesture.sample) / elapsed;
  gesture.sample = touch.clientX;
  gesture.time = event.timeStamp;
  gesture.offset = Math.max(0, Math.min(gesture.width, dx));
  if (!reduceNavigationMotion.matches) {
    for (const [node, frame] of backSwipeLayers(gesture, gesture.offset)) Object.assign(node.style, frame);
  }
}

document.addEventListener("touchstart", event => {
  if (event.target.closest?.(".tabs")) return;
  const interrupted = takeBackSwipe();
  if (interrupted?.locked) void finishBackSwipe(interrupted);
  const field = event.target.closest?.("input, textarea, select, video");
  if (backSwipeSettling || event.touches.length !== 1
      || (field && (field === document.activeElement || field.matches("select, video, input[type=range]")))) return;
  const target = backSwipeTarget();
  if (!target || !target.current()) return;
  const touch = event.touches[0];
  backSwipe = {...target, id: touch.identifier, x: touch.clientX, y: touch.clientY,
    width: target.surface.clientWidth, sample: touch.clientX, time: event.timeStamp,
    velocity: 0, offset: 0, locked: false};
  document.addEventListener("touchmove", trackBackSwipe, {passive: false});
}, {passive: true});

document.addEventListener("touchend", event => {
  const gesture = takeBackSwipe();
  if (!gesture?.locked) return;
  if (event.cancelable) event.preventDefault();
  const distance = Math.min(128, gesture.width * .32);
  const flick = gesture.offset >= 48 && gesture.velocity > .48 && event.timeStamp - gesture.time < 85;
  void finishBackSwipe(gesture, gesture.offset >= distance || flick);
}, {passive: false});

document.addEventListener("touchcancel", () => {
  const gesture = takeBackSwipe();
  if (gesture) void finishBackSwipe(gesture);
}, {passive: true});
;
function messageRequest(payload) {
  return {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)};
}

function chatHeader({title, subtitle, avatar, backLabel, back, backPage, openLabel, open}) {
  const header = el("header", "conversation-header");
  header.append(swipeBackButton(button(backLabel, "round-button conversation-back", back, "chevronBack"), backPage));
  const heading = el("h1", "conversation-heading");
  if (!open) {
    heading.textContent = title;
  } else {
    const target = button("", "conversation-target", open);
    target.setAttribute("aria-label", openLabel);
    const text = el("span", "conversation-label");
    text.append(el("strong", "conversation-name", title), el("span", "conversation-subtitle", subtitle));
    target.append(avatar, text, icon("chevronNext"));
    heading.append(target);
  }
  header.append(heading);
  return header;
}

function groupAvatar(room) {
  const avatar = el("span", "group-avatar");
  const tone = [...room.id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 4;
  avatar.dataset.tone = room.state === "closed" ? "closed" : String(tone);
  avatar.append(icon("peak"));
  return avatar;
}

function showRiderSheet(person, own = false) {
  const picture = portrait(person);
  const content = [picture, details(person, own ? null : profileMenuButton(person))];
  if (!own) content.push(friendButton(person));
  showSheet(own ? "Твоя анкета" : "Профиль райдера", ...content);
}

const chatOutboxes = new Map();
const messageTimeout = 15000;

function appendConfirmedMessage(messages, message) {
  if (messages.some(item => item.id === message.id)) return messages;
  return [...messages, message].sort((a, b) => a.id - b.id).slice(-60);
}

async function postChatMessage(route, message, signal) {
  const body = messageRequest({text: message.body, key: message.client_key});
  const endpoint = route + "?compact=1";
  const initialBase = activeApiBase;
  try {
    return await requestAPI(endpoint, {...body, signal}, initialBase);
  } catch (error) {
    if (signal.aborted || !isConnectionError(error) || !window.MINI_APP_API_MANIFEST) throw error;
    await connectAPI("settings", signal, initialBase);
    return requestAPI(endpoint, {...body, signal});
  }
}

function chatOutbox(route) {
  if (!chatOutboxes.has(route)) chatOutboxes.set(route, {route, pending: [], running: false});
  return chatOutboxes.get(route);
}

function queueChatMessage(outbox, message) {
  message.status = "sending";
  message.controller = new AbortController();
  message.timer = setTimeout(() => {
    message.controller.abort();
    message.status = "failed";
    outbox.redraw();
  }, messageTimeout);
  outbox.redraw();
  void sendQueuedMessages(outbox);
}

async function sendQueuedMessages(outbox) {
  if (outbox.running) return;
  outbox.running = true;
  try {
    let message;
    while ((message = outbox.pending.find(item => item.status === "sending"))) {
      const {signal} = message.controller;
      try {
        const data = await postChatMessage(outbox.route, message, signal);
        if (signal.aborted) continue;
        clearTimeout(message.timer);
        outbox.pending = outbox.pending.filter(item => item !== message);
        outbox.apply(data);
        outbox.redraw();
      } catch (error) {
        if (signal.aborted) continue;
        if (error.status === 429) {
          await new Promise(resolve => setTimeout(resolve, 1000));
          continue;
        }
        clearTimeout(message.timer);
        message.status = "failed";
        outbox.redraw();
      }
    }
  } finally {
    outbox.running = false;
  }
}

function updateComposerSend(form, ready) {
  form.querySelector("button").disabled = !ready || !form.querySelector("textarea").value.trim();
}

function messageComposer(label, draft, outbox, {ready, apply, redraw}) {
  Object.assign(outbox, {apply, redraw});
  const form = el("form", "team-compose");
  const input = el("textarea", "");
  input.rows = 1;
  input.maxLength = 500;
  input.placeholder = label;
  input.setAttribute("aria-label", label);
  input.value = draft.text;
  function resizeInput() {
    input.style.height = "auto";
    input.style.height = input.scrollHeight + "px";
  }
  if (draft.text) requestAnimationFrame(resizeInput);
  // Focus on the tap without asking the WebView to scroll the field into view.
  input.onmousedown = event => {
    if (event.button === 0 && document.activeElement !== input) event.preventDefault();
  };
  input.onclick = () => {
    if (document.activeElement !== input) input.focus({preventScroll: true});
  };
  const send = button("Отправить", "round-button", null, "send");
  send.type = "submit";
  send.onpointerdown = event => {
    if (document.activeElement === input) event.preventDefault();
  };
  input.oninput = () => {
    draft.text = input.value;
    resizeInput();
    updateComposerSend(form, ready());
  };
  form.onsubmit = event => {
    event.preventDefault();
    const text = draft.text.trim();
    if (!ready() || !text) return;
    const key = window.crypto.randomUUID?.() || `msg-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const message = {id: key, client_key: key, body: text, self: true, sent_at: new Date().toISOString()};
    draft.text = input.value = "";
    input.style.height = "";
    send.disabled = true;
    outbox.pending.push(message);
    queueChatMessage(outbox, message);
  };
  form.append(input, send);
  updateComposerSend(form, ready());
  return form;
}

let restingViewport = null;
let keyboardSession = false;
let browserTracksKeyboard = false;
let closingKeyboard = null;
let viewportFrame = 0;
let watchViewportUntil = 0;
let observedChatLog = null;
const chatLogPins = new WeakMap();
const chatLogResize = new ResizeObserver(entries => {
  for (const {target: log} of entries) {
    if (chatLogPins.get(log)) log.scrollTop = log.scrollHeight;
  }
});

function syncChatViewport() {
  const viewport = window.visualViewport;
  const top = Math.max(0, viewport?.offsetTop || 0);
  const height = viewport?.height > 1 ? viewport.height : window.innerHeight;
  if (height <= 1) return;
  const stable = Number(telegram?.viewportStableHeight) || 0;
  const focused = Boolean(document.activeElement?.closest(".team-compose"));
  const log = $("home").hidden ? null : $("view").querySelector(".team-chat-log");
  if (log !== observedChatLog) {
    chatLogResize.disconnect();
    observedChatLog = log;
    if (log) chatLogResize.observe(log);
  }
  if (!restingViewport || restingViewport.width !== window.innerWidth || (!focused && !keyboardSession)) {
    restingViewport = {bottom: height + top, stable, width: window.innerWidth};
  }
  // Use Telegram's stable height only if the WebView has yet to report a smaller viewport.
  const measuredLoss = Math.max(0, restingViewport.bottom - height - top);
  const stableLoss = stable > 120 && restingViewport.stable - stable > 64
    ? restingViewport.stable - stable : 0;
  if ((focused || keyboardSession) && measuredLoss > 1) browserTracksKeyboard = true;
  let loss = browserTracksKeyboard ? measuredLoss : stableLoss;
  // iOS can hold the old viewport until the keyboard has fully disappeared.
  // Follow continuous changes directly. For a late resize, bridge the gap from blur.
  if (closingKeyboard) {
    const elapsed = performance.now() - closingKeyboard.start;
    if (focused || !log || loss <= 1 || (elapsed < 50 && loss < closingKeyboard.loss - 1)) {
      closingKeyboard = null;
    } else {
      const progress = Math.min(1, elapsed / 250);
      loss = Math.min(loss, closingKeyboard.loss * (1 - progress) ** 2);
    }
  }
  keyboardSession = focused || Boolean(closingKeyboard) || (keyboardSession && loss > 1);
  if (!keyboardSession) browserTracksKeyboard = false;
  if (!log) {
    $("home").removeAttribute("data-chat-keyboard");
    return;
  }
  const style = $("app").style;
  const visibleHeight = Math.round(height + measuredLoss - loss);
  const values = {"--chat-viewport-top": Math.round(top), "--chat-viewport-height": visibleHeight,
    "--chat-viewport-loss": keyboardSession ? Math.round(loss) : 0};
  for (const [name, value] of Object.entries(values)) {
    if (style.getPropertyValue(name) !== value + "px") style.setProperty(name, value + "px");
  }
  $("home").toggleAttribute("data-chat-keyboard", keyboardSession && loss > 1);
}

function scheduleChatViewport() {
  if (viewportFrame) return;
  viewportFrame = requestAnimationFrame(time => {
    viewportFrame = 0;
    syncChatViewport();
    if (time < watchViewportUntil) scheduleChatViewport();
  });
}

for (const name of ["focusin", "focusout"]) {
  document.addEventListener(name, event => {
    if (!event.target.closest?.(".team-compose")) return;
    if (name === "focusin") {
      closingKeyboard = null;
      syncChatViewport();
    } else if (keyboardSession && !reduceNavigationMotion.matches) {
      const loss = parseFloat($("app").style.getPropertyValue("--chat-viewport-loss"));
      if (loss > 1) closingKeyboard = {start: performance.now(), loss};
    }
    // Some WebViews update the viewport before they dispatch their resize event.
    watchViewportUntil = performance.now() + 500;
    scheduleChatViewport();
  });
}
window.addEventListener("resize", scheduleChatViewport);
window.visualViewport?.addEventListener("resize", scheduleChatViewport);
window.visualViewport?.addEventListener("scroll", scheduleChatViewport);
telegram?.onEvent?.("viewportChanged", scheduleChatViewport);

let keyboardSwipe = null;
document.addEventListener("touchstart", event => {
  keyboardSwipe = null;
  const input = document.activeElement;
  const form = input?.closest(".team-compose");
  if (!form || sheet.open || photoViewer.open || event.touches.length !== 1
      || !$("view").contains(event.target) || form.contains(event.target)) return;
  const touch = event.touches[0];
  keyboardSwipe = {input, x: touch.clientX, y: touch.clientY};
}, {passive: true});
document.addEventListener("touchmove", event => {
  if (!keyboardSwipe || event.touches.length !== 1) return;
  const {input, x, y} = keyboardSwipe;
  const touch = event.touches[0];
  const distance = touch.clientY - y;
  const sideways = Math.abs(touch.clientX - x);
  if (document.activeElement !== input || distance < -10 || (sideways > 16 && sideways >= distance)) {
    keyboardSwipe = null;
    return;
  }
  if (distance >= 44 && distance > sideways * 1.4) {
    keyboardSwipe = null;
    input.blur();
    if (telegram?.isVersionAtLeast?.("9.1")) telegram.hideKeyboard?.();
  }
}, {passive: true});
for (const event of ["touchend", "touchcancel"]) {
  document.addEventListener(event, () => { keyboardSwipe = null; }, {passive: true});
}

function isChatAtLatest(log) {
  return log.scrollHeight - log.clientHeight - log.scrollTop <= 32;
}

function chatIsVisible() {
  return !document.hidden && telegram?.isActive !== false && !sheet.open && !photoViewer.open
    && observedChatLog?.isConnected && observedChatLog.clientHeight > 0 && isChatAtLatest(observedChatLog);
}

function acknowledgeVisibleChat() {
  if (!chatIsVisible()) return;
  if (directThread) void markDirectRead(directThread);
  else if (hasTeamChat(teamRoom)) markTeamRead(teamRoom);
}

document.addEventListener("visibilitychange", acknowledgeVisibleChat);
telegram?.onEvent?.("activated", acknowledgeVisibleChat);
$("sheet").addEventListener("close", acknowledgeVisibleChat);
photoViewer.addEventListener("close", acknowledgeVisibleChat);

function chatLog(label) {
  const log = el("div", "team-chat-log");
  log.setAttribute("aria-label", label);
  chatLogPins.set(log, true);
  log.addEventListener("scroll", () => {
    const pinned = isChatAtLatest(log);
    if (pinned && !chatLogPins.get(log)) acknowledgeVisibleChat();
    chatLogPins.set(log, pinned);
  }, {passive: true});
  return log;
}

function chatDayLabel(timestamp, today) {
  if (timestamp.toDateString() === today.toDateString()) return "Сегодня";
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (timestamp.toDateString() === yesterday.toDateString()) return "Вчера";
  const format = {day: "numeric", month: "long"};
  if (timestamp.getFullYear() !== today.getFullYear()) format.year = "numeric";
  return timestamp.toLocaleDateString("ru-RU", format);
}

function renderChatMessages(log, confirmed, emptyText, {scrollPosition, outbox, members = [], companion, openSender}) {
  const keys = new Set(confirmed.filter(item => item.self && item.client_key).map(item => item.client_key));
  outbox.pending = outbox.pending.filter(item => {
    if (!keys.has(item.client_key)) return true;
    clearTimeout(item.timer);
    item.controller.abort();
    return false;
  });
  const items = [...confirmed, ...outbox.pending];
  const avatars = (companion ? [companion] : members).map(person =>
    [person.public_id, person.name, person.media, person.media_version]);
  const today = new Date();
  const signature = JSON.stringify([today.toDateString(), avatars, items.map(({controller, timer, ...item}) => item)]);
  if (signature === log.dataset.messages) return;
  const initial = log.dataset.messages === undefined;
  const atBottom = isChatAtLatest(log);
  const previousLast = log.lastElementChild?.dataset.messageId;
  log.dataset.messages = signature;
  const messages = [];
  let run;
  let day;
  for (const item of items) {
    const timestamp = new Date(item.sent_at.endsWith("Z") ? item.sent_at : item.sent_at.replace(" ", "T") + "Z");
    const validTime = Number.isFinite(timestamp.getTime());
    if (validTime && day !== timestamp.toDateString()) {
      day = timestamp.toDateString();
      run = null;
      messages.push(el("div", "chat-day", chatDayLabel(timestamp, today)));
    }
    const system = item.kind === "leave";
    const bubble = el("article", system ? "team-system-message" : "team-message" + (item.self ? " own" : ""));
    bubble.dataset.messageId = item.client_key || item.id;
    bubble.append(el("p", "", item.body));
    const meta = el("div", "message-meta");
    if (validTime) {
      meta.append(el("time", "message-time",
        timestamp.toLocaleTimeString("ru-RU", {hour: "2-digit", minute: "2-digit"})));
    }
    if (item.status === "failed") {
      meta.append(button("Не отправлено. Повторить", "message-retry",
        () => queueChatMessage(outbox, item), "messageFailed"));
    } else if (item.self && !system) {
      const label = item.status === "sending" ? "Отправляется" : "Отправлено";
      const status = el("span", "message-state");
      status.title = label;
      status.setAttribute("role", "img");
      status.setAttribute("aria-label", label);
      status.append(icon(item.status === "sending" ? "clock" : "check"));
      meta.append(status);
    }
    bubble.append(meta);
    if (system || item.self) {
      run = null;
      messages.push(bubble);
      continue;
    }
    const sender = companion || members.find(person => person.public_id === item.sender_id);
    const key = sender?.public_id || item.sender_id || item.id;
    if (run?.key !== key) {
      if (!companion && item.name) bubble.prepend(el("strong", "", item.name));
      const row = el("div", "incoming-run");
      row.dataset.tone = String(members.indexOf(sender) % 4);
      const avatar = sender ? button("", "chat-avatar", () => openSender(sender)) : el("span", "chat-avatar");
      if (sender) avatar.setAttribute("aria-label", "Профиль · " + sender.name);
      avatar.append(portrait(sender || {name: item.name || "?"}, true));
      run = {key, stack: el("div", "incoming-stack")};
      row.append(avatar, run.stack);
      messages.push(row);
    }
    run.stack.append(bubble);
  }
  if (!messages.length) {
    const empty = el("div", "chat-empty");
    empty.append(icon(companion ? "chat" : "peak"), el("p", "", emptyText));
    messages.push(empty);
  }
  log.replaceChildren(...messages);
  const last = items[items.length - 1];
  if (initial && scrollPosition !== null) {
    log.scrollTop = scrollPosition;
  } else if (atBottom || (last?.self && String(last.client_key || last.id) !== previousLast)) {
    log.scrollTop = log.scrollHeight;
  }
  chatLogPins.set(log, isChatAtLatest(log));
}
;
let teamSection = "available";
let closedTeamsExpanded = false;
let teamFilters = {date: "", level: "", resort: ""};
let teamList = null;
let loadedTeamQuery = null;
let loadedTeamResort = null;
let teamRoomId = null;
let teamRoom = null;
let teamRevision = 0;
let teamReading = false;
let teamWriting = false;
let teamError = "";
let teamDraft = {text: ""};
let teamOrigin = "rooms";
let teamReadAttempt = null;
let teamInfoOpen = false;
let teamChatScroll = null;
let teamInviteToken = null;
let teamBackPage = null;
let teamInfoBackPage = null;
const teamMemberPlural = new Intl.PluralRules("ru");
let teamHintShown = false;
let teamHintTimer;

function dismissTeamHint() {
  clearTimeout(teamHintTimer);
  view.querySelector(".team-create-hint")?.remove();
}

document.addEventListener("pointerdown", event => {
  if (!event.target.closest(".team-create-hint")) dismissTeamHint();
}, {passive: true});

function renderTeamHint(heading) {
  if (teamHintShown || teamSection !== "available") return;
  teamHintShown = true;
  const hint = button("Нажми на +, чтобы создать свою команду.", "team-create-hint", dismissTeamHint);
  hint.setAttribute("aria-label", hint.textContent + " Скрыть подсказку");
  let start;
  hint.addEventListener("pointerdown", event => {
    start = {x: event.clientX, y: event.clientY};
    hint.setPointerCapture(event.pointerId);
    event.stopPropagation();
  });
  hint.addEventListener("pointermove", event => {
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12) dismissTeamHint();
  });
  heading.append(hint);
  teamHintTimer = setTimeout(dismissTeamHint, 6500);
}

function teamRequest(route, params = {}) {
  return withDeadline(null, 8000, signal => requestAPI(route, {...params, signal}));
}

function renderRooms() {
  if (!settings.teams || previewMode) return renderDemoRooms();
  view.querySelector(".meetings-title")?.remove();
  const area = el("section", "team-content");
  area.id = "team-content";
  view.append(area);
  drawTeams();
  void refreshTeams();
}

function clearTeamSelection() {
  teamRoomId = null;
  teamRoom = null;
  teamError = "";
  teamDraft = {text: ""};
  teamOrigin = "rooms";
  teamReadAttempt = null;
  teamInfoOpen = false;
  teamChatScroll = null;
  teamInviteToken = null;
  teamBackPage = null;
  teamInfoBackPage = null;
  teamRevision++;
  teamReading = false;
}

function openTeam(id, origin = "rooms", data, inviteToken = null) {
  dismissTeamHint();
  if (teamRoomId !== id) {
    clearTeamSelection();
    if ((tab === "rooms" && origin === "rooms")
        || (tab === "meetings" && origin === "messages" && meetingSection === "groups")) {
      teamBackPage = captureBackPage();
    }
  }
  teamRoomId = id;
  teamOrigin = origin;
  teamInviteToken = inviteToken;
  if (tab !== "rooms") void openTab("rooms", data);
  else {
    window.scrollTo(0, 0);
    drawTeams();
    void refreshTeams();
  }
}

function openTeamList(section = teamSection) {
  dismissTeamHint();
  const origin = teamOrigin;
  if (section !== teamSection) closedTeamsExpanded = false;
  teamSection = section;
  clearTeamSelection();
  if (origin === "messages") return openTab("meetings", undefined, "groups");
  window.scrollTo(0, 0);
  drawTeams();
  void refreshTeams();
}

function openTeamSearch() {
  if (tab === "rooms" && teamRoomId) clearTeamSelection();
  teamSection = "available";
  window.scrollTo(0, 0);
  return openTab("rooms");
}

function teamSearchQuery() {
  const filters = {...teamFilters, resort: teamSearchResort()};
  return new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString();
}

async function refreshTeams() {
  if (!$("team-content") || teamWriting) return;
  const revision = ++teamRevision;
  teamReading = true;
  const query = teamSearchQuery();
  const resort = home.profile.resort;
  const route = teamRoomId ? "teams/" + teamRoomId + teamInviteQuery() : "teams?" + query;
  const currentList = loadedTeamQuery === query && loadedTeamResort === resort;
  const previous = teamRoomId ? teamRoom : currentList ? teamList : null;
  try {
    const data = await teamRequest(versionedRoute(route, previous?.version));
    if (revision !== teamRevision || tab !== "rooms") return;
    if (!teamRoomId && (query !== teamSearchQuery() || resort !== home.profile.resort)) return;
    if (data.unchanged && !teamError) {
      if (hasTeamChat(teamRoom) && !teamInfoOpen) updateTeamChat($("team-content"), teamRoom);
      return true;
    }
    if (data.unchanged) {
      teamError = "";
      drawTeams();
      return true;
    }
    const changed = Boolean(teamError) || JSON.stringify(data) !== JSON.stringify(previous);
    teamError = "";
    if (teamRoomId) teamRoom = data;
    else {
      teamList = data;
      loadedTeamQuery = query;
      loadedTeamResort = resort;
    }
    if (changed) drawTeams();
    else if (hasTeamChat(teamRoom) && !teamInfoOpen) updateTeamChat($("team-content"), teamRoom);
    return true;
  } catch (error) {
    if (revision !== teamRevision || tab !== "rooms") return;
    if (teamRoomId && error.status === 404) {
      toast(error.message);
      openTeamList();
      return;
    }
    if (teamError !== error.message) {
      teamError = error.message || "Не удалось обновить команды.";
      drawTeams();
    }
  } finally {
    if (revision === teamRevision) teamReading = false;
  }
}

async function openRiderSearch(event) {
  const control = event.currentTarget;
  control.disabled = true;
  try {
    if (!await refreshTeams() || !control.isConnected || teamList?.has_open_teams !== false) return;
    teamSearchBackPage = captureBackPage();
    await openTab("search");
  } finally {
    control.disabled = false;
  }
}

function teamInviteQuery() {
  return teamInviteToken ? "?invite=" + encodeURIComponent(teamInviteToken) : "";
}

async function openTeamInviteLink(data, token) {
  try {
    const room = await teamRequest("team-invites/" + token);
    openTeam(room.id, "messages", data, token);
  } catch (error) {
    await openTab("meetings", data, "groups");
    toast(error.message || "Не удалось открыть приглашение.");
  }
}

async function teamOperation(id, operation, payload = {}, onSuccess, onError = toast) {
  if (teamWriting) return;
  teamWriting = true;
  teamReading = false;
  teamRevision++;
  try {
    const route = id ? `teams/${id}/${operation}` : "teams";
    const data = await teamRequest(route, {method: "POST",
      headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)});
    onSuccess?.();
    teamError = "";
    if (tab !== "rooms" || (id && teamRoomId !== id)) return data;
    if (data.left) {
      teamWriting = false;
      openTeamList("mine");
      return data;
    }
    if (operation === "join") {
      home.team_invites = (home.team_invites || []).filter(invite => invite.id !== id);
      messageNoticesRevision++;
      updateMessageBadge();
    }
    teamRoom = data;
    teamRoomId = data.id;
    drawTeams();
    return data;
  } catch (error) {
    if (operation !== "seen") onError(error.message || "Не удалось сохранить изменение.");
  } finally {
    teamWriting = false;
  }
}

let lastTeamPoll = 0;
setInterval(() => {
  const delay = hasTeamChat(teamRoom) && !teamInfoOpen ? 2300 : 4900;
  if (tab === "rooms" && !document.hidden && !sheet.open && !teamReading && Date.now() - lastTeamPoll >= delay) {
    lastTeamPoll = Date.now();
    void refreshTeams();
  }
}, 2500);

function teamDate(value) {
  return formatDate(value).slice(0, 5);
}

function teamSearchResort() {
  const current = home.profile.resort;
  const group = resortGroup(current);
  if (!group || !Object.keys(group.zones).length) return "";
  const selected = teamFilters.resort;
  return resortGroup(selected) === group ? selected : current;
}

function teamLevel(level) {
  return options.level[level] || "Любой уровень";
}

function teamLevelSelect(value, anyLabel) {
  const select = el("select", "");
  select.append(new Option(anyLabel, ""),
    ...Object.entries(options.level).map(([id, label]) => new Option(label, id)));
  select.value = value;
  return select;
}

function drawTeams() {
  const area = $("team-content");
  if (!area) return;
  const room = teamRoom || teamChatPreview();
  const canChat = hasTeamChat(room);
  if (canChat && !teamInfoOpen && area.querySelector(".team-chat")?.dataset.team === teamRoomId) {
    updateTeamChat(area, room);
    return;
  }
  const info = area.querySelector(".team-info");
  if (teamRoom && (teamInfoOpen || !canChat) && info?.dataset.team === teamRoomId) {
    updateTeamInfo(info, teamRoom);
    return;
  }
  if (teamRoomId) {
    area.replaceChildren();
    syncChatViewport();
    return renderTeamDetail(area);
  }

  // Keep the heading attached while the list loads so the tip animates only once.
  let list = area.querySelector(":scope > .team-list-content");
  if (!list) {
    list = el("div", "team-list-content");
    area.replaceChildren(renderTeamHeading(), list);
  }
  syncChatViewport();
  const group = resortGroup(home.profile.resort);
  area.querySelector(".team-destination-name").textContent = group?.name || options.resort[home.profile.resort];
  renderTeamHint(area.firstElementChild);
  list.replaceChildren();
  renderTeamList(list, group);
}

function renderTeamHeading() {
  const heading = el("div", "team-heading");
  const headingText = el("div", "");
  headingText.append(el("h1", "meetings-title", "Поиск команд"));
  const resort = el("p", "team-destination");
  resort.append(icon("pin"), el("span", "team-destination-name"));
  headingText.append(resort);
  heading.append(headingText,
    button("Создать команду", "round-button team-create", showTeamBuilder, "plus"));
  return heading;
}

function renderTeamList(area, group) {
  const tabs = el("div", "filters team-tabs notice-filters");
  for (const [section, label] of [["available", "Поиск"], ["mine", "Мои команды"]]) {
    const control = button(label, "notice-filter", () => openTeamList(section));
    control.setAttribute("aria-pressed", String(teamSection === section));
    tabs.append(control);
  }
  area.append(tabs);
  if (teamSection === "available") {
    const filters = el("div", "team-filters");
    const date = el("select", "");
    date.append(new Option("Все даты", ""));
    if (teamList) {
      teamDates().forEach(({value, label}, index) =>
        date.append(new Option(index < 2 ? label : teamDate(value), value)));
    }
    date.value = teamFilters.date;
    const level = teamLevelSelect(teamFilters.level, "Уровень");
    const controls = [["date", "Дата", date], ["level", "Уровень", level]];
    const zones = Object.entries(group?.zones || {});
    if (zones.length) {
      const zone = el("select", "");
      zone.append(new Option("Все зоны", group.all), ...zones.map(([code, name]) => new Option(name, code)));
      zone.value = teamSearchResort();
      controls.push(["resort", "Зона катания", zone]);
    }
    for (const [key, label, select] of controls) {
      select.setAttribute("aria-label", label);
      const field = el("label", "team-filter");
      field.append(select, icon("chevronNext"));
      field.classList.toggle("active", select.selectedIndex > 0);
      filters.append(field);
      select.onchange = () => {
        field.classList.toggle("active", select.selectedIndex > 0);
        teamFilters[key] = select.value;
        drawTeams();
        void refreshTeams();
      };
    }
    area.append(filters);
  }
  if (teamError) {
    area.append(el("p", "sheet-caption", teamError), button("Повторить", "choice", refreshTeams));
    return;
  }
  if (!teamList || loadedTeamQuery !== teamSearchQuery() || loadedTeamResort !== home.profile.resort) {
    area.append(el("p", "sheet-caption", "Загружаем команды…"));
    return;
  }
  const rooms = teamList[teamSection];
  if (!rooms.length) {
    if (teamSection === "mine") {
      area.append(listEmpty("peak", "У тебя пока нет команд", "Найди компанию на склоне или собери свою.",
        "Найти команду", () => openTeamList("available")));
    } else if (teamList.has_open_teams === false) {
      area.append(listEmpty("peak", "Пока нет открытых команд", "Можно найти компанию среди райдеров.",
        "Поиск райдеров", openRiderSearch));
    } else {
      area.append(el("p", "sheet-caption", "Нет команд по этим фильтрам. Попробуй изменить условия поиска."));
    }
    return;
  }
  const open = room => openTeam(room.id);
  if (teamSection === "available") return renderTeamCards(area, rooms, teamList.first_date, open);

  const active = rooms.filter(room => room.state !== "closed").sort((a, b) => a.date.localeCompare(b.date));
  const closed = rooms.filter(room => room.state === "closed").sort((a, b) => b.date.localeCompare(a.date));
  renderTeamCards(area, active, teamList.first_date, open);
  if (closed.length) {
    const archive = closedGroupList(closed.length, closedTeamsExpanded, expanded => { closedTeamsExpanded = expanded; });
    renderTeamCards(archive, closed, teamList.first_date, open);
    area.append(archive);
  }
}

function renderTeamCards(area, rooms, today, onOpen) {
  const byDay = new Map();
  for (const room of rooms) {
    if (!byDay.has(room.date)) byDay.set(room.date, []);
    byDay.get(room.date).push(room);
  }
  for (const [date, entries] of byDay) {
    const day = new Date(date + "T12:00:00Z");
    const distance = (Date.parse(date) - Date.parse(today)) / 86400000;
    const weekday = day.toLocaleDateString("ru-RU", {timeZone: "UTC", weekday: "long"});
    const relative = ["Сегодня", "Завтра"][distance] || weekday[0].toUpperCase() + weekday.slice(1);
    const heading = el("h2", "list-label", relative);
    heading.append(el("span", "", day.toLocaleDateString("ru-RU", {timeZone: "UTC", day: "numeric", month: "long"})));
    area.append(heading);
    for (const room of entries) {
      const row = onOpen ? button("", "team-room-link", () => onOpen(room)) : el("article", "team-room-link");
      const summary = el("span", "team-summary");
      const copy = el("span", "team-copy");
      const group = resortGroup(room.resort);
      const zone = group?.zones[room.resort] || group?.name || options.resort[room.resort];
      const location = onOpen && teamSection === "mine" ? options.resort[room.resort] : zone;
      copy.append(el("strong", "", room.title), el("span", "", location));
      summary.append(groupAvatar(room), copy);
      if (onOpen) summary.append(icon("chevronNext"));
      const meta = el("span", "team-meta");
      const level = el("span", "team-skill", teamLevel(room.level));
      level.prepend(icon("level"));
      meta.append(level, roomAvailability(room));
      row.append(summary, meta);
      area.append(row);
    }
  }
}

function roomAvailability(room) {
  if (room.state === "closed") return el("span", "team-seats", "Закрыта");
  if (room.state === "chat") return el("span", "team-seats assembled", "Команда собрана");
  if (room.joined) {
    const status = teamSection === "mine" ? "Идёт набор" : "Ты в команде";
    return el("span", "team-seats assembled", `${status} · ${room.size}/${room.capacity}`);
  }
  const seats = el("span", "team-seats");
  const free = room.free_seats ?? room.capacity - room.size - (room.reserved_count || 0);
  const meter = el("span", "seat-meter");
  meter.setAttribute("aria-hidden", "true");
  for (let i = 0; i < room.capacity; i++) {
    const state = i < room.size ? "taken" : i < room.capacity - free ? "pending" : "";
    meter.append(el("i", state));
  }
  const noun = {one: "место", few: "места", many: "мест"}[teamMemberPlural.select(free)];
  const label = free ? `Ещё ${free} ${noun}` : "Мест нет";
  seats.append(meter, el("span", "", label));
  seats.title = `Участников ${room.size} из ${room.capacity} · Свободно ${free}`;
  seats.setAttribute("aria-label", seats.title);
  return seats;
}

async function showTeamBuilder() {
  if (!teamList || teamReading || teamError) {
    const loading = el("p", "sheet-caption", "Проверяем свободные даты…");
    showSheet("Создать команду", loading);
    await refreshTeams();
    if (!loading.isConnected || !sheet.open) return;
    if (!teamList || teamError) {
      loading.textContent = teamError || "Не удалось загрузить даты.";
      $("sheet-body").append(button("Повторить", "choice", () => {
        sheet.close();
        void showTeamBuilder();
      }));
      return;
    }
    sheet.close();
  }
  const profile = home.profile.resort;
  const group = resortGroup(profile);
  const zones = Object.entries(group?.zones || {});
  const dates = teamDates();
  const free = dates.filter(day => !day.busy);
  if (!free.length) {
    showSheet("Создать команду", el("p", "sheet-caption", "Ты уже состоишь в командах на все доступные даты."),
      button("Мои команды", "primary", () => {
        sheet.close();
        openTeamList("mine");
      }));
    return;
  }
  const selected = free.find(day => day.value === teamFilters.date) || free[0];
  const zone = [teamSearchResort(), profile].find(code => group?.zones[code]);
  const draft = {date: selected.value, resort: zones.length ? zone || "" : profile,
    capacity: 4, level: teamFilters.level || null};
  const form = el("form", "team-builder");
  const fields = el("div", "builder-scroll");
  const location = el("p", "builder-place", group?.name || options.resort[profile]);
  location.prepend(icon("pin"));
  fields.append(location);

  const days = el("div", "builder-days");
  for (const day of dates.slice(0, 2)) {
    const choice = button(day.label, "builder-day", () => {
      draft.date = day.value;
      update();
    });
    choice.dataset.date = day.value;
    choice.disabled = day.busy;
    choice.append(el("small", "", day.busy ? "В команде" : day.pretty));
    days.append(choice);
  }
  const more = el("label", "builder-day");
  const caption = el("span", "", "Другая дата");
  const otherDate = el("small", "");
  const calendar = el("select", "");
  calendar.setAttribute("aria-label", "Другая дата катания");
  const blank = new Option("Выбрать дату", "");
  blank.disabled = true;
  calendar.append(blank);
  for (const day of dates.slice(2)) {
    const option = new Option(day.label + ", " + day.pretty + (day.busy ? " · в команде" : ""), day.value);
    option.disabled = day.busy;
    calendar.append(option);
  }
  calendar.disabled = dates.slice(2).every(day => day.busy);
  calendar.onchange = () => {
    draft.date = calendar.value;
    update();
  };
  more.append(caption, otherDate, calendar);
  days.append(more);
  fields.append(days);

  const preferences = el("div", "builder-settings");
  if (zones.length) {
    const select = el("select", "");
    const placeholder = new Option("Выбрать", "");
    placeholder.disabled = true;
    select.append(placeholder, ...zones.map(([id, label]) => new Option(label, id)));
    select.value = draft.resort;
    select.onchange = () => {
      draft.resort = select.value;
      update();
    };
    preferences.append(builderSetting("Зона катания", "peak", select));
  }
  const level = teamLevelSelect(draft.level || "", "Любой");
  level.onchange = () => {
    draft.level = level.value || null;
    update();
  };
  preferences.append(builderSetting("Уровень", "level", level));
  fields.append(preferences);

  const sizes = el("div", "builder-sizes");
  sizes.setAttribute("role", "group");
  sizes.setAttribute("aria-label", "Размер команды вместе с тобой");
  for (let count = 2; count <= 6; count++) {
    sizes.append(button(String(count), "builder-size", () => {
      draft.capacity = count;
      update();
    }));
  }
  const heading = el("div", "builder-heading", "Участники");
  heading.append(el("small", "", "Включая тебя"));
  const name = el("input", "builder-name");
  name.maxLength = 48;
  name.enterKeyHint = "done";
  name.setAttribute("aria-label", "Название команды");
  name.placeholder = "Катаемся вместе";
  name.oninput = () => { error.textContent = ""; };
  const title = el("label", "builder-heading", "Название");
  title.htmlFor = name.id = "team-name";
  title.append(el("small", "", "Необязательно"));
  fields.append(heading, sizes, title, name);

  const error = el("p", "builder-error");
  error.setAttribute("role", "alert");
  const create = el("button", "primary", "Создать команду");
  create.type = "submit";
  function update() {
    error.textContent = "";
    for (const choice of days.querySelectorAll("button")) {
      choice.setAttribute("aria-pressed", String(choice.dataset.date === draft.date));
    }
    const other = dates.slice(2).find(day => day.value === draft.date);
    more.classList.toggle("selected", Boolean(other));
    calendar.value = other?.value || "";
    caption.textContent = other?.label || "Другая дата";
    otherDate.textContent = other?.pretty || "";
    if (!other) otherDate.append(icon("date"));
    for (const choice of sizes.children) {
      choice.setAttribute("aria-pressed", String(Number(choice.textContent) === draft.capacity));
    }
    create.disabled = !draft.resort;
    create.textContent = draft.resort ? "Создать команду" : "Выбери зону катания";
  }
  form.onsubmit = async event => {
    event.preventDefault();
    if (create.disabled || teamWriting) return;
    name.blur();
    error.textContent = "";
    create.disabled = true;
    fields.inert = true;
    create.textContent = "Создаём…";
    try {
      await teamOperation(null, null, {...draft, title: name.value.trim()}, () => {
        if (form.isConnected && sheet.open) sheet.close();
      }, message => { error.textContent = message; });
    } finally {
      fields.inert = false;
      create.disabled = false;
      create.textContent = "Создать команду";
    }
  };
  form.append(fields, error, create);
  update();
  showSheet("Создать команду", form);
}

function builderSetting(label, symbol, select) {
  const row = el("label", "builder-setting");
  select.setAttribute("aria-label", label);
  row.append(icon(symbol), el("span", "", label), select, icon("chevronNext"));
  return row;
}

function teamDates() {
  const dates = [];
  const busy = new Set(teamList.mine.filter(room => room.state !== "closed").map(room => room.date));
  const day = new Date(teamList.first_date + "T12:00:00Z");
  while (day.toISOString().slice(0, 10) <= teamList.last_date) {
    const value = day.toISOString().slice(0, 10);
    const label = ["Сегодня", "Завтра"][dates.length] || day.toLocaleDateString("ru-RU", {weekday: "long", timeZone: "UTC"});
    const pretty = day.toLocaleDateString("ru-RU", {day: "numeric", month: "short", timeZone: "UTC"});
    dates.push({value, label, pretty, busy: busy.has(value)});
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return dates;
}

function hasTeamChat(room) {
  return Boolean(room?.joined && room.state !== "closed");
}

function teamChatPreview() {
  if (!teamRoomId || teamInviteToken) return null;
  return home.group_dialogs?.find(room => room.id === teamRoomId)
    || teamList?.mine.find(room => room.id === teamRoomId);
}

function showTeamInfo(open) {
  if (open) {
    teamChatScroll = view.querySelector(".team-chat-log").scrollTop;
    teamInfoBackPage = captureBackPage();
  } else {
    teamInfoBackPage = null;
  }
  teamInfoOpen = open;
  drawTeams();
  if (open) window.scrollTo(0, 0);
  if (!open) teamChatScroll = null;
}

function renderTeamDetail(area) {
  const backLabel = teamOrigin === "messages" ? "К сообщениям" : "К командам";
  const back = () => openTeamList();
  const room = teamRoom || teamChatPreview();
  const infoHeader = () => chatHeader({title: "О команде", backLabel: "К переписке",
    backPage: teamInfoBackPage, back: () => showTeamInfo(false)});
  if (!teamRoom && (teamInfoOpen || !hasTeamChat(room))) {
    area.append(teamInfoOpen ? infoHeader() : chatHeader({title: "Команда", backLabel, back, backPage: teamBackPage}));
    area.append(el("p", "sheet-caption", teamError || "Загружаем комнату…"));
    if (teamError) area.append(button("Повторить", "choice", refreshTeams));
    return;
  }
  if (teamInfoOpen || !hasTeamChat(room)) {
    const header = hasTeamChat(room)
      ? infoHeader()
      : chatHeader({title: "О команде", backLabel, back, backPage: teamBackPage});
    const info = el("section", "team-info");
    info.dataset.team = room.id;
    area.append(header, info);
    updateTeamInfo(info, room);
    return;
  }
  const subtitle = teamChatSubtitle(room);
  area.append(chatHeader({title: room.title, subtitle, avatar: groupAvatar(room), backLabel, back, backPage: teamBackPage,
    openLabel: "Открыть информацию о команде · " + room.title, open: () => showTeamInfo(true)}));
  const chat = el("section", "team-chat");
  chat.dataset.team = room.id;
  const status = el("p", "sheet-caption team-chat-status");
  status.hidden = true;
  const finish = button("Завершить набор", "team-finish", () => {
    if (teamRoom?.id === room.id) finishTeamRecruiting(teamRoom);
  });
  finish.prepend(icon("check"));
  finish.hidden = true;
  const log = chatLog("Сообщения команды");
  const isCurrent = () => tab === "rooms" && teamRoomId === room.id;
  const outbox = chatOutbox(`teams/${room.id}/message`);
  chat.append(status, finish, el("div", "team-tip-area"), log,
    messageComposer("Сообщение команде", teamDraft, outbox, {
      ready: () => teamRoom?.id === room.id && hasTeamChat(teamRoom),
      apply(data) {
        if (!isCurrent() || teamWriting) return;
        teamRoom = data.message
          ? {...teamRoom, version: null,
            readableThrough: teamRoom.readableThrough ?? teamRoom.messages.at(-1)?.id ?? 0,
            messages: appendConfirmedMessage(teamRoom.messages, data.message)}
          : data;
        teamError = "";
        teamRevision++;
        teamReading = false;
      },
      redraw() {
        if (isCurrent()) drawTeams();
      },
    }));
  area.append(chat);
  syncChatViewport();
  updateTeamChat(area, room);
}

function teamChatSubtitle(room) {
  if (room.state === "open") {
    const status = room.reserved_count ? `Ждём ответа (${room.reserved_count})` : "Идёт набор";
    return `${room.size} из ${room.capacity} · ${status}`;
  }
  const noun = teamMemberPlural.select(room.size);
  return room.size + " " + ({one: "участник", few: "участника", many: "участников"}[noun] || "участника")
    + " · Набор завершён";
}

function updateTeamInfo(info, room) {
  const reserved = room.reserved_places || [];
  const signature = JSON.stringify([room.title, room.date, room.resort, room.level, room.capacity,
    room.state, room.members, room.size, room.can_join, room.invited, room.can_invite,
    room.reserved_count, room.reserved_for_you, reserved]);
  if (info.dataset.signature === signature) return;
  info.dataset.signature = signature;
  const overview = el("div", "team-overview");
  const group = resortGroup(room.resort);
  overview.dataset.resort = group?.all || "";
  const state = el("span", "team-state", {open: "Идёт набор", chat: "Набор завершён", closed: "Команда закрыта"}[room.state]);
  state.dataset.state = room.state;
  const location = el("p", "team-location", options.resort[room.resort] || group?.name);
  location.prepend(icon("pin"));
  const details = el("div", "team-trip-details");
  const date = new Date(room.date + "T12:00:00Z");
  const day = el("span", "", date.toLocaleDateString("ru-RU", {timeZone: "UTC", day: "numeric", month: "long"}));
  day.prepend(icon("date"));
  const skill = el("span", "", room.level ? teamLevel(room.level) + " уровень" : teamLevel(room.level));
  skill.prepend(icon("level"));
  details.append(day, skill);
  overview.append(state, el("h2", "team-room-title", room.title), location, details);
  const members = el("section", "team-roster");
  const rosterHeading = el("div", "team-roster-heading");
  const rosterTitle = el("h3", "sheet-section-title", "Участники");
  rosterTitle.append(el("span", "", `${room.size} из ${room.capacity}`));
  rosterHeading.append(rosterTitle);
  if (room.can_invite) {
    rosterHeading.append(button("Пригласить участников", "round-button team-invite-button",
      () => showTeamInviteOptions(room), "plus"));
  }
  members.append(rosterHeading);
  for (const member of room.members) {
    const name = el("span", "member-name", member.name);
    const item = button("", "team-member", () => {
      if (member.self) showRiderSheet(home.profile, true);
      else void showTeamMember(room, member);
    });
    item.append(portrait(member.self ? home.profile : {...member, invite_token: teamInviteToken}, true), name);
    if (member.self) name.append(el("small", "", " · Ты"));
    if (member.host) item.append(el("small", "member-host", "Создатель"));
    item.setAttribute("aria-label", "Анкета · " + member.name);
    item.append(icon("chevronNext"));
    members.append(item);
  }
  for (const place of reserved) {
    const row = el("div", "team-member team-reserved");
    const pending = el("span", "member-pending");
    pending.append(icon("clock"));
    const label = el("span", "member-name", place.name);
    label.append(el("small", "", "Запрос отправлен"));
    row.append(pending, label);
    if (place.can_cancel) {
      row.append(button("Отменить запрос · " + place.name, "round-button team-release",
        () => confirmReleaseTeamPlace(room, place), "pass"));
    }
    members.append(row);
  }
  if (!room.joined && room.reserved_count && !room.reserved_for_you) {
    members.append(el("p", "sheet-caption team-reservation-caption", "Запросов без ответа · " + room.reserved_count));
  }
  info.replaceChildren(overview, members);
  if (room.state === "closed") return;
  const actions = el("section", "team-room-actions");
  if (room.host && room.state === "open") {
    const start = button("Завершить набор", "primary", () => finishTeamRecruiting(room));
    start.disabled = room.size < 2;
    actions.append(start, button("Отменить комнату", "choice team-danger", () => confirmTeamExit(room, "cancel")));
  } else if (room.joined) {
    actions.append(button("Выйти из команды", "choice team-danger", () => confirmTeamExit(room, "leave")));
  } else {
    const join = button("Присоединиться", "primary", () => teamOperation(room.id, "join", {invite: teamInviteToken}));
    join.disabled = !room.can_join;
    if (room.invited) actions.append(el("p", "sheet-caption team-reserved-for-you", "Тебе отправили запрос на вступление."));
    actions.append(join);
    if (!room.can_join) {
      const reason = room.level && room.level !== home.profile.level
        ? "Для этой команды выбран другой уровень." : room.free_seats === 0 && !room.reserved_for_you
          ? "Свободных мест сейчас нет." : "На эту дату ты уже в команде.";
      actions.append(el("p", "sheet-caption", reason));
    }
    if (room.invited) actions.append(button("Отклонить приглашение", "choice", () => declineTeamInvitation(room)));
    else actions.append(el("p", "sheet-caption", "Вступи в команду, чтобы открыть чат."));
  }
  info.append(actions);
}

function showTeamInviteOptions(room) {
  const friends = button("Выбрать из друзей", "sheet-action", () => showTeamInviteFriends(room));
  const share = button("Поделиться ссылкой в Telegram", "sheet-action", async () => {
    share.disabled = true;
    try {
      const {link, title} = await teamRequest(`teams/${room.id}/invite-link`, messageRequest({}));
      if (share.isConnected) openTelegramShare(link, `Присоединяйся к команде «${title}» в Stoker!`);
    } catch (error) {
      toast(error.message || "Не удалось создать ссылку.");
    } finally {
      share.disabled = false;
    }
  });
  showSheet("Пригласить в команду", friends, share);
}

function showTeamInviteFriends(room) {
  const members = new Set([...room.members, ...(room.reserved_places || [])].map(member => member.public_id));
  const eligible = (home.friends || []).filter(person => !members.has(person.public_id)
    && (!room.level || room.level === person.level));
  const back = button("← Назад", "text-button picker-back", backSheet);
  const list = el("div", "friends-list");
  for (const person of eligible) {
    const row = button("", "friend-row", async () => {
      row.disabled = true;
      try {
        const {sent} = await teamRequest(`teams/${room.id}/invite-friend`, messageRequest({target: person.public_id}));
        const status = sent ? "Запрос отправлен" : "Запрос уже отправлялся";
        label.replaceChildren(el("strong", "", person.name), el("span", "", status));
        row.setAttribute("aria-label", status + " · " + person.name);
        if (teamRoomId === room.id) void refreshTeams();
      } catch (error) {
        row.disabled = false;
        toast(error.message || "Не удалось отправить приглашение.");
      }
    });
    const label = el("span", "meeting-text");
    label.append(el("strong", "", person.name));
    row.setAttribute("aria-label", "Пригласить · " + person.name);
    row.append(portrait(person, true), label, icon("plus"));
    list.append(row);
  }
  if (!eligible.length) list.append(el("p", "sheet-caption", "Среди друзей пока нет подходящих участников."));
  showSheet("Пригласить друга", back, list);
}

function confirmReleaseTeamPlace(room, place) {
  showSheet("Отменить запрос?", el("p", "sheet-caption", "После отмены место снова станет доступно."),
    button("Отменить запрос", "sheet-action danger", () =>
      teamOperation(room.id, "cancel-invite", {target: place.public_id}, () => sheet.close())));
}

function finishTeamRecruiting(room) {
  const warning = room.reserved_count ? " Запросы без ответа будут отменены." : "";
  showSheet("Завершить набор?", el("p", "sheet-caption",
    "Новые участники больше не смогут вступить. Все в команде получат уведомление." + warning),
    button("Завершить набор", "primary", () =>
      teamOperation(room.id, "start", {release_reservations: Boolean(room.reserved_count)}, () => sheet.close())));
}

async function declineTeamInvitation(room) {
  try {
    await teamRequest(`teams/${room.id}/decline-invite`, messageRequest({}));
    home.team_invites = (home.team_invites || []).filter(invite => invite.id !== room.id);
    messageNoticesRevision++;
    openTeamList();
  } catch (error) {
    toast(error.message || "Не удалось отклонить приглашение.");
  }
}

async function showTeamMember(room, member) {
  const pending = el("p", "sheet-caption", "Загружаем анкету…");
  showSheet("Профиль участника", pending);
  try {
    const person = await teamRequest(`teams/${room.id}/riders/${member.public_id}` + teamInviteQuery());
    if (!pending.isConnected || !sheet.open || teamRoomId !== room.id) return;
    showRiderSheet({...person, invite_token: teamInviteToken});
  } catch (error) {
    if (pending.isConnected && sheet.open) pending.textContent = error.message || "Не удалось открыть анкету.";
  }
}

function confirmTeamExit(room, operation) {
  const label = operation === "cancel" ? "Отменить комнату" : "Выйти из команды";
  showSheet(label + "?", button(label, "sheet-action danger", () =>
    teamOperation(room.id, operation, {}, () => sheet.close())));
}

function updateTeamChat(area, room) {
  const chat = area.querySelector(".team-chat");
  chat.classList.toggle("recruiting", room.state === "open");
  const subtitle = area.querySelector(".conversation-subtitle");
  const label = teamChatSubtitle(room);
  if (subtitle.textContent !== label) subtitle.textContent = label;
  const status = area.querySelector(".team-chat-status");
  const ready = Boolean(teamRoom);
  chat.querySelector(".team-finish").hidden = !(ready && room.host && room.state === "open" && room.size >= 2);
  status.textContent = teamError || (ready ? "" : "Загружаем чат…");
  status.hidden = !status.textContent;
  updateComposerSend(chat.querySelector("form"), ready);
  if (!ready) return;
  const tip = area.querySelector(".team-tip-area");
  if (room.travel_tip && !tip.childElementCount) {
    const box = el("aside", "team-travel-tip");
    const close = button("Скрыть подсказку", "round-button", () => teamOperation(room.id, "hide_tip"), "pass");
    box.append(icon("pin"), el("p", "", "Едете из одного района? Можно разделить стоимость такси или поехать на одной машине."), close);
    tip.append(box);
  } else if (!room.travel_tip) tip.replaceChildren();

  const log = area.querySelector(".team-chat-log");
  renderChatMessages(log, room.messages, "Договоритесь, где и во сколько встретитесь.",
    {scrollPosition: teamChatScroll, outbox: chatOutbox(`teams/${room.id}/message`),
      members: room.members, openSender: member => showTeamMember(room, member)});
  markTeamRead(room);
}

function markTeamRead(room) {
  if (!chatIsVisible() || teamInfoOpen) return;
  const through = room.readableThrough ?? room.messages.at(-1)?.id ?? 0;
  const joinsThrough = room.last_join_id || 0;
  if ((through > (room.read_through || 0) || joinsThrough > (room.join_read_through || 0)
      || (room.state === "chat" && !room.seen_chat))
      && !teamReadAttempt) {
    const attempt = {room: room.id};
    teamReadAttempt = attempt;
    void teamRequest(`teams/${room.id}/seen?compact=1`, messageRequest({through, joins_through: joinsThrough})).then(data => {
      if (teamRoom?.id !== attempt.room) return;
      messageNoticesRevision++;
      teamRoom.read_through = Math.max(teamRoom.read_through || 0, data.read_through || 0);
      teamRoom.join_read_through = Math.max(teamRoom.join_read_through || 0, data.join_read_through || 0);
      teamRoom.seen_chat ||= data.seen_chat;
      home.team_notices = (home.team_notices || []).filter(notice => notice.id !== room.id
        || (notice.kind === "join" ? notice.event_id > teamRoom.join_read_through : !data.seen_chat));
      const dialog = home.group_dialogs?.find(item => item.id === room.id);
      if (dialog && dialog.last_message_id <= data.read_through) {
        dialog.unread = false;
        dialog.unread_count = 0;
      }
      updateMessageBadge();
    }).catch(() => {}).finally(() => {
      if (teamReadAttempt === attempt) teamReadAttempt = null;
    });
  }
}
;
let directThread = null;

function openDirectChat(person) {
  if (previewMode || !settings.direct_chat) return toast("Личные чаты доступны в Mini App из Telegram.");
  meetingSection = "matches";
  if (tab !== "meetings") void openTab("meetings", undefined, "matches");
  directThread = {person, draft: {text: ""}, data: null, reading: false, error: "",
    profileOpen: false, scrollPosition: null, backPage: captureBackPage()};
  renderHome({scroll: true});
  void refreshDirectChat();
}

function renderDirectChat() {
  const thread = directThread;
  const person = home.matches.find(item => item.public_id === thread.person.public_id) || thread.person;
  if (thread.profileOpen) {
    const profile = el("section", "conversation-profile");
    profile.append(portrait(person), details(person, profileMenuButton(person)), friendButton(person));
    view.append(chatHeader({title: "Профиль собеседника", backLabel: "К переписке", backPage: thread.profileBackPage, back: () => {
      thread.profileOpen = false;
      thread.profileBackPage = null;
      renderHome();
      thread.scrollPosition = null;
      void markDirectRead(thread);
    }}), profile);
    return;
  }
  view.append(chatHeader({title: person.name, subtitle: "Профиль райдера", avatar: portrait(person, true),
    backLabel: "К сообщениям", backPage: thread.backPage, back: () => openTab("meetings", undefined, "matches"),
    openLabel: "Открыть профиль · " + person.name, open: openDirectProfile}));
  const chat = el("section", "team-chat direct-thread");
  const status = el("p", "sheet-caption direct-status");
  const log = chatLog("Личные сообщения");
  const outbox = chatOutbox(directRoute(thread, "/message"));
  const isCurrent = () => directThread?.person.public_id === person.public_id;
  const form = messageComposer("Сообщение", thread.draft, outbox, {
    ready: () => Boolean(directThread?.data),
    apply(data) {
      if (!isCurrent()) return;
      const previous = directThread.data;
      directThread.data = data.message
        ? {...previous, version: null,
          readableThrough: previous?.readableThrough ?? previous?.messages.at(-1)?.id ?? 0,
          messages: appendConfirmedMessage(previous?.messages || [], data.message)}
        : {...data, read_through: Math.max(data.read_through, previous?.read_through || 0)};
      directThread.error = "";
      void markDirectRead(directThread);
    },
    redraw() {
      if (isCurrent()) updateDirectChat();
    },
  });
  chat.append(status, log, form);
  view.append(chat);
  syncChatViewport();
  updateDirectChat();
}

function openDirectProfile() {
  directThread.profileBackPage = captureBackPage();
  directThread.profileOpen = true;
  directThread.scrollPosition = view.querySelector(".team-chat-log").scrollTop;
  renderHome({scroll: true});
}

function directRoute(thread, suffix = "") {
  return "dialogs/" + thread.person.public_id + suffix;
}

function directChatError(thread, error) {
  if (directThread !== thread) return;
  if (error.status === 404) {
    home.matches = home.matches.filter(person => person.public_id !== thread.person.public_id);
    toast(error.message);
    void openTab("meetings", undefined, "matches");
    return;
  }
  thread.error = error.message || "Не удалось обновить чат.";
  updateDirectChat();
}

function updateDirectChat() {
  const thread = directThread;
  const chat = view.querySelector(".direct-thread");
  if (!chat) return;
  const status = chat.querySelector(".direct-status");
  status.textContent = thread.error || (thread.data ? "" : "Загружаем чат…");
  status.hidden = !status.textContent;
  updateComposerSend(chat.querySelector("form"), Boolean(thread.data));
  if (!thread.data) return;
  const summary = home.matches.find(person => person.public_id === thread.person.public_id);
  renderChatMessages(chat.querySelector(".team-chat-log"), thread.data.messages,
    "Договоритесь, когда покатаетесь вместе.",
    {scrollPosition: thread.scrollPosition, outbox: chatOutbox(directRoute(thread, "/message")),
      companion: summary || thread.person, openSender: openDirectProfile});
  const latest = thread.data.messages.at(-1);
  if (summary && latest && (!summary.last_message_id || summary.last_message_id <= latest.id)) {
    summary.last_message = latest.body;
    summary.last_message_at = latest.sent_at;
    summary.last_message_id = latest.id;
  }
}

async function refreshDirectChat() {
  const thread = directThread;
  if (!thread || thread.reading || document.hidden) return;
  thread.reading = true;
  const previous = thread.data;
  try {
    const data = await teamRequest(versionedRoute(directRoute(thread), previous?.version));
    if (directThread !== thread || thread.data !== previous) return;
    if (data.unchanged) {
      if (thread.error) {
        thread.error = "";
        updateDirectChat();
      }
      void markDirectRead(thread);
      return;
    }
    data.read_through = Math.max(data.read_through, previous?.read_through || 0);
    thread.data = data;
    thread.error = "";
    updateDirectChat();
    void markDirectRead(thread);
  } catch (error) {
    if (thread.data === previous) directChatError(thread, error);
  } finally {
    thread.reading = false;
  }
}

async function markDirectRead(thread) {
  const through = thread.data?.readableThrough ?? thread.data?.messages.at(-1)?.id ?? 0;
  if (thread.acknowledging || thread.profileOpen || !through || through <= thread.data.read_through
      || directThread !== thread || !chatIsVisible()) return;
  thread.acknowledging = true;
  try {
    const result = await teamRequest(directRoute(thread, "/seen?compact=1"), messageRequest({through}));
    if (directThread !== thread) return;
    messageNoticesRevision++;
    thread.data.read_through = Math.max(thread.data.read_through, result.read_through);
    const summary = home.matches.find(person => person.public_id === thread.person.public_id);
    if (summary?.last_message_id <= result.read_through) {
      summary.unread = false;
      summary.unread_count = 0;
    }
    updateMessageBadge();
  } catch (error) {
    if (error.status === 404) directChatError(thread, error);
  } finally {
    thread.acknowledging = false;
  }
}

setInterval(() => {
  if (tab === "meetings" && directThread && !document.hidden && !sheet.open) void refreshDirectChat();
}, 2500);
;
let home;
let tab = "dashboard";
let meetingSection = "matches";
let closedGroupsExpanded = false;
let selectedHistory = null;
let historyBackPage = null;
let dashboardBackPage = null;
let teamSearchBackPage = null;
let preview;
let loading = false;
let pendingSearch = false;
let toastTimer;
let lastRefresh = 0;
let refreshController = null;
let draggingCard = false;
const mediaCache = new Map();
const MEDIA_CACHE_LIMIT = 32;
const REFRESH_INTERVAL = 20000;
const lazyPortraits = new Map();
const portraitObserver = typeof IntersectionObserver === "function" ? new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    portraitObserver.unobserve(entry.target);
    lazyPortraits.get(entry.target)?.();
    lazyPortraits.delete(entry.target);
  }
}, {rootMargin: "100px"}) : null;
const view = $("view");
const actions = $("actions");
const sheet = $("sheet");
const sheetPages = [];

const paths = {
  pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  level: "M4 20v-4m5 4v-8m5 8V8m5 12V4",
  ski: "M5 19 14 4q1-2 3-1M10 21l9-15q1-2 3-1M3 9l12 6M2 12l12 6",
  snow: "M4 15 15 4a3.6 3.6 0 0 1 5 5L9 20a3.6 3.6 0 0 1-5-5M9 10l5 5m-2-8 5 5",
  peak: "M2 20 10 5l5 9 3-5 5 11H2Zm5-9 3 2 3-2",
  date: "M4 6q0-2 2-2h12q2 0 2 2v13q0 2-2 2H6q-2 0-2-2ZM8 2v5m8-5v5M4 10h16",
  edit: "m4 15 12-12 5 5L9 20l-6 1zM14 5l5 5",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  play: "M7 4v16l13-8Z",
  pass: "M5 5l14 14M5 19 19 5",
  note: "M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2ZM3 6l9 7 9-7",
  like: "M12 21C9 18 2 13.5 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 5.5-7 10-10 13Z",
  pause: "M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z",
  arrow: "M5 19 19 5M6 5h13v13",
  chevronBack: "m15 5-7 7 7 7",
  chevronNext: "m9 6 6 6-6 6",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0",
  people: "M14 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4m-3-12a4 4 0 0 1 0 8M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  share: "M12 15V3m-4 4 4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7",
  qr: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h4m-7 4h3m4-7v1m0 5v1",
  check: "m5 12 4 4L19 6",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2",
  messageFailed: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v6m0 4h.01",
  personPlus: "M14 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm7 1v8m-4-4h8",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  plus: "M12 5v14M5 12h14",
  send: "m3 11 18-7-7 18-3-8-8-3Zm8 3 10-10",
  chat: "M21 11a9 8 0 0 1-9 8 10 10 0 0 1-4-.8L3 20l1.5-4.6A7.4 7.4 0 0 1 3 11a9 8 0 0 1 18 0ZM8 11h.01M12 11h.01M16 11h.01",
};

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  return svg;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(label, className, callback, symbol) {
  const node = el("button", className, symbol ? "" : label);
  node.type = "button";
  if (symbol) {
    node.append(icon(symbol));
    node.setAttribute("aria-label", label);
    node.title = label;
  }
  node.addEventListener("click", callback);
  return node;
}

function toast(message) {
  clearTimeout(toastTimer);
  $("toast").textContent = message;
  $("toast").hidden = false;
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 3200);
}

async function requestAPI(route, params = {}, base) {
  const url = apiUrl(route, base);
  const response = await fetch(url, {
    ...params, cache: "no-store", headers: apiHeaders(url, {Authorization: "tma " + initData, ...params.headers})
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(result?.error || "Не удалось обновить данные.");
    error.status = result ? response.status : 502;
    throw error;
  }
  if (!result) throw new Error("Сервер вернул неожиданный ответ.");
  return result;
}

function isConnectionError(error) {
  return error.status == null || error.status >= 500;
}

async function withDeadline(signal, ms, task) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener("abort", cancel, {once: true});
  const timer = setTimeout(cancel, ms);
  try {
    return await task(controller.signal);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}

async function currentFallback(signal) {
  if (!window.MINI_APP_API_MANIFEST) return fallbackApiBase;
  const sources = [window.MINI_APP_API_MANIFEST, new URL("assets/connection.json", location.href)];
  for (const source of sources) {
    if (signal?.aborted) break;
    try {
      const url = new URL(source);
      url.searchParams.set("_", Date.now());
      const record = await withDeadline(signal, 3000, async s => {
        const response = await fetch(url, {
          signal: s, cache: "no-store", headers: {Accept: "application/vnd.github.raw+json"}
        });
        return response.ok ? response.json() : null;
      });
      if (/^https:\/\/[a-z0-9-]+\.app\.lhr\.life$/.test(record?.fallback)) {
        fallbackApiBase = record.fallback;
        break;
      }
    } catch { /* Try the published copy if GitHub API is unavailable. */ }
  }
  return fallbackApiBase;
}

const recentApiKey = "stoker:recent-api";

async function connectAPI(route, signal, failedBase) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener("abort", cancel, {once: true});
  const requests = new Map();
  const connect = base => {
    if (base === failedBase) return Promise.reject(new Error("Адрес API ещё недоступен."));
    if (!requests.has(base)) requests.set(base, requestAPI(route, {signal: controller.signal}, base)
      .then(data => ({base, data})));
    return requests.get(base);
  };
  const attempts = [connect(primaryApiBase)];
  if (fallbackApiBase) attempts.push(connect(fallbackApiBase));
  if (window.MINI_APP_API_MANIFEST) {
    try {
      const recent = localStorage.getItem(recentApiKey);
      if (/^https:\/\/[a-z0-9-]+\.app\.lhr\.life$/.test(recent)) attempts.push(connect(recent));
    } catch { /* Storage is optional. */ }
    attempts.push(currentFallback(controller.signal).then(base => {
      if (!base) throw new Error("Резервный адрес API недоступен.");
      return connect(base);
    }));
  }
  try {
    const {base, data} = await Promise.any(attempts);
    if (controller.signal.aborted) throw new DOMException("Запрос прерван.", "AbortError");
    activeApiBase = base;
    if (window.MINI_APP_API_MANIFEST) {
      try { localStorage.setItem(recentApiKey, base); } catch { /* Storage is optional. */ }
    }
    return data;
  } catch (error) {
    throw error.errors?.find(failure => failure.status === 401)
      || error.errors?.find(failure => failure.status >= 500) || error.errors?.[0] || error;
  } finally {
    controller.abort();
    signal?.removeEventListener("abort", cancel);
  }
}

function connectHome(signal, startup = false) {
  return connectAPI(startup ? "me?startup=1" : "me", signal);
}

function versionedRoute(route, version) {
  return route + (route.includes("?") ? "&" : "?") + "version=" + encodeURIComponent(version || "");
}

async function readHome(signal) {
  try {
    return await withDeadline(signal, 5000, s => requestAPI("me", {signal: s}));
  } catch (error) {
    if (signal?.aborted || !isConnectionError(error)) throw error;
    return connectHome(signal);
  }
}

async function savePreview(profile, file) {
  preview = await import("./preview.js");
  preview.save(profile, file, settings.today);
}

function mediaKey(person, size = "full") {
  return `${person.public_id}:${person.media_version || person.media}:${size}`;
}

function jpegPreview(encoded) {
  return typeof encoded === "string" && encoded ? "data:image/jpeg;base64," + encoded : null;
}

function nativeVideo(person) {
  return person.video_ticket && !needsNgrokHeader(apiUrl("video/" + person.video_ticket));
}

const OWN_PHOTO_CACHE = "kataem-own-photo-v2";
const OWN_PHOTO_REVISION = 3;

function isOwnPhoto(person) {
  return person.media === "photo" && person.public_id === home?.profile?.public_id
    && person.media_version === home.profile.media_version;
}

function cachedOwnPhoto(person) {
  if (!isOwnPhoto(person)) return null;
  try {
    const stored = JSON.parse(localStorage.getItem(OWN_PHOTO_CACHE));
    if (stored?.revision === OWN_PHOTO_REVISION && stored.key === mediaKey(person)
        && /^data:image\/jpeg;base64,/.test(stored.url)) return stored.url;
  } catch { /* Storage is optional in Telegram WebViews. */ }
  return null;
}

function rememberOwnPhoto(person, blob) {
  if (!isOwnPhoto(person) || blob.size > 128 * 1024 || blob.type !== "image/jpeg") return;
  const reader = new FileReader();
  reader.onload = () => {
    if (!isOwnPhoto(person)) return;
    try {
      localStorage.setItem(OWN_PHOTO_CACHE, JSON.stringify({
        revision: OWN_PHOTO_REVISION, key: mediaKey(person), url: reader.result
      }));
    }
    catch { /* Private browsing or quota. */ }
  };
  reader.readAsDataURL(blob);
}

function discardAsset(key) {
  const entry = mediaCache.get(key);
  if (!entry) return;
  mediaCache.delete(key);
  entry.controller.abort();
  if (entry.url) URL.revokeObjectURL(entry.url);
}

function pruneAssets(state) {
  const allowed = new Set([state.profile, state.candidate, state.next_candidate, ...chatRequests(state),
    ...(state.matches || []), ...(state.rejected || []), ...(state.friends || []),
    ...(state.friend_requests || []), ...(state.possible_friends || []), ...(state.history || [])].filter(person => person?.media)
    .flatMap(person => ["full", "thumb", "avatar"].map(size => mediaKey(person, size))));
  for (const key of mediaCache.keys()) {
    if (!allowed.has(key)) discardAsset(key);
  }
}

async function loadAsset(person, size = "full") {
  if (previewMode) return person.image;
  if (size === "full" && person.media === "video" && nativeVideo(person)) {
    return apiUrl("video/" + person.video_ticket).toString();
  }
  const inline = jpegPreview(size === "avatar" ? (person.avatar || person.preview) : size === "thumb" ? person.preview : null);
  if (inline) return inline;
  const saved = cachedOwnPhoto(person);
  if (saved) return saved;
  const fullKey = mediaKey(person);
  const key = size !== "full" && person.media === "photo" && mediaCache.get(fullKey)?.url
    ? fullKey : mediaKey(person, size);
  let entry = mediaCache.get(key);
  if (entry) {
    mediaCache.delete(key);
    mediaCache.set(key, entry);
    return entry.promise;
  }
  const controller = new AbortController();
  entry = {controller, url: null, video: size === "full" && person.media === "video"};
  const query = new URLSearchParams();
  if (person.media_version) query.set("version", person.media_version);
  if (person.invite_token) query.set("invite", person.invite_token);
  if (size !== "full") query.set("size", size);
  const route = "media/" + person.public_id + "?" + query;
  const fetchBlob = async signal => {
    const url = apiUrl(route);
    const response = await fetch(url, {
      headers: apiHeaders(url, {Authorization: "tma " + initData}), signal, cache: "no-store"
    });
    if (!response.ok) {
      const error = new Error("Медиа недоступно");
      error.status = response.status;
      throw error;
    }
    return response.blob();
  };
  entry.promise = (async () => {
    try {
      const initialBase = activeApiBase;
      let blob;
      const mediaTimeout = entry.video ? 20000 : 12000;
      try {
        blob = await withDeadline(controller.signal, mediaTimeout, fetchBlob);
      } catch (error) {
        if (controller.signal.aborted || !isConnectionError(error)) throw error;
        await withDeadline(controller.signal, 10000, connectHome);
        if (initialBase === activeApiBase) throw error;
        blob = await withDeadline(controller.signal, mediaTimeout, fetchBlob);
      }
      if (controller.signal.aborted) return null;
      if (size === "full") rememberOwnPhoto(person, blob);
      entry.url = URL.createObjectURL(blob);
      return entry.url;
    } catch (error) {
      if (mediaCache.get(key) === entry) discardAsset(key);
      throw error;
    }
  })();
  mediaCache.set(key, entry);
  while (mediaCache.size > MEDIA_CACHE_LIMIT) discardAsset(mediaCache.keys().next().value);
  const videos = [...mediaCache.entries()].filter(([, value]) => value.video);
  while (videos.length > 2) discardAsset(videos.shift()[0]);
  return entry.promise;
}

function warmPhotos() {
  const next = home?.next_candidate;
  if (previewMode || tab !== "search" || loading || !next?.media || next.preview) return;
  loadAsset(next, "thumb").catch(() => {});
}

function portrait(person, small = false, previewOnly = false,
                  size = small ? "avatar" : previewOnly ? "thumb" : "full") {
  const frame = small ? el("span", "avatar") : el("div", "portrait");
  if (small) frame.textContent = person.name[0];
  if (!person.media) {
    if (small) frame.textContent = person.name[0];
    else frame.classList.add("scenery");
    return frame;
  }
  const video = person.media === "video" && !small && !previewOnly;
  const fullPhoto = person.media === "photo" && size === "full";
  const asset = el(video ? "video" : "img", "");
  if (video) {
    asset.controls = true;
    asset.playsInline = true;
    asset.muted = false;
    asset.preload = "metadata";
    const poster = jpegPreview(person.preview);
    if (nativeVideo(person)) {
      asset.crossOrigin = "anonymous";
      asset.poster = poster || apiUrl("video/" + person.video_ticket + "/poster").toString();
    } else if (poster) {
      asset.poster = poster;
    }
    if (asset.poster) frame.prepend(asset);
  } else {
    asset.alt = person.name;
    asset.draggable = false;
    if (!small && !previewOnly) {
      asset.setAttribute("role", "button");
      asset.setAttribute("aria-label", "Открыть фото " + person.name);
      asset.tabIndex = 0;
      asset.onclick = () => showPhoto(person, asset.src);
      asset.onkeydown = event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          showPhoto(person, asset.src);
        }
      };
    }
  }
  const fallback = () => {
    if (!frame.isConnected) return;
    if (small) frame.textContent = person.name[0];
    else frame.classList.add("scenery");
    asset.remove();
  };
  let retrying = false;
  let retried = false;
  const retryVideo = async () => {
    if (retrying || !frame.isConnected) return;
    retrying = true;
    frame.querySelector(".video-retry")?.remove();
    try {
      const state = await withDeadline(null, 15000, connectHome);
      const renewed = [state.profile, state.candidate, ...chatRequests(state), ...(state.matches || []),
        ...(state.rejected || []), ...(state.friends || []), ...(state.friend_requests || []),
        ...(state.possible_friends || []), ...(state.history || [])]
        .find(item => item?.public_id === person.public_id && item.media_version === person.media_version);
      if (!renewed?.video_ticket || !frame.isConnected) throw new Error("Видео недоступно");
      discardAsset(mediaKey(person));
      const url = await loadAsset(renewed);
      if (!frame.isConnected || !url) return;
      if (nativeVideo(renewed)) asset.crossOrigin = "anonymous";
      else asset.removeAttribute("crossorigin");
      const poster = jpegPreview(renewed.preview);
      if (poster) asset.poster = poster;
      else if (nativeVideo(renewed)) asset.poster = apiUrl("video/" + renewed.video_ticket + "/poster").toString();
      asset.src = url;
      frame.prepend(asset);
      asset.load();
    } catch {
      if (frame.isConnected) frame.append(button("Повторить видео", "choice video-retry", retryVideo));
    } finally { retrying = false; }
  };
  asset.onerror = () => {
    if (!video || !person.video_ticket) return fallback();
    if (!frame.isConnected || retrying) return;
    if (!retried) {
      retried = true;
      void retryVideo();
    } else if (!frame.querySelector(".video-retry")) {
      frame.append(button("Повторить видео", "choice video-retry", retryVideo));
    }
  };
  const display = url => {
    if (!url || !frame.isConnected) return;
    frame.classList.remove("scenery");
    asset.toggleAttribute("data-full-photo", fullPhoto);
    asset.src = url;
    if (small) frame.replaceChildren(asset);
    else frame.prepend(asset);
  };
  const ready = fullPhoto && (mediaCache.get(mediaKey(person))?.url || cachedOwnPhoto(person));
  const initial = ready || !video && (jpegPreview(small ? (person.avatar || person.preview) : person.preview)
    || mediaCache.get(mediaKey(person, small ? "avatar" : "thumb"))?.url);
  if (initial) {
    asset.toggleAttribute("data-full-photo", Boolean(ready));
    asset.src = initial;
    if (small) frame.replaceChildren(asset);
    else frame.prepend(asset);
  }
  const load = async () => {
    frame.querySelector(".photo-retry")?.remove();
    try {
      if (initial && size !== "full") return;
      display(await loadAsset(person, size));
    } catch {
      if (!frame.isConnected) return;
      if (video && person.video_ticket) {
        asset.onerror();
      } else {
        if (!asset.isConnected) fallback();
        if (fullPhoto && !small) frame.append(button("Загрузить фото", "choice photo-retry", load));
      }
    }
  };
  if (small && portraitObserver) {
    lazyPortraits.set(frame, load);
    portraitObserver.observe(frame);
  } else load();
  return frame;
}

function showSheet(title, ...children) {
  const heading = $("sheet-title");
  const body = $("sheet-body");
  if (sheet.open) {
    sheetPages.push({title: heading.textContent, children: [...body.children], scroll: sheet.scrollTop});
  } else {
    sheetPages.length = 0;
  }
  heading.textContent = title;
  body.replaceChildren(...children);
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}

function backSheet() {
  const previous = sheetPages.pop();
  if (!previous) return sheet.close();
  $("sheet-title").textContent = previous.title;
  $("sheet-body").replaceChildren(...previous.children);
  sheet.scrollTop = previous.scroll;
  $("close-sheet").focus({preventScroll: true});
  updateActionControls();
}

function showNote(person) {
  const field = el("textarea", "note-input");
  field.maxLength = 250;
  field.placeholder = "Предложи время и место встречи";
  field.rows = 4;
  const error = el("p", "error");
  const send = button("Отправить отклик", "primary", () => {
    const note = field.value.trim();
    if (hasContact(note)) {
      error.textContent = "Контактами можно обменяться после взаимного отклика.";
      return;
    }
    if (note) act("like", person, { note });
  });
  send.disabled = true;
  field.oninput = () => { send.disabled = !field.value.trim(); error.textContent = ""; };
  showSheet("Отклик с сообщением", field, error, send);
  field.focus();
}

function safetyMenu(person) {
  const reasons = {spam: "Спам", fake: "Поддельная анкета", bad: "Неприемлемое поведение", other: "Другое"};
  const report = button("Пожаловаться", "sheet-action", () => {
    showSheet("Причина жалобы", ...Object.entries(reasons).map(([reason, title]) =>
      button(title, "sheet-action", () => act("report", person, {reason}))));
  });
  const block = button("Заблокировать", "sheet-action danger", () =>
    showSheet("Заблокировать пользователя?", button("Заблокировать", "primary", () => act("block", person))));
  const choices = [report, block];
  if (isFriend(person)) choices.unshift(removeFriendAction(person));
  if (home.possible_friends?.some(rider => rider.public_id === person.public_id)) {
    choices.unshift(button("Убрать из возможных друзей", "sheet-action friend-remove", () => act("dismiss_teammate", person)));
  }
  showSheet(person.name, ...choices);
}

function profileMenuButton(person) {
  if (!home.profile_safety) return isFriend(person) ? friendMenuButton(person) : null;
  return button("Действия с анкетой", "round-button friend-menu", () => safetyMenu(person), "more");
}

function ridingInfo(person) {
  const sport = {ski: "Лыжи", snow: "Сноуборд", both: "Лыжи и сноуборд"}[person.sport];
  return [
    ["pin", "Курорт", options.resort[person.resort]],
    [person.sport === "snow" ? "snow" : "ski", "Снаряжение", sport],
    ["level", "Уровень", options.level[person.level]],
    ["peak", "Стиль", options.style[person.style]],
    ["date", "Катаюсь до", person.season ? "конца сезона" : formatDate(person.until)]
  ];
}

function details(person, menu = null) {
  const info = el("div", "rider-info");
  const title = el("div", "name-row");
  title.append(el("h2", "rider-name", person.name + ", " + person.age));
  if (menu) title.append(menu);
  const chips = el("div", "chips");
  for (const [symbol, , value] of ridingInfo(person)) {
    const label = symbol === "level" ? value + " уровень" : symbol === "date" ? "До " + value : value;
    const chip = el("span", "chip", label);
    chip.prepend(icon(symbol));
    chips.append(chip);
  }
  info.append(title, chips);
  if (person.bio) info.append(el("blockquote", "description", person.bio));
  if (person.note) info.append(el("p", "incoming-note", "«" + person.note + "»"));
  return info;
}

function renderOwnProfile(person) {
  const expired = person.until < home.today;
  const active = !expired && !person.paused;
  const previewCard = () => {
    const card = el("article", "own-preview");
    card.append(portrait(person), details(person));
    showSheet("Как меня видят", card);
    sheet.addEventListener("close", () => card.remove(), {once: true});
  };
  const header = el("header", "own-header");
  header.dataset.resort = resortGroup(person.resort)?.all || "";
  const bar = el("div", "own-bar");
  bar.append(
    button("На главную", "round-button", () => openTab("dashboard"), "chevronBack"),
    el("h1", "meetings-title", "Мой профиль"),
    button("Посмотреть анкету", "round-button", previewCard, "eye")
  );
  const avatar = button("", "own-avatar", () => {
    const src = avatar.querySelector("img")?.src;
    if (person.media === "photo" && src) showPhoto(person, src);
    else if (person.media) previewCard();
    else editOwn();
  });
  avatar.setAttribute("aria-label", person.media === "photo" ? "Открыть фото" :
    person.media ? "Открыть видео" : "Добавить фото или видео");
  avatar.append(portrait(person, true, false, person.media === "photo" ? "full" : "avatar"));
  if (person.media !== "photo") avatar.append(icon(person.media ? "play" : "plus"));
  const status = el("p", "own-status", expired ? "Период катания закончился" :
    person.paused ? "Анкета на паузе" : "В поиске");
  status.classList.toggle("is-active", active);
  header.append(bar, avatar, el("h2", "rider-name", person.name + ", " + person.age), status);
  if (person.bio) header.append(el("blockquote", "own-bio", person.bio));
  const edit = button("Редактировать профиль", "own-edit", editOwn);
  edit.prepend(icon("edit"));
  header.append(edit);
  if (person.media === "photo") {
    const hint = el("p", "profile-status own-photo-hint", "Фото низкого разрешения.");
    hint.hidden = true;
    hint.append(" ", button("Загрузить оригинал", "text-button", () => editOwn({step: 3})));
    avatar.addEventListener("load", event => {
      const photo = event.target;
      if (photo.hasAttribute("data-full-photo")) {
        hint.hidden = Math.max(photo.naturalWidth, photo.naturalHeight) > 320;
      }
    }, true);
    header.append(hint);
  }

  const info = el("dl", "own-riding");
  for (const [symbol, label, value] of ridingInfo(person)) {
    const row = el("div", "");
    const term = el("dt", "", label);
    term.prepend(icon(symbol));
    row.append(term, el("dd", "", value));
    info.append(row);
  }
  view.append(header, info);
  actions.append(button(expired ? "Обновить даты" : person.paused ? "Возобновить поиск" : "Найти компанию",
    "primary", () => expired ? editOwn() : person.paused ? act("resume") : openTeamSearch()));
  if (active) actions.append(pauseButton());
}

function renderSearchCard(person) {
  const picture = portrait(person, false, pendingSearch);
  let menu = null;
  if (!pendingSearch) {
    const more = button("•••", "more", () => safetyMenu(person));
    more.setAttribute("aria-label", "Жалоба или блокировка");
    if (person.media === "video") menu = more;
    else picture.append(more);
  }
  const card = el("article", "search-card");
  card.append(picture, details(person, menu));
  enableCardSwipe(card, person);
  view.append(card);
  actions.append(
    button("Пропустить", "reaction", () => act("pass", person), "pass"),
    button("Отклик с сообщением", "reaction", () => showNote(person), "note"),
    button("Хочу кататься вместе", "reaction positive", () => act("like", person), "like")
  );
}

function pauseButton() {
  let timer;
  let held = false;
  let start;
  const control = button("Приостановить поиск", "reaction sleep", () => {
    if (held) { held = false; return; }
    act("pause");
  }, "pause");
  const clear = () => { clearTimeout(timer); timer = null; };
  control.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    held = false;
    start = {x: event.clientX, y: event.clientY};
    timer = setTimeout(() => {
      held = true;
      document.querySelector(".pause-hint")?.remove();
      const hint = el("p", "pause-hint", "Скрывает твою анкету из поиска до возобновления.");
      hint.setAttribute("role", "tooltip");
      document.querySelector(".dock").append(hint);
      setTimeout(() => hint.remove(), 3000);
    }, 500);
  });
  control.addEventListener("pointermove", event => {
    if (timer && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) clear();
  });
  for (const name of ["pointerup", "pointercancel", "pointerleave"]) control.addEventListener(name, clear);
  control.addEventListener("contextmenu", event => event.preventDefault());
  return control;
}

function enableCardSwipe(card, person) {
  const mark = el("span", "swipe-mark");
  mark.hidden = true;
  card.append(mark);
  let gesture;
  let suppressClick = false;
  const reset = () => {
    card.classList.remove("is-dragging");
    card.style.transition = "transform 180ms ease-out";
    card.style.transform = "";
    mark.hidden = true;
    draggingCard = false;
  };
  card.addEventListener("pointerdown", event => {
    if (loading || !event.isPrimary || event.button !== 0
      || event.target.closest("button, a, video, input, textarea")) return;
    suppressClick = false;
    gesture = {id: event.pointerId, x: event.clientX, y: event.clientY, started: performance.now(), dx: 0};
    card.style.transition = "";
  });
  card.addEventListener("pointermove", event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!draggingCard) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { gesture = null; return; }
      if (Math.abs(dx) < 12 || Math.abs(dx) <= Math.abs(dy)) return;
      stopRefresh();
      draggingCard = true;
      suppressClick = true;
      card.setPointerCapture(event.pointerId);
      card.classList.add("is-dragging");
    }
    gesture.dx = dx;
    card.style.transform = `translateX(${dx}px) rotate(${Math.max(-18, Math.min(18, dx / 15))}deg)`;
    mark.textContent = dx >= 0 ? "❤️ Отклик" : "Пропустить";
    mark.dataset.direction = dx >= 0 ? "right" : "left";
    mark.hidden = Math.abs(dx) < 24;
  });
  const finish = event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const {dx, started} = gesture;
    gesture = null;
    const elapsed = Math.max(1, performance.now() - started);
    const swipe = event.type === "pointerup" && draggingCard
      && (Math.abs(dx) >= 92 || (Math.abs(dx) >= 55 && Math.abs(dx) / elapsed > .45));
    draggingCard = false;
    if (swipe) void act(dx > 0 ? "like" : "pass", person);
    else reset();
    if (suppressClick) setTimeout(() => { suppressClick = false; }, 350);
  };
  card.addEventListener("pointerup", finish);
  card.addEventListener("pointercancel", finish);
  card.addEventListener("lostpointercapture", event => {
    if (event.target === card) finish(event);
  });
  card.addEventListener("click", event => {
    if (suppressClick) { event.preventDefault(); event.stopPropagation(); }
  }, true);
}

function animateCardExit(action) {
  if (tab !== "search" || !["like", "pass"].includes(action)) return null;
  const card = view.querySelector(".search-card");
  if (!card?.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  const direction = action === "like" ? 1 : -1;
  return card.animate([
    {transform: getComputedStyle(card).transform, opacity: 1},
    {transform: `translateX(${direction * innerWidth * 1.15}px) rotate(${direction * 20}deg)`, opacity: 0}
  ], {duration: 230, easing: "ease-in", fill: "forwards"});
}

function empty(title, caption, label, callback) {
  const panel = el("div", "empty");
  panel.append(icon("peak"), el("h2", "", title), el("p", "", caption), button(label, "choice", callback));
  view.append(panel);
}

function standby() {
  if (home.profile.until < home.today) {
    empty("Поездка закончилась", "Обнови даты катания, чтобы вернуться в поиск.", "Обновить даты", editOwn);
  } else if (home.profile.paused) {
    empty("Поиск на паузе", "Твоя анкета скрыта из поиска.", "Возобновить поиск", () => act("resume"));
  } else return false;
  return true;
}

function renderReactionHistory() {
  const statuses = {matched: "Взаимный отклик", sent: "Ожидает ответа", skipped: "Пропущен",
    closed: "Отклик закрыт", declined_incoming: "Входящий отклик отклонён"};
  const legacyActions = {matched: "reset_match", sent: "reset_sent", skipped: "reset_rejected"};
  const history = home.history || [
    ...home.sent.map(person => ({...person, reaction_status: "sent"})),
    ...home.rejected.map(person => ({...person, reaction_status: "skipped"})),
    ...home.matches.map(person => ({...person, reaction_status: "matched"}))
  ];
  const current = history.find(person => person.public_id === selectedHistory);
  if (current) {
    const back = button("← К истории", "choice rejected-back", () => {
      selectedHistory = null;
      historyBackPage = null;
      renderHome();
    });
    view.append(swipeBackButton(back, historyBackPage), portrait(current), details(current, profileMenuButton(current)));
    if (current.search_blocker) view.append(el("p", "profile-status", current.search_blocker));
    return;
  }
  if (!history.length) {
    return empty("История пока пуста", "Здесь появятся пропущенные анкеты, отправленные и взаимные отклики.",
      "Найти компанию", openTeamSearch);
  }
  for (const person of history) {
    const row = el("div", "meeting-row history-row has-remove");
    const open = person.age ? button("", "meeting-link rejected-open", () => {
      historyBackPage = captureBackPage();
      selectedHistory = person.public_id;
      renderHome({scroll: true});
    }) : el("div", "meeting-link");
    const text = el("div", "meeting-text");
    text.append(el("strong", "", person.name), el("span", "", statuses[person.reaction_status]));
    if (person.search_blocker) text.append(el("small", "", person.search_blocker));
    open.append(portrait(person, true), text);
    if (person.age) {
      open.setAttribute("aria-label", "Посмотреть анкету " + person.name);
      open.append(icon("arrow"));
    }
    row.append(open, button("Сбросить реакцию для " + person.name, "admin-remove",
      () => act(home.history ? "reset_history" : legacyActions[person.reaction_status], person), "pass"));
    view.append(row);
  }
}

function listEmpty(symbol, title, caption, label, action) {
  const panel = el("section", "list-empty");
  const mark = el("span", "list-empty-icon");
  mark.append(icon(symbol));
  panel.append(mark, el("h2", "", title), el("p", "", caption), button(label, "primary", action));
  return panel;
}

function messageMeta(timestamp, unread, count) {
  const tail = el("span", "notice-tail");
  if (timestamp) {
    const date = new Date(timestamp.endsWith("Z") ? timestamp : timestamp.replace(" ", "T") + "Z");
    if (Number.isFinite(date.getTime())) {
      const today = date.toDateString() === new Date().toDateString();
      const format = today ? {hour: "2-digit", minute: "2-digit"} : {day: "numeric", month: "short"};
      tail.append(el("time", "", date.toLocaleString("ru-RU", format)));
    }
  }
  if (unread) {
    const badge = count ? el("span", "notice-count", count > 99 ? "99+" : String(count)) : el("span", "dot");
    badge.setAttribute("role", "img");
    badge.setAttribute("aria-label", count ? "Непрочитанных сообщений " + count : "Есть новые события");
    tail.append(badge);
  }
  return tail;
}

function dialogButton(item, isGroup, event = false) {
  const name = isGroup ? item.title : item.name;
  const unread = item.unread || event;
  const open = isGroup ? () => openTeam(item.id, "messages") : () => openDirectChat(item);
  const row = button("", isGroup ? "dialog-link group-dialog" : "dialog-link", open);
  const copy = el("span", "dialog-copy");
  const prefix = isGroup ? "Групповой чат" : "Личный чат";
  row.setAttribute("aria-label", prefix + " · " + name + (unread ? " · есть новые сообщения" : ""));
  row.classList.toggle("unread", Boolean(unread));
  copy.append(el("strong", "", name));
  if (isGroup) {
    const state = {closed: "Закрыта", open: "Идёт набор", chat: "Команда собрана"}[item.state];
    copy.append(el("small", "", [teamDate(item.date), state, item.size + "/" + item.capacity].join(" · ")));
  }
  const preview = item.last_message || (isGroup ? options.resort[item.resort] : "Начать общение");
  copy.append(el("span", "", preview));
  row.append(isGroup ? groupAvatar(item) : portrait(item, true), copy, messageMeta(item.last_message_at, unread, item.unread_count));
  return row;
}

function renderMeetings() {
  if (directThread) return renderDirectChat();
  if (!home.admin && meetingSection === "history") meetingSection = "matches";
  const filters = el("div", "filters message-filters notice-filters");
  const sections = {matches: "Личные", groups: "Группы"};
  if (home.admin) sections.history = "История";
  const unread = {
    matches: chatRequests(home).length || home.matches.some(person => person.unread),
    groups: home.group_dialogs?.some(room => room.unread) || home.team_notices?.length || home.team_invites?.length,
  };
  for (const [key, title] of Object.entries(sections)) {
    const filter = button(title, "notice-filter", () => {
      if (key !== meetingSection) closedGroupsExpanded = false;
      meetingSection = key;
      selectedHistory = null;
      historyBackPage = null;
      renderHome({scroll: true});
    });
    filter.setAttribute("aria-pressed", String(key === meetingSection));
    if (unread[key]) filter.append(el("span", "dot"));
    filters.append(filter);
  }
  view.append(filters);
  if (meetingSection === "history") return renderReactionHistory();
  if (meetingSection === "groups") return renderGroupDialogs();
  const requests = chatRequests(home);
  if (requests.length) renderChatRequests(requests);
  if (!home.matches.length && !requests.length) {
    return view.append(listEmpty("chat", "Пока нет личных чатов", "После взаимной симпатии здесь появится переписка.",
      "Найти компанию", openTeamSearch));
  }
  if (requests.length && home.matches.length) view.append(el("h2", "list-label", "Переписки"));
  for (const person of home.matches) {
    const row = el("div", "meeting-row dialog-row");
    row.append(dialogButton(person, false));
    if (home.admin) {
      row.append(button("Действия · " + person.name, "round-button friend-menu", () => {
        const friendship = isFriend(person) ? removeFriendAction(person) : friendButton(person);
        const reset = button("Сбросить совпадение", "sheet-action danger admin-remove",
          () => act("reset_match", person));
        showSheet(person.name, friendship, reset);
        updateActionControls();
      }, "more"));
    } else {
      row.append(friendButton(person, true));
    }
    view.append(row);
  }
}

function chatRequests(state) {
  return state.incoming_requests || (state.incoming ? [state.incoming] : []);
}

function renderChatRequests(requests, teams = false) {
  const section = el("section", "chat-requests");
  const title = el("h2", "list-label", teams ? "Приглашения в команды" : "Запросы на общение");
  title.append(el("span", "", String(requests.length)));
  view.append(title);
  for (const item of requests) {
    const name = teams ? item.title : item.name;
    const open = teams ? () => openTeam(item.id, "messages") : () => showChatRequest(item);
    const row = button("", "chat-request", open);
    const text = el("span", "dialog-copy");
    const note = teams ? item.sender + " приглашает в команду" : item.note || "Хочет покататься вместе";
    text.append(el("strong", "", name), el("span", "", note));
    row.setAttribute("aria-label", (teams ? "Приглашение в команду · " : "Запрос на общение · ") + name);
    const mark = el("span", "notice-mark");
    mark.append(teams ? groupAvatar(item) : portrait(item, true));
    if (!teams) {
      const heart = el("span", "notice-glyph like");
      heart.append(icon("like"));
      mark.append(heart);
    }
    row.append(mark, text, icon("chevronNext"));
    section.append(row);
  }
  view.append(section);
}

function showChatRequest(person) {
  const decisions = el("div", "chat-request-actions");
  decisions.append(
    button("Отклонить", "choice chat-decision", () => act("decline", person)),
    button("Принять", "primary chat-decision", () => act("accept", person))
  );
  showSheet("Запрос на общение", decisions, portrait(person), details(person, profileMenuButton(person)));
}

function closedGroupList(count, expanded, setExpanded) {
  const archive = el("details", "closed-groups");
  const heading = el("summary", "group-list-title", "Закрытые");
  heading.append(el("span", "", String(count)), icon("chevronNext"));
  archive.open = expanded;
  archive.ontoggle = () => {
    if (archive.isConnected) setExpanded(archive.open);
  };
  archive.append(heading);
  return archive;
}

function renderGroupDialogs() {
  const findTeam = () => {
    teamSection = "available";
    closedTeamsExpanded = false;
    void openTab("rooms");
  };
  const invites = home.team_invites || [];
  if (invites.length) renderChatRequests(invites, true);
  const groups = home.group_dialogs || [];
  if (!groups.length && !invites.length) {
    return view.append(listEmpty("people", "Пока нет групп", "Создай команду или вступи в неё, чтобы открыть чат.",
      "Найти команду", findTeam));
  }
  const notices = new Set(home.team_notices?.map(room => room.id));
  const activity = room => room.last_message_at || room.date;
  const active = groups.filter(room => room.state !== "closed").sort((a, b) => activity(b).localeCompare(activity(a)));
  const closed = groups.filter(room => room.state === "closed").sort((a, b) => b.date.localeCompare(a.date));
  if (active.length) {
    view.append(el("h2", "list-label group-list-title", "Открытые"));
  } else if (!invites.length) {
    view.append(button("Найти команду", "choice group-search", findTeam));
  }
  for (const room of active) view.append(dialogButton(room, true, notices.has(room.id)));
  if (closed.length) {
    const archive = closedGroupList(closed.length, closedGroupsExpanded, expanded => { closedGroupsExpanded = expanded; });
    archive.append(...closed.map(room => dialogButton(room, true)));
    view.append(archive);
  }
}

function updateMessageBadge() {
  document.querySelector(".new-response").hidden = !(chatRequests(home).length || home.team_notices?.length
    || home.team_invites?.length
    || home.matches.some(person => person.unread) || home.group_dialogs?.some(room => room.unread));
}

function updateActionControls() {
  $("home").toggleAttribute("data-action-pending", loading);
  for (const control of document.querySelectorAll(
    "#actions button, .own-edit, .admin-remove, .name-row .round-button, .friend-toggle, .friend-menu, .friend-remove, .resort-save, .friend-decision, .chat-decision"
  )) {
    control.disabled = loading || control.hasAttribute("data-friend-waiting");
  }
}

function renderHome({scroll = false} = {}) {
  portraitObserver?.disconnect();
  lazyPortraits.clear();
  view.replaceChildren();
  syncChatViewport();
  actions.replaceChildren();
  document.querySelector(".pause-hint")?.remove();
  draggingCard = false;
  actions.classList.toggle("search-actions", tab === "search");
  const roomsFromMessages = tab === "rooms" && teamOrigin === "messages";
  const activeTab = roomsFromMessages ? "meetings" : {profile: "dashboard", search: "rooms"}[tab] || tab;
  selectNavigationTab(activeTab);
  updateMessageBadge();
  if (tab === "dashboard") renderDashboard();
  else if (tab === "profile") renderOwnProfile(home.profile);
  else if (tab === "search") {
    const header = el("div", "team-heading rider-search-heading");
    const back = button("К поиску команд", "round-button", openTeamSearch, "chevronBack");
    header.append(swipeBackButton(back, teamSearchBackPage), el("h1", "meetings-title", "Поиск райдеров"));
    view.append(header);
  } else if (!directThread && !(tab === "rooms" && teamRoomId)) view.append(el("h1", "meetings-title", {meetings: "Сообщения",
    rooms: roomsFromMessages ? "Сообщения" : "Поиск команд"}[tab]));
  if (tab === "rooms") renderRooms();
  if (tab === "meetings") renderMeetings();
  if (tab === "search" && !standby()) {
    if (home.candidate) renderSearchCard(home.candidate);
    else if (pendingSearch) view.append(el("p", "profile-status", "Обновляем поиск…"));
    else empty("Ты всех посмотрел", "Пока больше нет подходящих анкет.", "Обновить", () => openTab("search"));
  }
  actions.hidden = !actions.childElementCount;
  $("home").classList.toggle("with-actions", !actions.hidden);
  updateActionControls();
  if (scroll) window.scrollTo(0, 0);
  warmPhotos();
}

function updateHome(data) {
  if (data.settings) applySettings(data.settings);
  if (directThread && !data.matches?.some(person => person.public_id === directThread.person.public_id)) {
    directThread = null;
  }
  home = data;
  lastRefresh = Date.now();
  pruneAssets(data);
  if (!previewMode) {
    try {
      const stored = JSON.parse(localStorage.getItem(OWN_PHOTO_CACHE));
      if (stored && (stored.revision !== OWN_PHOTO_REVISION || !data.profile
                     || data.profile.media !== "photo" || stored.key !== mediaKey(data.profile))) {
        localStorage.removeItem(OWN_PHOTO_CACHE);
      }
    } catch { /* Storage is optional. */ }
  }
}

function stopRefresh() {
  refreshController?.abort();
  refreshController = null;
}

async function refreshHome(force = false, quiet = false, {allowSheet = false} = {}) {
  if (previewMode || loading || editing || submitting || draggingCard || photoViewer.open || refreshController || (!force && Date.now() - lastRefresh < REFRESH_INTERVAL)) return;
  const controller = new AbortController();
  refreshController = controller;
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const data = await readHome(controller.signal);
    if (controller.signal.aborted || $("home").hidden || (sheet.open && !allowSheet) || photoViewer.open || draggingCard) return;
    const changed = JSON.stringify(data) !== JSON.stringify(home);
    updateHome(data);
    if (!home.registered) swapScreen("welcome");
    else if (changed && tab !== "rooms" && !directThread) renderHome();
    else updateMessageBadge();
  } catch (error) {
    if (!controller.signal.aborted && force && !quiet) toast(error.message || "Не удалось обновить приложение.");
  } finally {
    clearTimeout(timeout);
    if (refreshController === controller) refreshController = null;
  }
}

async function openTab(destination, data, section) {
  const sameTab = tab === destination && !$("home").hidden;
  dismissTeamHint();
  if (previewMode) updateHome(preview.state(settings.today));
  else if (data) {
    stopRefresh();
    updateHome(data);
  }
  if (!home?.registered) return swapScreen("welcome");
  if (tab === "dashboard" && !$("home").hidden && destination === "profile") {
    dashboardBackPage = captureBackPage();
  } else if (destination !== "profile") {
    dashboardBackPage = null;
  }
  step = 0;
  registrationBackPages.length = 0;
  directThread = null;
  if (destination !== "search") teamSearchBackPage = null;
  if (tab === "rooms" && destination !== "rooms") clearTeamSelection();
  try { telegram?.BackButton?.hide?.(); } catch { /* The in-app navigation stays available. */ }
  if (destination === "meetings" && (section || tab !== "meetings")) {
    if (tab !== "rooms" || section !== "groups") closedGroupsExpanded = false;
    meetingSection = section || "matches";
    selectedHistory = null;
    historyBackPage = null;
  }
  tab = destination;
  if ($("home").hidden) swapScreen("home");
  renderHome({scroll: !sameTab});
  if (!data) {
    if (destination === "meetings") void refreshMessageNotices();
    void refreshHome(sameTab && destination !== "meetings");
  }
}

async function act(action, person, extra = {}) {
  if (loading) return;
  const directory = sheet.open && sheet.querySelector(".friend-directory");
  stopRefresh();
  const payload = {action, target: person?.public_id, ...extra};
  if (person?.invite_token) payload.invite = person.invite_token;
  const previous = home;
  const from = tab;
  const advance = !previewMode && from === "search" && ["like", "pass"].includes(action);
  const list = {reset_match: "matches", reset_rejected: "rejected", reset_sent: "sent", reset_history: "history"}[action];
  loading = true;
  updateActionControls();
  const animation = animateCardExit(action);
  const result = (async () => {
    if (previewMode) {
      preview.act(payload);
      return preview.state(settings.today);
    }
    return withDeadline(null, 9000, signal => requestAPI("action", {
      signal, method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)
    }));
  })().then(data => ({data}), error => ({error}));
  try {
    if (animation) await animation.finished.catch(() => {});
    if (!directory) sheet.close();
    if (advance) {
      pendingSearch = true;
      home = {...previous, candidate: previous.next_candidate || null, next_candidate: null};
      renderHome();
    } else if (list) {
      home = {...previous, [list]: previous[list].filter(item => item.public_id !== person.public_id)};
      renderHome();
    }
    const {data, error} = await result;
    if (error) throw error;
    loading = false;
    pendingSearch = false;
    updateHome(data);
    if (tab === from && action === "resume") tab = "search";
    if (tab === from && action === "accept") meetingSection = "matches";
    renderHome();
    const match = action === "accept" && home.matches.find(item => item.public_id === person?.public_id);
    if (match) {
      if (!previewMode) openDirectChat(match);
      else toast("Запрос принят");
    } else {
      const requestMessage = {sent: "Запрос отправлен", incoming: "У тебя уже есть входящий запрос",
        accepted: "Вы уже в друзьях"}[data.friend_result] || "Запрос отправлен";
      const messages = {like: "Запрос на общение отправлен", decline: "Запрос отклонён",
        block: "Пользователь заблокирован", report: "Жалоба принята",
        reset_match: "Совпадение сброшено", reset_rejected: "Отклонение отменено", reset_sent: "Отклик сброшен",
        reset_history: person?.search_blocker ? "Реакция сброшена. " + person.search_blocker : "Анкета снова доступна в поиске",
        resort: "Курорт обновлён", request_friend: requestMessage, accept_friend: "Вы теперь в друзьях",
        decline_friend: "Запрос отклонён", remove_friend: "Райдер убран из друзей",
        dismiss_teammate: "Райдер скрыт из возможных друзей"};
      if (directory?.isConnected && sheet.open) fillFriends(directory, messages[action]);
      else if (messages[action]) toast(messages[action]);
    }
  } catch (error) {
    animation?.cancel();
    home = previous;
    loading = false;
    pendingSearch = false;
    renderHome();
    if (directory?.isConnected && sheet.open) {
      fillFriends(directory, error.message || "Не удалось выполнить действие.", true);
      return;
    }
    sheet.close();
    toast(isConnectionError(error) ? "Сервер отвечает долго. Проверяем состояние." : error.message);
    if (error.status === 409 || isConnectionError(error)) {
      void refreshHome(true, true);
    }
  } finally {
    loading = false;
    pendingSearch = false;
    updateActionControls();
  }
}

async function editOwn({step} = {}) {
  if (loading) return;
  stopRefresh();
  editing = true;
  removeSavedMedia = false;
  clearMedia();
  const person = home.profile;
  for (const key of ["name", "age", "bio", "sport", "level", "style"]) {
    form.elements[key].value = person[key];
  }
  renderResortField(person.resort);
  seasonSelected = Boolean(person.season && person.until >= home.today);
  $("until").value = seasonSelected ? "" : person.until;
  syncDateChoices();
  updateFieldErrors();
  showStep(step ?? (person.until < home.today ? 2 : 1));
  if (!person.media) return;
  const isImage = person.media === "photo";
  $("media-preview").hidden = false;
  $("choose-media").hidden = true;
  $("image-preview").hidden = !isImage;
  $("video-preview").hidden = isImage;
  try {
    const url = await loadAsset(person);
    if (!url || !editing || media || removeSavedMedia) {
      return;
    }
    const player = $(isImage ? "image-preview" : "video-preview");
    if (!isImage) {
      player.preload = "metadata";
      if (nativeVideo(person)) {
        player.crossOrigin = "anonymous";
        player.poster = jpegPreview(person.preview) || apiUrl("video/" + person.video_ticket + "/poster").toString();
      } else if (person.preview) player.poster = jpegPreview(person.preview);
    }
    player.src = url;
  } catch {
    setError("media-error", "Не удалось открыть текущее медиа. При сохранении оно останется в анкете.");
  }
}

$("close-sheet").onclick = () => sheet.close();
sheet.addEventListener("close", () => {
  if (!sheet.open) sheetPages.length = 0;
});
sheet.onclick = event => { if (event.target === sheet) sheet.close(); };
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !$("home").hidden && !sheet.open && !previewMode) refreshHome(true);
});
if (!previewMode) setInterval(() => {
  if (!document.hidden && !$("home").hidden && !sheet.open && !directThread && ["dashboard", "meetings"].includes(tab)) refreshHome();
}, REFRESH_INTERVAL);

async function enterTelegramApp() {
  swapScreen("startup");
  $("startup-message").textContent = "Загружаем приложение…";
  $("startup-retry").hidden = true;
  document.querySelector(".startup-spinner").hidden = false;
  const controller = new AbortController();
  let timeout;
  try {
    const deadline = new Promise((_, reject) => {
      timeout = setTimeout(() => {
        controller.abort();
        reject(new Error("Время ожидания ответа сервера истекло."));
      }, 15000);
    });
    const data = await Promise.race([connectHome(controller.signal, true), deadline]);
    const start = new URLSearchParams(initData).get("start_param") || "";
    const room = /^team_([0-9a-f]{16})$/.exec(start)?.[1];
    const requestId = /^request_([0-9a-f]{16})$/.exec(start)?.[1];
    const dialogId = /^dialog_([0-9a-f]{16})$/.exec(start)?.[1];
    if (!data.registered) {
      await openTab("dashboard", data);
      if (start === "register") showStep(1);
    } else if (start === "friends") {
      await openTab("dashboard", data);
      showFriends();
    } else if (start === "dates") {
      await openTab("profile", data);
      if (data.profile.until < data.today) await editOwn();
    } else if (start === "rooms" && data.settings?.teams) {
      await openTab("rooms", data);
    } else if (start === "messages") {
      await openTab("meetings", data);
    } else if (teamStartToken) {
      await openTeamInviteLink(data, teamStartToken);
    } else if (room && data.settings?.teams && [data.group_dialogs, data.team_invites]
      .some(rooms => rooms?.some(team => team.id === room))) {
      openTeam(room, "messages", data);
    } else if (requestId || dialogId) {
      await openTab("meetings", data, "matches");
      const request = chatRequests(data).find(person => person.public_id === requestId);
      const dialog = data.matches.find(person => person.public_id === (dialogId || requestId));
      if (request) showChatRequest(request);
      else if (dialog) openDirectChat(dialog);
    } else await openTab("dashboard", data);
  } catch (error) {
    document.querySelector(".startup-spinner").hidden = true;
    $("startup-message").textContent = error.status === 401 ? "Открой приложение заново из Telegram."
      : "Сервер временно недоступен. Нажми «Повторить».";
    $("startup-retry").hidden = false;
  } finally {
    clearTimeout(timeout);
  }
}

$("startup-retry").onclick = enterTelegramApp;

async function initialize() {
  if (isTelegram) {
    await enterTelegramApp();
    return;
  }
  swapScreen("welcome");
  await settingsReady;
  if (settings.preview && new URLSearchParams(location.search).has("demo")) {
    await savePreview(null, null);
    await openTab("dashboard");
  } else if (!settings.preview) {
    $("start").textContent = "Открыть в Telegram";
    $("start").onclick = () => { location.href = MINI_APP_LINK; };
  }
}
initialize();
