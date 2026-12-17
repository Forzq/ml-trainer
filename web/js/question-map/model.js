"use strict";

const questionMapThemes = {
  devops_linux: { x: -220, y: -157, color: "#f2b84b", light: "#94620e" },
  devops_network: { x: 0, y: -195, color: "#e7d28f", light: "#8f6815" },
  devops_delivery: { x: 220, y: -157, color: "#f6a56c", light: "#9b5224" },
  devops_containers: { x: -220, y: 157, color: "#b9c9b3", light: "#586c51" },
  devops_infrastructure: { x: 0, y: 195, color: "#dec4a4", light: "#89633d" },
  devops_reliability: { x: 220, y: 157, color: "#f6d78e", light: "#85501c" },
  classical_ml: { x: -220, y: -157, color: "#b58af6", light: "#764aba" },
  data_science: { x: 208, y: -153, color: "#58b4f1", light: "#237eb5" },
  nlp: { x: -383, y: 58, color: "#52d0bc", light: "#167d70" },
  cv: { x: 357, y: 63, color: "#efbd64", light: "#9b650e" },
  dl: { x: -194, y: 240, color: "#eb8aa0", light: "#b14263" },
  ml_system_design: { x: 154, y: 220, color: "#969cfa", light: "#535bb5" },
};

function questionMapText(value) {
  return value.toLowerCase().replaceAll("ё", "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function buildQuestionMap(cards) {
  const topics = new Map(), nodes = [], links = new Map(), tagCounts = new Map();
  for (const card of cards) {
    if (!topics.has(card.topic_id)) {
      topics.set(card.topic_id, { id: card.topic_id, name: card.topic, nodes: [], ...questionMapThemes[card.topic_id] });
    }
    const topic = topics.get(card.topic_id);
    const tags = new Set(card.tags.filter((tag) => !LIBRARY_SOURCE_TAGS.includes(tag)).map(questionMapText).filter(Boolean));
    for (const tag of tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    const node = {
      card, topic, tags, neighbors: [],
      title: questionMapText(card.title),
      searchText: questionMapText([card.title, card.question, card.topic, card.level, ...tags].join(" ")),
    };
    topic.nodes.push(node);
    nodes.push(node);
  }

  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const affinity = (a, b) => {
    let score = 0;
    for (const tag of a.tags) {
      if (b.tags.has(tag)) score += 1 / Math.sqrt(tagCounts.get(tag) - 1);
    }
    return score;
  };
  const addLink = (a, b, weight = affinity(a, b)) => {
    const key = a.card.id < b.card.id ? `${a.card.id}:${b.card.id}` : `${b.card.id}:${a.card.id}`;
    if (links.has(key)) return;
    links.set(key, { a, b });
    a.neighbors.push({ node: b, weight });
    b.neighbors.push({ node: a, weight });
  };
  const groups = [...topics.values()];
  for (const [topicIndex, topic] of groups.entries()) {
    if (topic.x === undefined) {
      Object.assign(topic, { x: Math.cos(topicIndex) * 270, y: Math.sin(topicIndex) * 200,
        color: "#b58af6", light: "#764aba" });
    }
    topic.nodes.sort((a, b) => (a.card.skill_id ?? "").localeCompare(b.card.skill_id ?? "") || a.card.id - b.card.id);
    const size = Math.max(75, 13.6 * Math.sqrt(topic.nodes.length));
    const fractions = (id, salt) => ((Math.imul(id + salt, 2654435761) >>> 0) / 4294967296);
    for (const [index, node] of topic.nodes.entries()) {
      // Questions from the same curriculum branch occupy a nearby sector.
      const angle = 2 * Math.PI * (index + fractions(node.card.id, 13)) / topic.nodes.length + topicIndex;
      const radius = Math.sqrt(.12 + .88 * fractions(node.card.id, 32)) * size;
      node.x = topic.x + Math.cos(angle) * radius * 1.12;
      node.y = topic.y + Math.sin(angle) * radius * .95;
    }

    for (const [index, node] of topic.nodes.entries()) {
      // A local backbone keeps even questions without shared subject tags on the map.
      const earlier = topic.nodes.slice(0, index);
      if (earlier.length) addLink(node, earlier.reduce((best, other) =>
        distance(node, other) < distance(node, best) ? other : best));
      const related = topic.nodes.filter((other) => other !== node).map((other) => ({
        other, weight: affinity(node, other),
        sameSkill: Boolean(node.card.skill_id && node.card.skill_id === other.card.skill_id),
      })).filter(({ weight, sameSkill }) => weight || sameSkill);
      related.sort((a, b) => b.weight - a.weight || Number(b.sameSkill) - Number(a.sameSkill) ||
        distance(node, a.other) - distance(node, b.other));
      for (const { other, weight } of related.slice(0, 2)) addLink(node, other, weight);
    }
  }
  for (const [index, topic] of groups.entries()) {
    for (const otherTopic of groups.slice(index + 1)) {
      const matches = [];
      for (const a of topic.nodes) {
        for (const b of otherTopic.nodes) {
          const weight = affinity(a, b);
          if (weight) matches.push({ a, b, weight });
        }
      }
      matches.sort((a, b) => b.weight - a.weight || distance(a.a, a.b) - distance(b.a, b.b));
      const used = new Set();
      for (const { a, b, weight } of matches) {
        if (used.has(a) || used.has(b)) continue;
        addLink(a, b, weight);
        used.add(a).add(b);
        if (used.size === 6) break;
      }
    }
  }
  for (const node of nodes) {
    node.neighbors.sort((a, b) => b.weight - a.weight || distance(node, a.node) - distance(node, b.node));
  }
  return { nodes, links: [...links.values()], topics: groups, byId: new Map(nodes.map((node) => [node.card.id, node])) };
}

function searchQuestionMap(nodes, query) {
  const exactId = query.trim().match(/^#?(\d+)$/)?.[1];
  const term = questionMapText(query);
  if (!term) return [];
  const words = term.split(" ");
  return nodes.filter((node) => node.card.id === Number(exactId) || words.every((word) => node.searchText.includes(word)))
    .sort((a, b) => {
      const rank = (node) => {
        if (node.card.id === Number(exactId) || node.title === term) return 0;
        if (node.title.startsWith(term)) return 1;
        return node.title.includes(term) ? 2 : 3;
      };
      return rank(a) - rank(b) || a.card.id - b.card.id;
    });
}
