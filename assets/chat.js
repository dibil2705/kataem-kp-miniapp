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
