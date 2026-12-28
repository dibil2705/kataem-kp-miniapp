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
  const title = el("h1", "dashboard-title", "Найди компанию для катания на лыжах и сноуборде");
  hero.append(activeLocation, title);

  const routes = el("div", "dashboard-routes");
  routes.append(
    dashboardRoute("Поиск команд", "Комнаты для групповых выездов", "people", () => openTab("rooms")),
    dashboardRoute("Поиск райдеров", "Анкеты и взаимные отклики", "like", () => openTab("search"))
  );
  const invite = button("Пригласить друзей", "dashboard-invite", showInvite);
  invite.prepend(icon("share"));
  invite.append(icon("arrow"));
  view.append(bar, hero, routes, invite);
  updateDashboardNotificationBadge();
}

function updateDashboardNotificationBadge() {
  const dot = view.querySelector(".dashboard-notifications .dashboard-dot");
  if (dot) dot.hidden = !(chatRequests(home).length || home.friend_requests?.length || home.team_notices?.length
    || home.team_invites?.length
    || home.group_dialogs?.some(room => room.unread) || home.profile.until < home.today);
}

function dashboardRoute(title, subtitle, symbol, onClick) {
  const control = button("", "dashboard-route", onClick);
  const row = el("div", "dashboard-route-icons");
  row.append(icon(symbol), icon("arrow"));
  control.append(row, el("strong", "", title), el("span", "", subtitle));
  return control;
}

function showResortPicker() {
  const current = home.profile.resort;
  const list = el("div", "picker-list");
  for (const group of resortGroups) {
    const item = button(group.name, "choice picker-option", () => {
      if (Object.keys(group.zones).length) showResortZones(group, current);
      else if (current === group.all) sheet.close();
      else void act("resort", null, {resort: group.all});
    });
    item.setAttribute("aria-pressed", String(resortGroup(current) === group));
    if (Object.keys(group.zones).length) item.append(icon("arrow"));
    list.append(item);
  }
  showSheet("Выбрать курорт", list);
}

function showResortZones(group, current) {
  let selected = resortGroup(current) === group ? current : group.all;
  const list = el("div", "picker-list");
  const save = button("Сохранить курорт", "primary resort-save", () => {
    if (selected === current) sheet.close();
    else void act("resort", null, {resort: selected});
  });
  for (const [code, name] of [[group.all, "Любая зона"], ...Object.entries(group.zones)]) {
    const item = button(name, "choice picker-option", () => {
      selected = code;
      for (const option of list.children) option.setAttribute("aria-pressed", String(option === item));
    });
    item.setAttribute("aria-pressed", String(selected === code));
    list.append(item);
  }
  const back = button("← Все курорты", "text-button picker-back", showResortPicker);
  showSheet(group.name, back, list, save);
}

function renderDemoRooms() {
  view.append(el("p", "rooms-caption", "Демо-комнаты · вступление пока недоступно"));
  const group = resortGroup(home.profile.resort);
  const zone = group?.zones[home.profile.resort] || group?.name || "На курорте";
  const rooms = [
    {name: "Первый подъём", time: "Утро", style: "По трассам", people: "3 / 6"},
    {name: "Спокойные спуски", time: "День", style: "Для начинающих", people: "2 / 5"},
    {name: "Вечер на склоне", time: "Вечер", style: "Любой уровень", people: "4 / 8"},
  ];
  for (const room of rooms) {
    const card = el("article", "room-card");
    const details = el("div", "");
    details.append(el("h2", "", room.name), el("p", "", [zone, room.time, room.style].join(" · ")));
    const count = el("span", "room-count", room.people);
    count.setAttribute("aria-label", "Участники " + room.people);
    count.prepend(icon("people"));
    card.append(details, count);
    view.append(card);
  }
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
    const changed = Object.entries(data).some(([key, value]) => JSON.stringify(home[key]) !== JSON.stringify(value));
    if (!changed) return;
    Object.assign(home, data);
    updateDashboardNotificationBadge();
    updateMessageBadge();
    const content = sheet.open && sheet.querySelector(".notification-list");
    if (content) fillNotifications(content);
    if (tab === "meetings" && meetingSection !== "history" && !directThread && !sheet.open) renderHome();
  } catch { /* The next refresh will retry without interrupting the current screen. */ }
  finally { refreshingMessageNotices = false; }
}

setInterval(() => {
  const inChat = directThread || (tab === "rooms" && teamRoomId);
  if (!inChat || Date.now() - lastNoticesPoll >= 9500) void refreshMessageNotices();
}, 3500);

function fillNotifications(content) {
  const rides = [], friends = [], teams = [];
  function teamNotice(team, message) {
    const item = button("", "sheet-action team-notice", () => {
      sheet.close();
      openTeam(team.id, "messages");
    });
    item.append(el("strong", "", team.title), el("span", "", message));
    teams.push(item);
  }
  for (const team of home.group_dialogs || []) {
    if (team.unread) teamNotice(team, team.unread_count > 1
      ? "Непрочитанные сообщения · " + team.unread_count : "Новое сообщение");
  }
  for (const invite of home.team_invites || []) teamNotice(invite, "Приглашение от " + invite.sender);
  for (const team of home.team_notices || []) {
    const message = team.kind !== "join" ? "Набор завершён" : team.count > 1
      ? "Новые участники · " + team.count : "Новый участник · " + team.name;
    teamNotice(team, message);
  }
  if (home.profile.until < home.today) {
    rides.push(button("Период катания закончился · обновить даты", "sheet-action", () => {
      sheet.close();
      void editOwn();
    }));
  }
  for (const person of chatRequests(home)) {
    rides.push(button(person.name + " · запрос на общение", "sheet-action", () => {
      sheet.close();
      void openTab("meetings", undefined, "matches");
      showChatRequest(person);
    }));
  }
  for (const person of home.friend_requests || []) {
    friends.push(button(person.name + " хочет добавить тебя в друзья", "sheet-action", () => showFriendRequest(person)));
  }
  for (const match of home.matches.slice(0, 3)) {
    rides.push(button("Взаимный отклик с " + match.name, "sheet-action", () => {
      sheet.close();
      openDirectChat(match);
    }));
  }
  const groups = [
    ["Команды", "people", teams], ["Друзья", "personPlus", friends], ["Катание", "peak", rides]
  ].filter(([, , items]) => items.length).map(([label, symbol, items]) => {
    const section = el("section", "notice-group");
    const heading = el("h3", "sheet-section-title", label);
    heading.prepend(icon(symbol));
    section.append(heading, ...items);
    return section;
  });
  content.replaceChildren(...(groups.length ? groups : [el("p", "sheet-caption", "Пока нет важных уведомлений.")]));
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
  const requests = el("div", "notification-list");
  for (const person of home.friend_requests || []) {
    requests.append(button("Запрос от " + person.name, "sheet-action", () => showFriendRequest(person)));
  }
  const rows = el("div", "friends-list");
  for (const person of home.friends || []) {
    const row = button("", "friend-row", () => showFriend(person));
    const text = el("div", "meeting-text");
    text.append(el("strong", "", person.name),
      el("span", "", person.friend_source === "invite" ? "По твоему приглашению" : options.resort[person.resort]));
    row.append(portrait(person, true), text, icon("arrow"));
    rows.append(row);
  }
  const invite = button("Пригласить друзей", "choice", showInvite);
  const content = requests.childElementCount ? [requests] : [];
  if (rows.childElementCount) content.push(rows);
  else if (!content.length) content.push(el("p", "sheet-caption",
    "Добавляй райдеров из анкет или приглашай друзей по ссылке."));
  const possible = button("Возможные друзья", "choice", showPossibleFriends);
  possible.append(icon("chevronNext"));
  showSheet("Друзья", possible, ...content, invite);
}

function showPossibleFriends() {
  const back = button("← К друзьям", "text-button picker-back", showFriends);
  const rows = el("div", "friends-list");
  for (const person of home.possible_friends || []) {
    const row = button("", "friend-row", () => showTeammate(person));
    const text = el("div", "meeting-text");
    text.append(el("strong", "", person.name), el("span", "", "Из прошлой команды"));
    row.append(portrait(person, true), text, icon("arrow"));
    rows.append(row);
  }
  showSheet("Возможные друзья", back, rows.childElementCount ? rows
    : el("p", "sheet-caption", "Здесь появятся райдеры из прошлых команд."));
}

function showTeammate(person) {
  const back = button("← К возможным друзьям", "text-button picker-back", showPossibleFriends);
  const content = el("div", "friend-preview");
  content.append(portrait(person), details(person, profileMenuButton(person)), friendButton(person));
  showSheet("Профиль райдера", back, content);
}

function showFriend(person) {
  const back = button("← К друзьям", "text-button picker-back", showFriends);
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
  showSheet("Пригласить друзей", el("p", "sheet-caption",
    "Когда друг создаст анкету по ссылке, он получит запрос в друзья."), send, copy);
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
