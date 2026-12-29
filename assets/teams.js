let teamSection = "available";
let teamFilters = {date: "", level: "", resort: ""};
let teamList = null;
let teamRoomId = null;
let teamRoom = null;
let teamRevision = 0;
let teamReading = false;
let teamWriting = false;
let teamError = "";
let teamDraft = {text: ""};
let teamOrigin = "rooms";
let teamReadAttempt = null;
let teamInfoOpen = false;
let teamChatScroll = null;
let teamInviteToken = null;
let teamBackPage = null;
let teamInfoBackPage = null;
const teamMemberPlural = new Intl.PluralRules("ru");

function teamRequest(route, params = {}) {
  return withDeadline(null, 8000, signal => requestAPI(route, {...params, signal}));
}

function renderRooms() {
  if (!settings.teams || previewMode) return renderDemoRooms();
  view.querySelector(".meetings-title")?.remove();
  const area = el("section", "team-content");
  area.id = "team-content";
  view.append(area);
  drawTeams();
  void refreshTeams();
}

function clearTeamSelection() {
  teamRoomId = null;
  teamRoom = null;
  teamError = "";
  teamDraft = {text: ""};
  teamOrigin = "rooms";
  teamReadAttempt = null;
  teamInfoOpen = false;
  teamChatScroll = null;
  teamInviteToken = null;
  teamBackPage = null;
  teamInfoBackPage = null;
  teamRevision++;
  teamReading = false;
}

function openTeam(id, origin = "rooms", data, inviteToken = null) {
  if (teamRoomId !== id) {
    clearTeamSelection();
    if ((tab === "rooms" && origin === "rooms")
        || (tab === "meetings" && origin === "messages" && meetingSection === "groups")) {
      teamBackPage = captureBackPage();
    }
  }
  teamRoomId = id;
  teamOrigin = origin;
  teamInviteToken = inviteToken;
  if (tab !== "rooms") void openTab("rooms", data);
  else {
    window.scrollTo(0, 0);
    drawTeams();
    void refreshTeams();
  }
}

function openTeamList(section = teamSection) {
  const origin = teamOrigin;
  teamSection = section;
  clearTeamSelection();
  if (origin === "messages") return openTab("meetings", undefined, "groups");
  window.scrollTo(0, 0);
  drawTeams();
  void refreshTeams();
}

async function refreshTeams() {
  if (!$("team-content") || teamWriting) return;
  const revision = ++teamRevision;
  teamReading = true;
  const filters = {...teamFilters, resort: teamSearchResort()};
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  const route = teamRoomId ? "teams/" + teamRoomId + teamInviteQuery() : "teams?" + query;
  const previous = teamRoomId ? teamRoom : teamList;
  try {
    const data = await teamRequest(versionedRoute(route, previous?.version));
    if (revision !== teamRevision || tab !== "rooms") return;
    if (data.unchanged && !teamError) {
      if (hasTeamChat(teamRoom) && !teamInfoOpen) updateTeamChat($("team-content"), teamRoom);
      return;
    }
    if (data.unchanged) {
      teamError = "";
      drawTeams();
      return;
    }
    const changed = Boolean(teamError) || JSON.stringify(data) !== JSON.stringify(previous);
    teamError = "";
    if (teamRoomId) teamRoom = data;
    else teamList = data;
    if (changed) drawTeams();
    else if (hasTeamChat(teamRoom) && !teamInfoOpen) updateTeamChat($("team-content"), teamRoom);
  } catch (error) {
    if (revision !== teamRevision || tab !== "rooms") return;
    if (teamRoomId && error.status === 404) {
      toast(error.message);
      openTeamList();
      return;
    }
    if (teamError !== error.message) {
      teamError = error.message || "Не удалось обновить команды.";
      drawTeams();
    }
  } finally {
    if (revision === teamRevision) teamReading = false;
  }
}

function teamInviteQuery() {
  return teamInviteToken ? "?invite=" + encodeURIComponent(teamInviteToken) : "";
}

async function openTeamInviteLink(data, token) {
  try {
    const room = await teamRequest("team-invites/" + token);
    openTeam(room.id, "messages", data, token);
  } catch (error) {
    await openTab("meetings", data, "groups");
    toast(error.message || "Не удалось открыть приглашение.");
  }
}

async function teamOperation(id, operation, payload = {}, onSuccess) {
  if (teamWriting) return;
  teamWriting = true;
  teamReading = false;
  teamRevision++;
  try {
    const route = id ? `teams/${id}/${operation}` : "teams";
    const data = await teamRequest(route, {method: "POST",
      headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)});
    onSuccess?.();
    teamError = "";
    if (tab !== "rooms" || (id && teamRoomId !== id)) return data;
    if (data.left) {
      teamWriting = false;
      openTeamList("mine");
      return data;
    }
    if (operation === "join") {
      home.team_invites = (home.team_invites || []).filter(invite => invite.id !== id);
      messageNoticesRevision++;
      updateMessageBadge();
    }
    teamRoom = data;
    teamRoomId = data.id;
    drawTeams();
    return data;
  } catch (error) {
    if (operation !== "seen") toast(error.message || "Не удалось сохранить изменение.");
  } finally {
    teamWriting = false;
  }
}

let lastTeamPoll = 0;
setInterval(() => {
  const delay = hasTeamChat(teamRoom) && !teamInfoOpen ? 2300 : 4900;
  if (tab === "rooms" && !document.hidden && !sheet.open && !teamReading && Date.now() - lastTeamPoll >= delay) {
    lastTeamPoll = Date.now();
    void refreshTeams();
  }
}, 2500);

function teamDate(value) {
  return formatDate(value).slice(0, 5);
}

function teamSearchResort() {
  const current = home.profile.resort;
  const group = resortGroup(current);
  if (!group || !Object.keys(group.zones).length) return "";
  const selected = teamFilters.resort;
  return resortGroup(selected) === group ? selected : current;
}

function teamLevel(level) {
  return options.level[level] || "Любой уровень";
}

function teamFields(label, input) {
  const container = el("label", "team-field");
  input.setAttribute("aria-label", label);
  container.append(el("span", "", label), input);
  return container;
}

function teamLevelSelect(value, anyLabel) {
  const select = el("select", "");
  select.append(new Option(anyLabel, ""),
    ...Object.entries(options.level).map(([id, label]) => new Option(label, id)));
  select.value = value;
  return select;
}

function drawTeams() {
  const area = $("team-content");
  if (!area) return;
  const room = teamRoom || teamChatPreview();
  const canChat = hasTeamChat(room);
  if (canChat && !teamInfoOpen && area.querySelector(".team-chat")?.dataset.team === teamRoomId) {
    updateTeamChat(area, room);
    return;
  }
  const info = area.querySelector(".team-info");
  if (teamRoom && (teamInfoOpen || !canChat) && info?.dataset.team === teamRoomId) {
    updateTeamInfo(info, teamRoom);
    return;
  }
  area.replaceChildren();
  syncChatViewport();
  if (teamRoomId) return renderTeamDetail(area);
  renderTeamList(area);
}

function renderTeamList(area) {
  const heading = el("div", "team-heading");
  heading.append(el("h1", "meetings-title", "Поиск команд"),
    button("Создать комнату", "round-button team-create", createTeamWizard, "plus"));
  area.append(heading);
  const tabs = el("div", "filters team-tabs");
  for (const [section, label] of [["available", "Поиск"], ["mine", "Мои команды"]]) {
    const control = button(label, "choice", () => openTeamList(section));
    control.setAttribute("aria-pressed", String(teamSection === section));
    tabs.append(control);
  }
  area.append(tabs);
  if (teamSection === "available") {
    const filters = el("div", "team-filters");
    const date = el("select", "");
    date.append(new Option("Все даты", ""));
    if (teamList) {
      for (let offset = 0; offset <= 7; offset++) {
        const day = new Date(teamList.first_date + "T12:00:00Z");
        day.setUTCDate(day.getUTCDate() + offset);
        const value = day.toISOString().slice(0, 10);
        if (value > teamList.last_date) break;
        date.append(new Option(offset === 0 ? "Сегодня" : offset === 1 ? "Завтра" : teamDate(value), value));
      }
    }
    date.value = teamFilters.date;
    const level = teamLevelSelect(teamFilters.level, "Уровень");
    const controls = [["date", "Дата", date], ["level", "Уровень", level]];
    const group = resortGroup(home.profile.resort);
    const zones = Object.entries(group?.zones || {});
    if (zones.length) {
      const zone = el("select", "");
      zone.append(new Option("Все зоны", group.all), ...zones.map(([code, name]) => new Option(name, code)));
      zone.value = teamSearchResort();
      controls.push(["resort", "Зона катания", zone]);
    }
    for (const [key, label, select] of controls) {
      select.setAttribute("aria-label", label);
      filters.append(select);
      select.onchange = () => {
        teamFilters[key] = select.value;
        void refreshTeams();
      };
    }
    area.append(filters);
    area.append(el("p", "team-location", group?.name || options.resort[home.profile.resort]));
  }
  if (teamError) {
    area.append(el("p", "sheet-caption", teamError), button("Повторить", "choice", refreshTeams));
    return;
  }
  if (!teamList) {
    area.append(el("p", "sheet-caption", "Загружаем команды…"));
    return;
  }
  const rooms = teamList[teamSection];
  if (!rooms.length) {
    area.append(el("p", "sheet-caption", teamSection === "mine" ? "У тебя пока нет команд."
      : "По выбранным фильтрам команд пока нет."));
  }
  for (const room of rooms) {
    const control = button("", "room-card team-room-link", () => openTeam(room.id));
    const content = el("div", "");
    content.append(el("strong", "", room.title),
      el("span", "", [teamDate(room.date), teamLevel(room.level), options.resort[room.resort]].join(" · ")));
    const available = room.reserved_count ? "Свободно " + room.free_seats : `${room.size} / ${room.capacity}`;
    const summary = el("span", "room-count", room.state === "closed" ? "Закрыта" :
      room.state === "chat" ? "Чат" : available);
    if (room.state === "open") summary.prepend(icon("people"));
    control.append(content, summary);
    area.append(control);
  }
}

function createTeamWizard() {
  if (!teamList) {
    toast("Подожди, пока загрузятся даты.");
    void refreshTeams();
    return;
  }
  const profileResort = home.profile.resort;
  const resort = resortGroup(profileResort);
  const zones = Object.entries(resort?.zones || {});
  const draft = {date: teamList.first_date, level: null, title: "", capacity: 4,
    resort: zones.length && profileResort === resort.all ? "" : profileResort};
  function chooseFilters() {
    const zone = zones.length ? el("select", "") : null;
    if (zone) {
      zone.required = true;
      zone.append(new Option("Выбрать зону", ""), ...zones.map(([code, name]) => new Option(name, code)));
      zone.value = draft.resort;
    }
    const date = el("input", "");
    date.type = "date";
    date.required = true;
    date.min = teamList.first_date;
    date.max = teamList.last_date;
    date.value = draft.date;
    const level = teamLevelSelect(draft.level || "", "Любой");
    const next = button("Дальше", "primary", () => {
      if (zone && !zone.checkValidity()) return void zone.reportValidity();
      if (!date.value || !date.checkValidity()) return void date.reportValidity();
      Object.assign(draft, {resort: zone?.value || profileResort, date: date.value, level: level.value || null});
      chooseSize();
    });
    const location = [el("p", "sheet-caption", resort?.name || options.resort[profileResort])];
    if (zone) location.push(teamFields("Зона катания", zone));
    showSheet("Новая команда · 1/2", ...location,
      teamFields("Дата катания", date), teamFields("Уровень команды", level), next);
  }
  function chooseSize() {
    const name = el("input", "");
    name.maxLength = 48;
    name.placeholder = "Катаемся вместе";
    name.value = draft.title;
    const count = el("select", "");
    for (let size = 2; size <= 6; size++) count.append(new Option(String(size), String(size)));
    count.value = String(draft.capacity);
    const back = button("← Назад", "text-button picker-back", () => {
      Object.assign(draft, {title: name.value.trim(), capacity: Number(count.value)});
      backSheet();
    });
    const create = button("Создать комнату", "primary", async () => {
      Object.assign(draft, {title: name.value.trim(), capacity: Number(count.value)});
      create.disabled = true;
      try { await teamOperation(null, null, draft, () => sheet.close()); }
      finally { create.disabled = false; }
    });
    showSheet("Новая команда · 2/2", back, el("p", "sheet-caption", options.resort[draft.resort]),
      teamFields("Название комнаты", name),
      teamFields("Участников вместе с тобой", count), create);
  }
  chooseFilters();
}

function hasTeamChat(room) {
  return Boolean(room?.joined && room.state !== "closed");
}

function teamChatPreview() {
  if (!teamRoomId || teamInviteToken) return null;
  return home.group_dialogs?.find(room => room.id === teamRoomId)
    || teamList?.mine.find(room => room.id === teamRoomId);
}

function showTeamInfo(open) {
  if (open) {
    teamChatScroll = view.querySelector(".team-chat-log").scrollTop;
    teamInfoBackPage = captureBackPage();
  } else {
    teamInfoBackPage = null;
  }
  teamInfoOpen = open;
  drawTeams();
  if (open) window.scrollTo(0, 0);
  if (!open) teamChatScroll = null;
}

function renderTeamDetail(area) {
  const backLabel = teamOrigin === "messages" ? "К сообщениям" : "К командам";
  const back = () => openTeamList();
  const room = teamRoom || teamChatPreview();
  const infoHeader = () => chatHeader({title: "О команде", backLabel: "К переписке",
    backPage: teamInfoBackPage, back: () => showTeamInfo(false)});
  if (!teamRoom && (teamInfoOpen || !hasTeamChat(room))) {
    area.append(teamInfoOpen ? infoHeader() : chatHeader({title: "Команда", backLabel, back, backPage: teamBackPage}));
    area.append(el("p", "sheet-caption", teamError || "Загружаем комнату…"));
    if (teamError) area.append(button("Повторить", "choice", refreshTeams));
    return;
  }
  if (teamInfoOpen || !hasTeamChat(room)) {
    const header = hasTeamChat(room)
      ? infoHeader()
      : chatHeader({title: "О команде", backLabel, back, backPage: teamBackPage});
    const info = el("section", "team-info");
    info.dataset.team = room.id;
    area.append(header, info);
    updateTeamInfo(info, room);
    return;
  }
  const subtitle = teamChatSubtitle(room);
  area.append(chatHeader({title: room.title, subtitle, avatar: groupAvatar(), backLabel, back, backPage: teamBackPage,
    openLabel: "Открыть информацию о команде · " + room.title, open: () => showTeamInfo(true)}));
  const chat = el("section", "team-chat");
  chat.dataset.team = room.id;
  const status = el("p", "sheet-caption team-chat-status");
  status.hidden = true;
  const finish = button("Завершить набор", "team-finish", () => {
    if (teamRoom?.id === room.id) finishTeamRecruiting(teamRoom);
  });
  finish.prepend(icon("check"));
  finish.hidden = true;
  const log = chatLog("Сообщения команды");
  const isCurrent = () => tab === "rooms" && teamRoomId === room.id;
  const outbox = chatOutbox(`teams/${room.id}/message`);
  chat.append(status, finish, el("div", "team-tip-area"), log,
    messageComposer("Сообщение команде", teamDraft, outbox, {
      ready: () => teamRoom?.id === room.id && hasTeamChat(teamRoom),
      apply(data) {
        if (!isCurrent() || teamWriting) return;
        teamRoom = data.message
          ? {...teamRoom, version: null,
            readableThrough: teamRoom.readableThrough ?? teamRoom.messages.at(-1)?.id ?? 0,
            messages: appendConfirmedMessage(teamRoom.messages, data.message)}
          : data;
        teamError = "";
        teamRevision++;
        teamReading = false;
      },
      redraw() {
        if (isCurrent()) drawTeams();
      },
    }));
  area.append(chat);
  syncChatViewport();
  updateTeamChat(area, room);
}

function teamChatSubtitle(room) {
  if (room.state === "open") {
    const status = room.reserved_count ? "Ждём ответов · " + room.reserved_count : "Идёт набор";
    return `${room.size} из ${room.capacity} · ${status}`;
  }
  const noun = teamMemberPlural.select(room.size);
  return room.size + " " + ({one: "участник", few: "участника", many: "участников"}[noun] || "участника")
    + " · Набор завершён";
}

function updateTeamInfo(info, room) {
  const reserved = room.reserved_places || [];
  const signature = JSON.stringify([room.state, room.members, room.size, room.can_join, room.invited, room.can_invite,
    room.reserved_count, room.reserved_for_you, reserved]);
  if (info.dataset.signature === signature) return;
  info.dataset.signature = signature;
  const overview = el("div", "team-overview");
  const summary = el("div", "team-overview-text");
  summary.append(el("h2", "team-room-title", room.title),
    el("p", "team-location", [teamDate(room.date), options.resort[room.resort], teamLevel(room.level)].join(" · ")),
    el("span", "team-state", {open: "Идёт набор", chat: "Набор завершён", closed: "Команда закрыта"}[room.state]));
  overview.append(groupAvatar(), summary);
  const members = el("section", "team-roster");
  const rosterHeading = el("div", "team-roster-heading");
  rosterHeading.append(el("h3", "sheet-section-title", `Участники · ${room.size} из ${room.capacity}`));
  if (room.can_invite) {
    rosterHeading.append(button("Пригласить участников", "round-button team-invite-button",
      () => showTeamInviteOptions(room), "plus"));
  }
  members.append(rosterHeading);
  for (const member of room.members) {
    const name = el("span", "", member.name);
    const item = button("", "team-member", () => {
      if (member.self) showRiderSheet(home.profile, true);
      else void showTeamMember(room, member);
    });
    item.append(name);
    const role = [member.host && "Создатель", member.self && "Ты"].filter(Boolean).join(" · ");
    if (role) item.append(el("small", "", role));
    item.setAttribute("aria-label", "Анкета · " + member.name);
    item.append(icon("chevronNext"));
    members.append(item);
  }
  for (const place of reserved) {
    const row = el("div", "team-member team-reserved");
    row.append(el("span", "", place.name), el("small", "", "Запрос отправлен"));
    if (place.can_cancel) {
      row.append(button("Отменить запрос · " + place.name, "round-button team-release",
        () => confirmReleaseTeamPlace(room, place), "pass"));
    }
    members.append(row);
  }
  if (!room.joined && room.reserved_count && !room.reserved_for_you) {
    members.append(el("p", "sheet-caption team-reservation-caption", "Запросов без ответа · " + room.reserved_count));
  }
  info.replaceChildren(overview, members);
  if (room.state === "closed") return;
  const actions = el("section", "team-room-actions");
  if (room.host && room.state === "open") {
    actions.append(el("h3", "sheet-section-title", "Управление командой"));
    const start = button("Завершить набор", "choice", () => finishTeamRecruiting(room));
    start.disabled = room.size < 2;
    actions.append(start, button("Отменить комнату", "choice team-danger", () => confirmTeamExit(room, "cancel")));
  } else if (room.joined) {
    actions.append(el("h3", "sheet-section-title", "Участие в команде"),
      button("Выйти из команды", "choice team-danger", () => confirmTeamExit(room, "leave")));
  } else {
    const join = button("Присоединиться", "primary", () => teamOperation(room.id, "join", {invite: teamInviteToken}));
    join.disabled = !room.can_join;
    if (room.invited) actions.append(el("p", "sheet-caption team-reserved-for-you", "Тебе отправили запрос на вступление."));
    actions.append(join);
    if (!room.can_join) {
      const reason = room.level && room.level !== home.profile.level
        ? "Для этой команды выбран другой уровень." : room.free_seats === 0 && !room.reserved_for_you
          ? "Свободных мест сейчас нет." : "На эту дату ты уже в команде.";
      actions.append(el("p", "sheet-caption", reason));
    }
    if (room.invited) actions.append(button("Отклонить приглашение", "choice", () => declineTeamInvitation(room)));
    else actions.append(el("p", "sheet-caption", "Вступи в команду, чтобы открыть чат."));
  }
  info.append(actions);
}

function showTeamInviteOptions(room) {
  const friends = button("Выбрать из друзей", "sheet-action", () => showTeamInviteFriends(room));
  const share = button("Поделиться ссылкой в Telegram", "sheet-action", async () => {
    share.disabled = true;
    try {
      const {link, title} = await teamRequest(`teams/${room.id}/invite-link`, messageRequest({}));
      if (share.isConnected) openTelegramShare(link, `Присоединяйся к команде «${title}» в Stoker!`);
    } catch (error) {
      toast(error.message || "Не удалось создать ссылку.");
    } finally {
      share.disabled = false;
    }
  });
  showSheet("Пригласить в команду", friends, share);
}

function showTeamInviteFriends(room) {
  const members = new Set([...room.members, ...(room.reserved_places || [])].map(member => member.public_id));
  const eligible = (home.friends || []).filter(person => !members.has(person.public_id)
    && (!room.level || room.level === person.level));
  const back = button("← Назад", "text-button picker-back", backSheet);
  const list = el("div", "friends-list");
  for (const person of eligible) {
    const row = button("", "friend-row", async () => {
      row.disabled = true;
      try {
        const {sent} = await teamRequest(`teams/${room.id}/invite-friend`, messageRequest({target: person.public_id}));
        const status = sent ? "Запрос отправлен" : "Запрос уже отправлялся";
        label.replaceChildren(el("strong", "", person.name), el("span", "", status));
        row.setAttribute("aria-label", status + " · " + person.name);
        if (teamRoomId === room.id) void refreshTeams();
      } catch (error) {
        row.disabled = false;
        toast(error.message || "Не удалось отправить приглашение.");
      }
    });
    const label = el("span", "meeting-text");
    label.append(el("strong", "", person.name));
    row.setAttribute("aria-label", "Пригласить · " + person.name);
    row.append(portrait(person, true), label, icon("plus"));
    list.append(row);
  }
  if (!eligible.length) list.append(el("p", "sheet-caption", "Среди друзей пока нет подходящих участников."));
  showSheet("Пригласить друга", back, list);
}

function confirmReleaseTeamPlace(room, place) {
  showSheet("Отменить запрос?", el("p", "sheet-caption", "После отмены место снова станет доступно."),
    button("Отменить запрос", "sheet-action danger", () =>
      teamOperation(room.id, "cancel-invite", {target: place.public_id}, () => sheet.close())));
}

function finishTeamRecruiting(room) {
  const warning = room.reserved_count ? " Запросы без ответа будут отменены." : "";
  showSheet("Завершить набор?", el("p", "sheet-caption",
    "Новые участники больше не смогут вступить. Все в команде получат уведомление." + warning),
    button("Завершить набор", "primary", () =>
      teamOperation(room.id, "start", {release_reservations: Boolean(room.reserved_count)}, () => sheet.close())));
}

async function declineTeamInvitation(room) {
  try {
    await teamRequest(`teams/${room.id}/decline-invite`, messageRequest({}));
    home.team_invites = (home.team_invites || []).filter(invite => invite.id !== room.id);
    messageNoticesRevision++;
    openTeamList();
  } catch (error) {
    toast(error.message || "Не удалось отклонить приглашение.");
  }
}

async function showTeamMember(room, member) {
  const pending = el("p", "sheet-caption", "Загружаем анкету…");
  showSheet("Профиль участника", pending);
  try {
    const person = await teamRequest(`teams/${room.id}/riders/${member.public_id}` + teamInviteQuery());
    if (!pending.isConnected || !sheet.open || teamRoomId !== room.id) return;
    showRiderSheet({...person, invite_token: teamInviteToken});
  } catch (error) {
    if (pending.isConnected && sheet.open) pending.textContent = error.message || "Не удалось открыть анкету.";
  }
}

function confirmTeamExit(room, operation) {
  const label = operation === "cancel" ? "Отменить комнату" : "Выйти из команды";
  showSheet(label + "?", button(label, "sheet-action danger", () =>
    teamOperation(room.id, operation, {}, () => sheet.close())));
}

function updateTeamChat(area, room) {
  const chat = area.querySelector(".team-chat");
  chat.classList.toggle("recruiting", room.state === "open");
  const subtitle = area.querySelector(".conversation-subtitle");
  const label = teamChatSubtitle(room);
  if (subtitle.textContent !== label) subtitle.textContent = label;
  const status = area.querySelector(".team-chat-status");
  const ready = Boolean(teamRoom);
  chat.querySelector(".team-finish").hidden = !(ready && room.host && room.state === "open" && room.size >= 2);
  status.textContent = teamError || (ready ? "" : "Загружаем чат…");
  status.hidden = !status.textContent;
  updateComposerSend(chat.querySelector("form"), ready);
  if (!ready) return;
  const tip = area.querySelector(".team-tip-area");
  if (room.travel_tip && !tip.childElementCount) {
    const box = el("aside", "team-travel-tip");
    const close = button("Скрыть подсказку", "round-button", () => teamOperation(room.id, "hide_tip"), "pass");
    box.append(el("p", "", "Едете из одного района? Можно скинуться на такси или поехать вместе на машине."), close);
    tip.append(box);
  } else if (!room.travel_tip) tip.replaceChildren();

  const log = area.querySelector(".team-chat-log");
  renderChatMessages(log, room.messages, "Договоритесь, где и во сколько встретитесь.",
    {scrollPosition: teamChatScroll, outbox: chatOutbox(`teams/${room.id}/message`),
      members: room.members, openSender: member => showTeamMember(room, member)});
  markTeamRead(room);
}

function markTeamRead(room) {
  if (!chatIsVisible() || teamInfoOpen) return;
  const through = room.readableThrough ?? room.messages.at(-1)?.id ?? 0;
  const joinsThrough = room.last_join_id || 0;
  if ((through > (room.read_through || 0) || joinsThrough > (room.join_read_through || 0)
      || (room.state === "chat" && !room.seen_chat))
      && !teamReadAttempt) {
    const attempt = {room: room.id};
    teamReadAttempt = attempt;
    void teamRequest(`teams/${room.id}/seen?compact=1`, messageRequest({through, joins_through: joinsThrough})).then(data => {
      if (teamRoom?.id !== attempt.room) return;
      messageNoticesRevision++;
      teamRoom.read_through = Math.max(teamRoom.read_through || 0, data.read_through || 0);
      teamRoom.join_read_through = Math.max(teamRoom.join_read_through || 0, data.join_read_through || 0);
      teamRoom.seen_chat ||= data.seen_chat;
      home.team_notices = (home.team_notices || []).filter(notice => notice.id !== room.id
        || (notice.kind === "join" ? notice.event_id > teamRoom.join_read_through : !data.seen_chat));
      const dialog = home.group_dialogs?.find(item => item.id === room.id);
      if (dialog && dialog.last_message_id <= data.read_through) {
        dialog.unread = false;
        dialog.unread_count = 0;
      }
      updateMessageBadge();
    }).catch(() => {}).finally(() => {
      if (teamReadAttempt === attempt) teamReadAttempt = null;
    });
  }
}
