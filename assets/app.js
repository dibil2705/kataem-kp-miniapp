const $ = (id) => document.getElementById(id);
const form = $("form");
const telegram = window.Telegram?.WebApp;
const initData = telegram?.initData || "";
const teamStartToken = /^jointeam_([0-9a-f]{32})$/.exec(new URLSearchParams(initData).get("start_param") || "")?.[1];
const isTelegram = Boolean(initData);
const MINI_APP_LINK = "https://t.me/kataem_kp_bot/app?startapp=test&mode=fullscreen";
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

function renderResortField(code, group = resortGroup(code)) {
  const region = $("resort-group");
  const zone = $("resort-zone");
  region.replaceChildren(new Option("Выбрать курорт", ""),
    ...resortGroups.map(item => new Option(item.name, item.all)));
  region.value = group?.all || "";
  const zones = Object.entries(group?.zones || {});
  $("resort-zone-field").hidden = !zones.length;
  zone.disabled = !zones.length;
  zone.replaceChildren();
  if (zones.length) {
    zone.append(new Option("Любая зона", group.all),
      ...zones.map(([id, name]) => new Option(name, id)));
    zone.value = resortGroup(code) === group ? code : group.all;
  }
  $("resort").value = zones.length ? zone.value : group?.all || "";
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
    if (destination === "dashboard" && updatedHome && teamStartToken) await openTeamInviteLink(updatedHome, teamStartToken);
    else await openTab(destination, updatedHome);
    try { telegram?.HapticFeedback?.notificationOccurred("success"); } catch { /* Optional feedback. */ }
  } catch (error) {
    setError("submit-error", error.message || "Не удалось сохранить анкету. Попробуй ещё раз.");
  } finally {
    submitting = false;
    $("next").firstChild.textContent = editing ? "Сохранить " : "Создать анкету ";
    $("next").removeAttribute("aria-busy");
    updateNext();
  }
}

function goBack() {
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
$("resort-group").addEventListener("change", event => {
  renderResortField(event.target.value);
  updateNext();
});
$("resort-zone").addEventListener("change", event => {
  $("resort").value = event.target.value;
  updateNext();
});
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
