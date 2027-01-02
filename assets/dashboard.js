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
