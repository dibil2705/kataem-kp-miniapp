function messageRequest(payload) {
  return {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)};
}

let chatBackSwipe = null;
let chatSwipeSettling = false;
const reduceChatMotion = matchMedia("(prefers-reduced-motion: reduce)");

function captureChatBackPage() {
  const content = view.cloneNode(true);
  content.removeAttribute("id");
  content.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
  content.className = "chat-back-page";
  return {content, scroll: window.scrollY};
}

function prepareChatSwipe(gesture) {
  const box = view.getBoundingClientRect();
  const underlay = el("div", "chat-back-underlay");
  const page = gesture.backPage?.content.cloneNode(true) || el("div", "chat-back-page");
  const shade = el("div", "chat-back-shade");
  underlay.inert = true;
  underlay.setAttribute("aria-hidden", "true");
  Object.assign(underlay.style, {top: box.top + "px", left: box.left + "px",
    width: box.width + "px", height: box.height + "px"});
  page.style.top = -(gesture.backPage?.scroll || 0) + "px";
  underlay.append(page, shade);
  view.before(underlay);
  view.setAttribute("data-chat-swiping", "");
  Object.assign(gesture, {underlay, page, shade, width: box.width});
}

function chatSwipeFrames(gesture, x) {
  const remaining = 1 - x / gesture.width;
  return [
    {transform: `translate3d(${x}px,0,0)`},
    {transform: `translate3d(${-28 * remaining}%,0,0)`},
    {opacity: .32 * remaining},
  ];
}

function moveChatSwipe(gesture, x) {
  const frames = chatSwipeFrames(gesture, x);
  [view, gesture.page, gesture.shade].forEach((node, index) => Object.assign(node.style, frames[index]));
}

async function finishChatSwipe(gesture, back = false) {
  if (!gesture.width && !back) return;
  chatSwipeSettling = true;
  const nodes = [view, gesture.page, gesture.shade];
  try {
    if (gesture.underlay && !reduceChatMotion.matches && gesture.chat.isConnected) {
      const end = back ? gesture.width : 0;
      const from = chatSwipeFrames(gesture, gesture.offset);
      const to = chatSwipeFrames(gesture, end);
      const timing = {duration: back ? 250 : 300, easing: "cubic-bezier(.22,.75,.22,1)", fill: "forwards"};
      const animations = nodes.map((node, index) => node.animate([from[index], to[index]], timing));
      await Promise.allSettled(animations.map(animation => animation.finished));
      animations.forEach(animation => animation.cancel());
    }
    if (back && gesture.chat.isConnected && !sheet.open && !photoViewer.open) {
      gesture.back.click();
      if (gesture.backPage) window.scrollTo(0, gesture.backPage.scroll);
    }
  } finally {
    gesture.underlay?.remove();
    view.removeAttribute("data-chat-swiping");
    view.style.removeProperty("transform");
    chatSwipeSettling = false;
  }
}

document.addEventListener("touchstart", event => {
  const interrupted = takeChatSwipe();
  if (interrupted?.locked) void finishChatSwipe(interrupted);
  if (chatSwipeSettling || event.touches.length !== 1 || $("home").hidden || sheet.open || photoViewer.open
      || event.target.closest?.("textarea, input, select")) return;
  const chat = view.querySelector(".team-chat");
  const back = view.querySelector(".conversation-back");
  if (!chat || !back) return;
  const touch = event.touches[0];
  const backPage = chat.classList.contains("direct-thread") ? directThread?.backPage : teamBackPage;
  chatBackSwipe = {chat, back, backPage, id: touch.identifier, x: touch.clientX, y: touch.clientY,
    sample: touch.clientX, time: event.timeStamp, velocity: 0, offset: 0, locked: false};
  document.addEventListener("touchmove", trackChatSwipe, {passive: false});
}, {passive: true});

function takeChatSwipe() {
  const gesture = chatBackSwipe;
  chatBackSwipe = null;
  document.removeEventListener("touchmove", trackChatSwipe);
  return gesture;
}

function trackChatSwipe(event) {
  const gesture = chatBackSwipe;
  const touch = event.touches[0];
  if (event.touches.length !== 1 || touch.identifier !== gesture.id || !gesture.chat.isConnected) {
    void finishChatSwipe(takeChatSwipe());
    return;
  }
  const dx = touch.clientX - gesture.x;
  const dy = Math.abs(touch.clientY - gesture.y);
  if (!gesture.locked) {
    if (dx < -10 || (dy > 12 && dy >= dx)) {
      takeChatSwipe();
      return;
    }
    if (dx < 10 || dx < dy * 1.4) return;
    gesture.locked = true;
    if (!reduceChatMotion.matches) prepareChatSwipe(gesture);
  }
  if (event.cancelable) event.preventDefault();
  const elapsed = event.timeStamp - gesture.time;
  if (elapsed > 0) gesture.velocity = (touch.clientX - gesture.sample) / elapsed;
  gesture.sample = touch.clientX;
  gesture.time = event.timeStamp;
  gesture.offset = Math.max(0, Math.min(gesture.width || view.clientWidth, dx));
  if (gesture.underlay) moveChatSwipe(gesture, gesture.offset);
}

document.addEventListener("touchend", event => {
  const gesture = takeChatSwipe();
  if (!gesture?.locked) return;
  if (event.cancelable) event.preventDefault();
  const distance = Math.min(128, (gesture.width || view.clientWidth) * .32);
  const flick = gesture.offset >= 48 && gesture.velocity > .48 && event.timeStamp - gesture.time < 85;
  void finishChatSwipe(gesture, gesture.offset >= distance || flick);
}, {passive: false});
document.addEventListener("touchcancel", () => {
  const gesture = takeChatSwipe();
  if (gesture) void finishChatSwipe(gesture);
}, {passive: true});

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
    updateComposerSend(form, ready());
  };
  form.onsubmit = event => {
    event.preventDefault();
    const text = draft.text.trim();
    if (!ready() || !text) return;
    const key = window.crypto.randomUUID?.() || `msg-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const message = {id: key, client_key: key, body: text, self: true, sent_at: new Date().toISOString()};
    draft.text = input.value = "";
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
  const loss = browserTracksKeyboard ? measuredLoss : stableLoss;
  keyboardSession = focused || (keyboardSession && loss > 1);
  if (!keyboardSession) browserTracksKeyboard = false;
  if (!log) {
    $("home").removeAttribute("data-chat-keyboard");
    return;
  }
  const style = $("app").style;
  const visibleHeight = Math.round(height - Math.max(0, loss - measuredLoss));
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
    if (name === "focusin") syncChatViewport();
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

function chatLog(label) {
  const log = el("div", "team-chat-log");
  log.setAttribute("aria-label", label);
  chatLogPins.set(log, true);
  log.addEventListener("scroll", () => chatLogPins.set(log, isChatAtLatest(log)), {passive: true});
  return log;
}

function renderChatMessages(log, confirmed, emptyText, {scrollPosition, outbox}) {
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
  const atBottom = isChatAtLatest(log);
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
  if (initial && scrollPosition !== null) {
    log.scrollTop = scrollPosition;
  } else if (atBottom || (last?.self && String(last.client_key || last.id) !== previousLast)) {
    log.scrollTop = log.scrollHeight;
  }
  chatLogPins.set(log, isChatAtLatest(log));
}
