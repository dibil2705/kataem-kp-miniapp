function messageRequest(payload) {
  return {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)};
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
  send.type = "submit";
  send.disabled = !input.value.trim();
  input.oninput = () => {
    draft.text = input.value;
    draft.key = null;
    send.disabled = !input.value.trim();
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const text = draft.text.trim();
    if (!text || input.readOnly) return;
    draft.key ||= window.crypto.randomUUID?.() || `msg-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    send.disabled = true;
    input.readOnly = true;
    try {
      if (await sendMessage({text, key: draft.key})) {
        draft.text = input.value = "";
        draft.key = null;
      }
    } finally {
      input.readOnly = false;
      send.disabled = !input.value.trim();
    }
  };
  form.append(input, send);
  return form;
}

function renderChatMessages(log, items, emptyText) {
  const signature = JSON.stringify(items);
  if (signature === log.dataset.messages) return;
  const atBottom = log.scrollHeight - log.clientHeight - log.scrollTop < 48;
  const previousLast = log.lastElementChild?.dataset.messageId;
  log.dataset.messages = signature;
  const messages = items.map(item => {
    const bubble = el("article", "team-message" + (item.self ? " own" : ""));
    bubble.dataset.messageId = item.id;
    if (item.name || item.self) bubble.append(el("strong", "", item.self ? "Ты" : item.name));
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
  if (atBottom || (last?.self && String(last.id) !== previousLast)) log.scrollTop = log.scrollHeight;
}
