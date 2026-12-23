"use strict";

// Each beat is a percentage of one scene. Moves are relative to the resident's
// width. Props travel between resident centres, including on the two-row layout.
const villageGames = [
  {
    id: "acorn", cast: [1, 0], line: "Астра, лови! Ой… шапкой тоже считается!",
    play(move, prop) {
      move(0, [10, 0, 0, 8, .83], [19, -.13, .12, -9], [48, 0, 0], [75, -.15, 0, -8], [83, 0, .13]);
      move(1, [26, 0, 0], [35, .1, .2, 8], [43, 0, 0, -6, .84], [54, 0, .12, 8], [70, 0, 0]);
      prop("acorn", [10, 0, .05], [25, .48, 1, -140], [32, .81, .94, -200],
        [42, 1, .55, -260], [55, .91, .96, -160], [64, .5, 1, -90], [79, 0, .1]);
    },
  },
  {
    id: "butterfly", cast: [2, 3], line: "Ириска, замри. У тебя на ушке бабочка!",
    play(move, prop) {
      move(0, [18, .11, 0, 7], [33, .28, .23, 12], [42, .16, 0, 6, .88], [74, .05, 0, -8]);
      move(1, [12, 0, 0], [25, -.1, .14, -12], [45, 0, 0, 9], [64, 0, 0, -6], [90, 0, 0, -6]);
      prop("butterfly", [4, .12, .5], [19, .8, .67, 25], [33, .38, .94, -32],
        [47, .55, .54, 15], [60, .98, 1, -8], [73, .92, .62, -18], [94, .92, .62, -5]);
    },
  },
  {
    id: "ball", cast: [4, 5], line: "Рута, я в воротах! Эй, а хвостом отбивать можно?",
    play(move, prop) {
      move(0, [21, 0, 0], [29, .16, .08, 12], [40, -.08, 0, -8], [65, 0, 0], [78, .23, .24, 16], [89, 0, 0, 0, .86]);
      move(1, [9, -.13, .08, -12], [25, 0, 0], [48, 0, 0], [56, -.18, .09, -12], [69, 0, 0]);
      prop("ball", [6, .94, -.18], [19, .5, -.27, -160], [30, .2, -.06, -260],
        [42, .52, .23, -100], [56, .86, -.15, 100], [67, .5, .47, -60], [78, .16, .37, -180], [91, .58, .92, -350]);
    },
  },
  {
    id: "bubbles", cast: [1, 2], line: "Бук, давай наперегонки! Кто первый лопнет три пузыря?",
    play(move, prop) {
      move(0, [15, .16, .18, 8], [34, 0, 0], [61, .22, .29, 11], [72, 0, 0, 0, .9]);
      move(1, [22, 0, 0], [39, -.22, .23, -8], [50, 0, 0], [66, 0, 0], [81, -.2, .28, -10]);
      for (const [t, end] of [[39, .82], [61, .18], [81, .82]]) {
        prop("bubble", [t - 31, .48, .04, 0, .35], [t - 12, .62, .32], [t, end, .59, 0, 1.16]);
        prop("glint", [t, end, .59], [t + 10, end, .72, 30, .35]);
      }
    },
  },
  {
    id: "portrait", cast: [3, 2], line: "Бук, скажи «сы-ы-ыр»! Опять в кадре одни лапки…",
    play(move, prop) {
      move(0, [15, -.08, 0, -9], [44, -.08, 0, -9], [49, .08, .08, 5], [75, -.1, 0, -5]);
      move(1, [16, 0, 0, 9], [35, 0, 0, -9, .8], [45, .05, .37, 12], [56, 0, 0, 0, .84], [80, .16, 0, 8]);
      prop("glint", [41, .18, .16, 0, .3], [46, .18, .16, 30, 1.6], [51, .18, .16, 60, .4]);
      prop("photo", [51, .1, .1, -15, .45], [72, .5, .38, 9, 1.4], [95, .5, .33, -5, 1.4]);
    },
  },
  {
    id: "surprise", cast: [5, 4], line: "Шпунт, ты точно положил в коробку только пружинку?",
    play(move, prop) {
      move(0, [21, -.19, 0, -12], [45, -.22, 0, -14, .88], [56, .1, .32, 13], [75, 0, 0, -6]);
      move(1, [15, .13, 0, 7], [43, .2, 0, 12], [59, -.08, .25, -12], [75, 0, 0, 5]);
      prop("box", [4, 1, 0], [25, .5, -.14], [36, .5, -.14, -12], [42, .5, -.14, 14], [47, .5, -.14, -12], [85, .5, -.14]);
      for (const end of [.15, .5, .85]) {
        prop("star", [48, .5, -.1, 0, .2], [62, end, end === .5 ? 1 : .65, 140], [85, end, .38, 270, .55]);
      }
    },
  },
  {
    id: "feather", cast: [0, 1], line: "Кедр, что у тебя на носу? Только не чи… Будь здоров!",
    play(move, prop) {
      move(0, [20, .09, 0, 7], [53, .13, 0, 10], [66, -.05, .14, -8], [86, 0, 0, 3, .92]);
      move(1, [30, 0, 0, -5], [46, 0, 0, 8], [53, .07, .06, 13], [59, -.16, 0, -15, .78], [72, 0, 0]);
      prop("feather", [4, .46, .99, -25], [20, .87, .65, 35], [36, .94, .19, -10],
        [54, .97, .21, 14], [64, .38, .65, -175], [79, .1, .48, -320], [92, .15, .25, -368]);
    },
  },
  {
    id: "echo", cast: [3, 4], line: "Шпунт, повторяй за мной. Два притопа, хвост налево!",
    play(move, prop) {
      for (const i of [0, 1]) {
        const t = 5 + i * 36;
        move(i, [t, 0, 0], [t + 6, 0, .14, 7], [t + 12, 0, 0], [t + 18, 0, .14, -7],
          [t + 24, 0, 0], [t + 31, -.12, 0, -13], [t + 36, 0, 0], [87, 0, .18, 8]);
        prop("note", [t, i, .47, -15], [t + 22, .5, .85, 20], [t + 35, 1 - i, .55]);
      }
    },
  },
  {
    id: "firefly", cast: [4, 5], line: "Тихо, Рута, я поймал фонарик! А куда делся свет?",
    play(move, prop) {
      move(0, [14, .1, .12, 12], [29, 0, 0], [43, .24, .24, 11], [55, .25, 0, 11, .83], [77, .12, 0, -12]);
      move(1, [12, 0, 0], [26, -.12, .23, -10], [44, 0, 0], [63, -.14, 0, -9], [83, 0, .12, 7]);
      prop("firefly", [4, .42, .18], [14, .26, .76], [26, .78, .91], [43, .29, .52], [52, .22, .04, 0, .35]);
      prop("firefly", [68, .01, .57], [77, .45, .89, 25], [91, 1, .67]);
    },
  },
  {
    id: "wave", cast: [0, 1, 2, 3, 4, 5], line: "Пускаем волну от сада до домика! А теперь все вместе!",
    play(move, prop) {
      for (let i = 0; i < 6; i++) {
        const t = 4 + i * 10;
        move(i, [t, 0, 0, 0, .84], [t + 8, 0, .32, 9], [t + 16, 0, 0, -4, .91],
          [73, 0, 0], [80, 0, 0, 0, .85], [88, 0, .25, i % 2 ? -7 : 7]);
        prop("star", [t, i, .55, 0, .4], [t + 8, i, 1.03, 75], [t + 17, i, .68, 145, .5]);
      }
    },
  },
];

// Reserve two places for the visitors. Give the other four the closest vacant
// spots around them, including their nameplates and clickable areas.
function seatVillageAudience(clearing, bounds, duration) {
  const seats = bounds.height > bounds.width
    ? [[.83, .87], [.16, .51], [.5, .51], [.84, .51]]
    : [[.08, .74], [.25, .86], [.75, .74], [.92, .86]];
  const waiting = [...clearing.querySelectorAll(".village-resident:not([data-playing])")].map(button => {
    button.setAttribute("data-playing", "");
    const rect = button.getBoundingClientRect();
    return { button, x: rect.left + rect.width / 2, y: rect.bottom };
  });
  return seats.map(([x, y]) => {
    const dx = item => bounds.left + x * bounds.width - item.x;
    const dy = item => bounds.top + y * bounds.height - item.y;
    const distance = item => Math.hypot(dx(item), dy(item));
    waiting.sort((a, b) => distance(a) - distance(b));
    const item = waiting.shift();
    const { button } = item;
    button.dataset.watch = Math.sign(dx(item)) || 1;
    const translate = `${dx(item)}px ${dy(item)}px`;
    return button.animate([{ translate: "0px 0px", easing: "ease-in-out" },
      { offset: .24, translate }, { offset: .76, translate, easing: "ease-in-out" },
      { translate: "0px 0px" }], { duration, id: "watch" });
  });
}

function animateVillageGame(clearing, game, duration) {
  const actors = game.cast.map(id => clearing.querySelector(`[data-resident="${id}"]`));
  clearing.dataset.game = game.id;
  actors.forEach(button => button.setAttribute("data-playing", ""));
  const bounds = clearing.getBoundingClientRect();
  const positions = actors.map(button => button.getBoundingClientRect());
  const unit = Math.min(positions[0].width, bounds.height * .28);
  const animations = game.meeting ? seatVillageAudience(clearing, bounds, duration) : [];
  const orientation = positions[0].left <= positions[1].left ? 1 : -1;
  // A meeting can bring neighbours from different rows to the same patch of grass.
  const targets = game.meeting && positions.map((rect, i) => {
    const side = (i ? 1 : -1) * orientation;
    const x = game.meeting.x + side * unit * .73;
    const y = game.meeting.y;
    actors[i].setAttribute("data-visiting", "");
    return { x, y, dx: x - rect.left - rect.width / 2, dy: y - rect.bottom };
  });
  function move(i, ...beats) {
    let poses = [[0, 0, 0], ...beats, [100, 0, 0]];
    if (targets) {
      const { dx, dy } = targets[i];
      const facing = (i ? -1 : 1) * orientation;
      const walk = Math.sign(dx) || facing;
      poses = [[0, 0, 0, walk, 1, 0], [26, dx / unit, 0, facing, 1, dy],
        ...beats.map(([time, step, lift, pose]) => [time, dx / unit + step * orientation, lift, facing, pose === "sit" ? .8 : 1, dy]),
        [74, dx / unit, 0, -walk, 1, dy], [100, 0, 0, -walk, 1, 0]];
    }
    const frames = poses.map(([time, step, lift, , , ground = 0], j) => ({
      offset: time / 100, transform: `translate(${step * unit}px, ${ground - lift * unit}px)`,
      easing: lift > 0 ? "ease-in" : poses[j + 1]?.[2] > 0 ? "ease-out" : "ease-in-out",
    }));
    const motion = actors[i].querySelector(".resident-motion").animate(frames, duration);
    villageMotionTracks.set(motion, poses);
    animations.push(motion);
  }

  function prop(kind, ...beats) {
    const cx = bounds.left + bounds.width / 2, cy = bounds.top + bounds.height / 2;
    const frames = beats.map(([time, index, lift, angle = 0, scale = 1]) => {
      const anchors = targets || positions;
      const a = anchors[Math.floor(index)], b = anchors[Math.ceil(index)];
      const between = (start, end) => start + (end - start) * (index % 1);
      const x = targets ? between(a.x, b.x) : between(a.left + a.width / 2, b.left + b.width / 2);
      const y = (targets ? a.y : between(a.top + a.height * .46, b.top + b.height * .46)) - lift * unit;
      return { offset: time / 100, opacity: 1,
        transform: `translate(${x - cx}px, ${y - cy}px) rotate(${angle}deg) scale(${scale})` };
    });
    const first = frames[0], last = frames.at(-1);
    frames.unshift({ ...first, offset: Math.max(0, first.offset - .035), opacity: 0 });
    frames.push({ ...last, offset: Math.min(1, last.offset + .035), opacity: 0 });
    animations.push(villageEffect(clearing, kind, cx, cy, frames, duration));
  }

  game.play(move, prop);
  return () => {
    for (const animation of animations) {
      const element = animation.effect.target;
      animation.cancel();
      if (element.classList.contains("village-effect")) element.remove();
    }
    clearing.querySelectorAll("[data-playing]").forEach(button => {
      button.removeAttribute("data-playing");
      button.removeAttribute("data-visiting");
      button.removeAttribute("data-watch");
    });
    delete clearing.dataset.game;
  };
}
