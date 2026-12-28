function messageRequest(payload) {
  return {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)};
}

let chatBackSwipe = null;
document.addEventListener("touchstart", event => {
  chatBackSwipe = null;
  if (event.touches.length !== 1 || sheet.open || photoViewer.open
      || event.target.closest?.("textarea, input, select")) return;
  const chat = view.querySelector(".team-chat");
  const back = view.querySelector(".conversation-back");
  if (!chat || !back) return;
  const touch = event.touches[0];
  chatBackSwipe = {chat, back, id: touch.identifier, x: touch.clientX, y: touch.clientY};
}, {passive: true});
document.addEventListener("touchmove", event => {
  if (!chatBackSwipe) return;
  const touch = event.touches[0];
  if (event.touches.length !== 1 || touch.identifier !== chatBackSwipe.id) {
    chatBackSwipe = null;
    return;
  }
  const dx = touch.clientX - chatBackSwipe.x;
  const dy = Math.abs(touch.clientY - chatBackSwipe.y);
  if (dx < -14 || (dy > 16 && dy >= dx)) chatBackSwipe = null;
}, {passive: true});
document.addEventListener("touchend", event => {
  const gesture = chatBackSwipe;
  chatBackSwipe = null;
  if (!gesture || !gesture.chat.isConnected || sheet.open || photoViewer.open) return;
  const touch = Array.from(event.changedTouches).find(item => item.identifier === gesture.id);
  if (!touch) return;
  const dx = touch.clientX - gesture.x;
  const dy = Math.abs(touch.clientY - gesture.y);
  if (dx < 65 || dx < dy * 1.5) return;
  if (event.cancelable) event.preventDefault();
  gesture.back.click();
}, {passive: false});
document.addEventListener("touchcancel", () => { chatBackSwipe = null; }, {passive: true});

function chatHeader({title, subtitle, avatar, backLabel, back, openLabel, open}) {
  const header = el("header", "conversation-header");
  header.append(button(backLabel, "round-button conversation-back", back, "chevronBack"));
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

function groupAvatar() {
  const avatar = el("span", "group-avatar");
  avatar.append(icon("people"));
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

function messageComposer(label, draft, outbox, {apply, redraw}) {
  Object.assign(outbox, {apply, redraw});
  const form = el("form", "team-compose");
  const input = el("textarea", "");
  input.rows = 1;
  input.maxLength = 500;
  input.placeholder = label;
  input.setAttribute("aria-label", label);
  input.value = draft.text;
  const send = button("Отправить", "round-button", null, "send");
  send.type = "submit";
  send.disabled = !input.value.trim();
  send.onpointerdown = event => {
    if (document.activeElement === input) event.preventDefault();
  };
  input.oninput = () => {
    draft.text = input.value;
    send.disabled = !input.value.trim();
  };
  form.onsubmit = event => {
    event.preventDefault();
    const text = draft.text.trim();
    if (!text) return;
    const key = window.crypto.randomUUID?.() || `msg-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const message = {id: key, client_key: key, body: text, self: true, sent_at: new Date().toISOString()};
    draft.text = input.value = "";
    send.disabled = true;
    outbox.pending.push(message);
    queueChatMessage(outbox, message);
  };
  form.append(input, send);
  return form;
}

let restingChatHeight = window.visualViewport?.height || window.innerHeight;
let chatKeyboard = false;

function syncChatViewport() {
  const homeScreen = $("home");
  const viewport = window.visualViewport;
  const height = viewport?.height || window.innerHeight;
  const composer = document.activeElement?.closest(".team-compose");
  if (!composer && !chatKeyboard) restingChatHeight = height;
  const inset = Math.max(0, window.innerHeight - height - (viewport?.offsetTop || 0));
  const keyboard = Boolean(composer && (inset > 80 || restingChatHeight - height > 80));
  homeScreen.toggleAttribute("data-chat-keyboard", keyboard);
  homeScreen.style.setProperty("--chat-keyboard-inset", keyboard ? Math.round(inset) + "px" : "0px");
  if (composer && keyboard !== chatKeyboard) {
    requestAnimationFrame(() => {
      const log = composer.closest(".team-chat")?.querySelector(".team-chat-log");
      if (!log || !composer.contains(document.activeElement)) return;
      scrollChatToLatest(log);
    });
  }
  chatKeyboard = keyboard;
}

document.addEventListener("focusin", syncChatViewport);
document.addEventListener("focusout", () => requestAnimationFrame(syncChatViewport));
window.addEventListener("resize", syncChatViewport);
window.visualViewport?.addEventListener("resize", syncChatViewport);
window.visualViewport?.addEventListener("scroll", syncChatViewport);

let keyboardSwipe = null;
document.addEventListener("touchstart", event => {
  keyboardSwipe = null;
  const input = document.activeElement;
  const form = input?.closest(".team-compose");
  if (!chatKeyboard || !form || event.touches.length !== 1
      || event.target.closest?.(".team-chat") !== form.closest(".team-chat") || form.contains(event.target)) return;
  const touch = event.touches[0];
  if (touch.clientY >= form.getBoundingClientRect().top) return;
  keyboardSwipe = {input, form, x: touch.clientX, y: touch.clientY};
}, {passive: true});
document.addEventListener("touchmove", event => {
  if (!keyboardSwipe || event.touches.length !== 1) return;
  const {input, form, x, y} = keyboardSwipe;
  const touch = event.touches[0];
  const distance = touch.clientY - y;
  if (!chatKeyboard || document.activeElement !== input || distance < -10
      || Math.abs(touch.clientX - x) > Math.max(24, distance)) {
    keyboardSwipe = null;
    return;
  }
  if (distance >= 28 && touch.clientY >= form.getBoundingClientRect().bottom - 26) {
    keyboardSwipe = null;
    input.blur();
  }
}, {passive: true});
for (const event of ["touchend", "touchcancel"]) {
  document.addEventListener(event, () => { keyboardSwipe = null; }, {passive: true});
}

function scrollChatToLatest(log) {
  const composer = log.closest(".team-chat")?.querySelector(".team-compose");
  if (!composer || composer.hidden || !log.isConnected) return;
  const covered = log.getBoundingClientRect().bottom - composer.getBoundingClientRect().top + 8;
  if (covered > 0) window.scrollBy(0, covered);
}

function renderChatMessages(log, confirmed, emptyText, {openAtLatest = false, outbox} = {}) {
  const keys = new Set(confirmed.filter(item => item.self && item.client_key).map(item => item.client_key));
  outbox.pending = outbox.pending.filter(item => {
    if (!keys.has(item.client_key)) return true;
    clearTimeout(item.timer);
    item.controller.abort();
    return false;
  });
  const items = [...confirmed, ...outbox.pending];
  const signature = JSON.stringify(items.map(({controller, timer, ...item}) => item));
  if (signature === log.dataset.messages) return;
  const initial = log.dataset.messages === undefined;
  const composer = log.closest(".team-chat").querySelector(".team-compose");
  const logBottom = log.getBoundingClientRect().bottom;
  const composerTop = composer.getBoundingClientRect().top;
  const atBottom = logBottom <= composerTop + 48 && logBottom > 0;
  const previousLast = log.lastElementChild?.dataset.messageId;
  log.dataset.messages = signature;
  const messages = items.map(item => {
    const system = item.kind === "leave";
    const bubble = el("article", system ? "team-system-message" : "team-message" + (item.self ? " own" : ""));
    bubble.dataset.messageId = item.client_key || item.id;
    if (!system && (item.name || item.self)) bubble.append(el("strong", "", item.self ? "Ты" : item.name));
    bubble.append(el("p", "", item.body));
    const meta = el("div", "message-meta");
    const timestamp = new Date(item.sent_at.endsWith("Z") ? item.sent_at : item.sent_at.replace(" ", "T") + "Z");
    if (!Number.isNaN(timestamp.getTime())) {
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
    return bubble;
  });
  log.replaceChildren(...(messages.length ? messages : [el("p", "sheet-caption", emptyText)]));
  const last = items[items.length - 1];
  if (last && (initial ? openAtLatest : atBottom || (last.self && String(last.client_key || last.id) !== previousLast))) {
    requestAnimationFrame(() => scrollChatToLatest(log));
  }
}
