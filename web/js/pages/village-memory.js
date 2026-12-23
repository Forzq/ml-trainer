"use strict";

const villageTraits = [
  { nature: "Мечтательная, любит тишину", places: ["lamp", "lake", "gazebo", "hill"], gift: "star",
    thought: "Хочу найти место, где в воде видно звёзды." },
  { nature: "Заботливый и застенчивый", places: ["garden", "bench", "lake", "workshop"], gift: "acorn",
    thought: "Хочу показать другу, что выросло у нас в саду." },
  { nature: "Вдумчивый книголюб", places: ["bench", "gazebo", "album", "lake"], gift: "book",
    thought: "Ищу тихий уголок, чтобы прочесть кому-нибудь новую главу." },
  { nature: "Общительная, любит приключения", places: ["album", "swing", "hill", "lake"], gift: "photo",
    thought: "Хочу поймать в кадре смешную мордочку!" },
  { nature: "Любознательный изобретатель", places: ["workshop", "treehouse", "swing", "hill"], gift: "box",
    thought: "Мне бы напарника, чтобы проверить одну задумку." },
  { nature: "Художница, замечает мелочи", places: ["gazebo", "garden", "treehouse", "lake"], gift: "heart",
    thought: "Хочу нарисовать наш посёлок на закате." },
];

const villageMoments = {
  plant: "посадили жёлудь", water: "полили дубок", harvest: "собрали жёлуди",
  fireside: "пели у костра", wish: "загадали желание", pass: "играли в мяч",
  lake: "наблюдали за кругами на озере", hill: "нашли на холме новые следы", lamp: "зажгли фонарь",
  workshop: "мастерили скамейку", bench: "читали вместе на скамейке", swing: "катались на качелях",
  gazebo: "устроили чаепитие в беседке", garden: "искали светлячков в саду", album: "листали альбом",
  treehouse: "встречали закат в домике", acorn: "перекидывались жёлудем", butterfly: "наблюдали за бабочкой",
  ball: "играли в футбол", bubbles: "лопали пузыри", portrait: "сделали общий снимок", surprise: "открыли подарок",
  feather: "поймали пёрышко", echo: "придумали танец", firefly: "ловили светлячков",
};

function villageMemoryText({ actor, partner, kind }) {
  return `${villagers[actor].name} и ${villagers[partner].name} ${villageMoments[kind]}.`;
}

async function openVillageMemory(config) {
  const legacyKey = `mockroom-oak:${direction}:${config.participant_login || "local"}`;
  let data = await api("/village");
  let old;
  try { old = JSON.parse(storage.get(legacyKey)); } catch { /* Ignore broken legacy saves. */ }
  if ([1, 2, 3].includes(old?.stage) && Number.isInteger(old.gardener) && villagers[old.gardener] && state.config === config) {
    if (old.stage > data.stage) {
      data = await api("/village/oak", { method: "POST",
        body: { revision: data.revision, stage: old.stage, gardener: old.gardener } });
    }
    if (data.stage >= old.stage) storage.remove(legacyKey);
  }

  const listeners = [];
  let writing = Promise.resolve();
  return {
    get data() { return data; },
    subscribe(fn) { listeners.push(fn); fn(data); },
    remember({ id: kind, cast: [actor, partner] }) {
      if (!villageMoments[kind]) return;
      const save = async () => {
        if (state.config !== config) return;
        try {
          data = await api("/village/events", { method: "POST", keepalive: true,
            body: { revision: data.revision, kind, actor, partner } });
          listeners.forEach(fn => fn(data));
        } catch {
          listeners.forEach(fn => fn(data, true));
        }
      };
      writing = writing.then(save);
    },
    partner(actor, exclude = []) {
      const row = data.affinity[actor];
      const choices = villagers.map((_, i) => i).filter(i => i !== actor && !exclude.includes(i));
      // Familiar neighbours are favoured, but a stranger can still be invited.
      const weight = i => 1 + Math.min(row[i], 10) * .35;
      let pick = Math.random() * choices.reduce((sum, i) => sum + weight(i), 0);
      return choices.find(i => (pick -= weight(i)) <= 0) ?? choices[0];
    },
    profile(index) {
      const trait = villageTraits[index];
      const friends = data.affinity[index].map((score, i) => ({ score, i })).filter(f => f.score)
        .sort((a, b) => b.score - a.score).slice(0, 3);
      const memories = data.memories[index];
      return `<div class="village-profile">
        <strong>${trait.nature}</strong><p>${trait.thought}</p>
        ${friends.map(({ i, score }) => `<span>${villagers[i].name} · ${score >= 18 ? "близкая дружба" : score >= 6 ? "дружба" : "знакомство"}</span>`).join("")}
        ${memories.length ? `<h3>Воспоминания</h3>${memories.slice(0, 3).map(m => `<p>${villageMemoryText(m)}</p>`).join("")}` : ""}
      </div>`;
    },
  };
}
