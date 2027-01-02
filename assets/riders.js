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
