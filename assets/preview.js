// Browser-only sample riders. This module has no access to the bot or its database.
let own;
let people = [];
let incoming;
let matches = [];
let sent = [];
let friends = [];

export function save(profile, file, today) {
  const end = new Date(today + "T12:00:00Z");
  end.setUTCDate(end.getUTCDate() + 7);
  const base = {
    sport: "ski", level: "middle", style: "piste", resort: "rosa",
    until: end.toISOString().slice(0, 10), media: "photo",
  };
  if (!own) {
    const examples = [
      {name: "Алина", age: 27, level: "advanced", style: "both", bio: "Катаюсь с первого подъёмника. Ищу компанию на пару утренних спусков и кофе на вершине."},
      {name: "Максим", age: 29, sport: "snow", bio: "Люблю длинные спуски. Кто завтра на гору?"},
      {name: "Лера", age: 32, bio: "Катаюсь в спокойном темпе, люблю синие трассы.", note: "Встретимся у подъёмника утром?"},
      {name: "Артём", age: 34, sport: "snow", style: "freeride", bio: "В Поляне до выходных. Люблю свежий снег."}
    ].map((details, index) => ({
      ...base, ...details, public_id: String(index), image: "assets/rider-" + index + ".webp",
      resort: profile?.resort && profile.resort !== "any" ? profile.resort : "rosa"
    }));
    people = examples.slice(0, 3);
    incoming = examples[2];
    matches = [examples[3]];
    own = profile ? { public_id: "self", paused: false } : {
      ...base, ...examples[3], public_id: "self", name: "Никита", age: 28, paused: false,
      bio: "Днём в горах, вечером за горячим чаем. Всегда рад новым маршрутам."
    };
    if (!profile) matches = [people.splice(1, 1)[0]];
  }
  Object.assign(own, profile);
  if (file || profile?.remove_media) {
    if (own.image?.startsWith("blob:")) URL.revokeObjectURL(own.image);
    own.media = file ? (file.type.startsWith("image/") ? "photo" : "video") : null;
    own.image = file ? URL.createObjectURL(file) : null;
  }
}

export function state(today) {
  const active = !own.paused && own.until >= today;
  return {registered: true, today, profile: own, matches, sent, friends,
    candidate: active ? people[0] : null, incoming: active ? incoming : null};
}

export function act({action, target, resort}) {
  if (action === "pause" || action === "resume") own.paused = action === "pause";
  if (action === "resort") own.resort = resort;
  if (action === "add_friend") {
    const person = [...people, incoming, ...matches].find(rider => rider?.public_id === target);
    if (person && !friends.some(friend => friend.public_id === target)) friends = [...friends, person];
  }
  if (action === "remove_friend") friends = friends.filter(person => person.public_id !== target);
  if (action === "accept" || action === "decline") {
    if (action === "accept") matches.unshift(incoming);
    people = people.filter(person => person !== incoming);
    incoming = null;
  }
  if (["like", "pass", "block"].includes(action) && people[0]?.public_id === target) {
    const rider = people.shift();
    if (rider === incoming) {
      if (action === "like") matches.unshift(rider);
      incoming = null;
    } else if (action === "like") sent.unshift(rider);
  }
}
