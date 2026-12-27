let teamSection = "available";
let teamFilters = {date: "", level: ""};
let teamList = null;
let teamRoomId = null;
let teamRoom = null;
let teamRevision = 0;
let teamReading = false;
let teamWriting = false;
let teamError = "";
let teamDraft = {text: "", key: null};
let teamOrigin = "rooms";
let teamReadAttempt = null;

function teamRequest(route, params = {}) {
  return withDeadline(null, 8000, signal => requestAPI(route, {...params, signal}));
}

function renderRooms() {
  if (!settings.teams || previewMode) return renderDemoRooms();
  const heading = el("div", "team-heading");
  heading.append(view.querySelector("h1"),
    button("Создать комнату", "round-button team-create", createTeamWizard, "plus"));
  view.prepend(heading);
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
  teamDraft = {text: "", key: null};
  teamOrigin = "rooms";
  teamReadAttempt = null;
  teamRevision++;
  teamReading = false;
}

function openTeam(id, origin = "rooms", data) {
  if (teamRoomId !== id) clearTeamSelection();
  teamRoomId = id;
  teamOrigin = origin;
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
  const query = new URLSearchParams(Object.entries(teamFilters).filter(([, value]) => value));
  const route = teamRoomId ? "teams/" + teamRoomId : "teams?" + query;
  try {
    const data = await teamRequest(route);
    if (revision !== teamRevision || tab !== "rooms") return;
    const previous = teamRoomId ? teamRoom : teamList;
    const changed = Boolean(teamError) || JSON.stringify(data) !== JSON.stringify(previous);
    teamError = "";
    if (teamRoomId) teamRoom = data;
    else teamList = data;
    if (changed) drawTeams();
    else if (teamRoom?.joined && teamRoom.state !== "closed") updateTeamChat($("team-content"), teamRoom);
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

setInterval(() => {
  if (tab === "rooms" && !document.hidden && !sheet.open && !teamReading) void refreshTeams();
}, 4500);

function teamDate(value) {
  return formatDate(value).slice(0, 5);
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
  view.querySelector(".team-create").hidden = Boolean(teamRoomId);
  if (teamRoom?.joined && teamRoom.state !== "closed" && area.querySelector(".team-chat")?.dataset.team === teamRoomId) {
    updateTeamMeta(area, teamRoom);
    updateTeamChat(area, teamRoom);
    return;
  }
  area.replaceChildren();
  syncChatViewport();
  if (teamRoomId) return renderTeamDetail(area);
  renderTeamList(area);
}

function renderTeamList(area) {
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
    const level = teamLevelSelect(teamFilters.level, "Любой");
    for (const [key, select] of [["date", date], ["level", level]]) {
      select.onchange = () => {
        teamFilters[key] = select.value;
        void refreshTeams();
      };
    }
    filters.append(teamFields("Дата", date), teamFields("Уровень", level));
    area.append(filters);
    area.append(el("p", "team-location", options.resort[home.profile.resort]));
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
    const summary = el("span", "room-count", room.state === "closed" ? "Закрыта" :
      room.state === "chat" ? "Чат" : `${room.size} / ${room.capacity}`);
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
  const draft = {date: teamList.first_date, level: null, title: "", capacity: 4};
  function chooseFilters() {
    const date = el("input", "");
    date.type = "date";
    date.required = true;
    date.min = teamList.first_date;
    date.max = teamList.last_date;
    date.value = draft.date;
    const level = teamLevelSelect(draft.level || "", "Любой");
    const next = button("Дальше", "primary", () => {
      if (!date.value || !date.checkValidity()) return void date.reportValidity();
      Object.assign(draft, {date: date.value, level: level.value || null});
      chooseSize();
    });
    showSheet("Новая команда · 1/2", el("p", "sheet-caption", options.resort[home.profile.resort]),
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
      chooseFilters();
    });
    const create = button("Создать комнату", "primary", async () => {
      Object.assign(draft, {title: name.value.trim(), capacity: Number(count.value)});
      create.disabled = true;
      try { await teamOperation(null, null, draft, () => sheet.close()); }
      finally { create.disabled = false; }
    });
    showSheet("Новая команда · 2/2", back, teamFields("Название комнаты", name),
      teamFields("Участников вместе с тобой", count), create);
  }
  chooseFilters();
}

function renderTeamDetail(area) {
  const backLabel = teamOrigin === "messages" ? "← К сообщениям" : "← К командам";
  area.append(button(backLabel, "choice rejected-back", () => openTeamList()));
  if (!teamRoom) {
    area.append(el("p", "sheet-caption", teamError || "Загружаем комнату…"));
    if (teamError) area.append(button("Повторить", "choice", refreshTeams));
    return;
  }
  const room = teamRoom;
  area.append(el("h2", "team-room-title", room.title),
    el("p", "team-location", [teamDate(room.date), options.resort[room.resort], teamLevel(room.level)].join(" · ")));
  area.append(el("div", "team-meta"));
  updateTeamMeta(area, room);
  if (room.joined && room.state !== "closed") {
    const chat = el("section", "team-chat");
    chat.dataset.team = room.id;
    const status = el("p", "sheet-caption team-chat-status");
    status.hidden = true;
    const tip = el("div", "team-tip-area");
    const log = el("div", "team-chat-log");
    log.setAttribute("aria-label", "Сообщения команды");
    const header = el("div", "team-chat-heading");
    header.append(el("h3", "sheet-section-title", "Чат команды"), el("span", "team-recruiting", "Идёт набор"));
    chat.append(header, status, tip, log,
      messageComposer("Сообщение команде", teamDraft, payload => teamOperation(room.id, "message", payload)));
    area.append(chat);
    updateTeamChat(area, room);
  }
}

function updateTeamMeta(area, room) {
  const meta = area.querySelector(".team-meta");
  const signature = JSON.stringify([room.state, room.members, room.size, room.can_join]);
  if (meta.dataset.signature === signature) return;
  meta.dataset.signature = signature;
  if (room.state === "closed") {
    meta.replaceChildren(el("p", "sheet-caption", "Команда закрыта."));
    return;
  }
  const members = el("div", "team-roster");
  members.append(el("h3", "sheet-section-title", `Участники · ${room.size} из ${room.capacity}`));
  for (const member of room.members) {
    const name = el("span", "", member.name);
    const link = button("", "team-member", () => {
      if (member.self) showRiderSheet(home.profile, true);
      else void showTeamMember(room, member);
    });
    link.setAttribute("aria-label", "Анкета · " + member.name);
    link.append(name);
    const role = [member.host && "Создатель", member.self && "Ты"].filter(Boolean).join(" · ");
    if (role) link.append(el("small", "", role));
    link.append(icon("arrow"));
    members.append(link);
  }
  const actions = el("div", "team-room-actions");
  if (room.host && room.state === "open") {
    const start = button("Завершить набор", "choice", () => teamOperation(room.id, "start"));
    start.disabled = room.size < 2;
    actions.append(start, button("Отменить комнату", "text-button", () => confirmTeamExit(room, "cancel")));
  } else if (room.joined) {
    if (room.state === "chat") actions.append(el("p", "sheet-caption", "Набор завершён"));
    actions.append(button("Выйти из команды", "text-button", () => confirmTeamExit(room, "leave")));
  } else {
    const join = button("Присоединиться", "primary", () => teamOperation(room.id, "join"));
    join.disabled = !room.can_join;
    actions.append(join);
    if (!room.can_join) {
      const reason = room.level && room.level !== home.profile.level
        ? "Для этой команды выбран другой уровень." : "На эту дату ты уже в команде.";
      actions.append(el("p", "sheet-caption", reason));
    }
    actions.append(el("p", "sheet-caption", "Вступи в команду, чтобы открыть чат."));
  }
  meta.replaceChildren(members, actions);
}

async function showTeamMember(room, member) {
  const pending = el("p", "sheet-caption", "Загружаем анкету…");
  showSheet("Профиль участника", pending);
  try {
    const person = await teamRequest(`teams/${room.id}/riders/${member.public_id}`);
    if (!pending.isConnected || !sheet.open || teamRoomId !== room.id) return;
    showRiderSheet(person);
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
  chat.querySelector(".team-recruiting").hidden = room.state !== "open";
  const status = area.querySelector(".team-chat-status");
  status.hidden = !teamError;
  status.textContent = teamError;
  const tip = area.querySelector(".team-tip-area");
  if (room.travel_tip && !tip.childElementCount) {
    const box = el("aside", "team-travel-tip");
    const close = button("Скрыть подсказку", "round-button", () => teamOperation(room.id, "hide_tip"), "pass");
    box.append(el("p", "", "Едете из одного района? Можно скинуться на такси или поехать вместе на машине."), close);
    tip.append(box);
  } else if (!room.travel_tip) tip.replaceChildren();

  const log = area.querySelector(".team-chat-log");
  renderChatMessages(log, room.messages, "Договоритесь, где и во сколько встретитесь.",
    {openAtLatest: teamOrigin === "messages"});
  const through = room.messages.at(-1)?.id || 0;
  const joinsThrough = room.last_join_id || 0;
  if ((through > (room.read_through || 0) || joinsThrough > (room.join_read_through || 0)
      || (room.state === "chat" && !room.seen_chat))
      && !document.hidden && !teamReadAttempt) {
    const attempt = {room: room.id};
    teamReadAttempt = attempt;
    void teamRequest(`teams/${room.id}/seen`, messageRequest({through, joins_through: joinsThrough})).then(data => {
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
