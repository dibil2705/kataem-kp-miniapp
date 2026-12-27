function messageRequest(payload) {
  return {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)};
}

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

function messageComposer(label, draft, sendMessage) {
  const form = el("form", "team-compose");
  const input = el("textarea", "");
  input.rows = 1;
  input.maxLength = 500;
  input.placeholder = label;
  input.setAttribute("aria-label", label);
  input.value = draft.text;
  const send = button("Отправить", "round-button", null, "send");
  let sending = false;
  send.type = "submit";
  send.disabled = !input.value.trim();
  send.onpointerdown = event => {
    if (document.activeElement === input) event.preventDefault();
  };
  input.oninput = () => {
    draft.text = input.value;
    draft.key = null;
    send.disabled = sending || !input.value.trim();
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const text = draft.text.trim();
    if (!text || sending) return;
    draft.key ||= window.crypto.randomUUID?.() || `msg-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const key = draft.key;
    sending = true;
    send.disabled = true;
    try {
      if (await sendMessage({text, key}) && draft.key === key) {
        draft.text = input.value = "";
        draft.key = null;
      }
    } finally {
      sending = false;
      send.disabled = !input.value.trim();
    }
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

function renderChatMessages(log, items, emptyText, {openAtLatest = false} = {}) {
  const signature = JSON.stringify(items);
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
    bubble.dataset.messageId = item.id;
    if (!system && (item.name || item.self)) bubble.append(el("strong", "", item.self ? "Ты" : item.name));
    bubble.append(el("p", "", item.body));
    const timestamp = new Date(item.sent_at.replace(" ", "T") + "Z");
    if (!Number.isNaN(timestamp.getTime())) {
      bubble.append(el("time", "message-time",
        timestamp.toLocaleTimeString("ru-RU", {hour: "2-digit", minute: "2-digit"})));
    }
    return bubble;
  });
  log.replaceChildren(...(messages.length ? messages : [el("p", "sheet-caption", emptyText)]));
  const last = items[items.length - 1];
  if (last && (initial ? openAtLatest : atBottom || (last.self && String(last.id) !== previousLast))) {
    requestAnimationFrame(() => scrollChatToLatest(log));
  }
}
