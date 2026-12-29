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
