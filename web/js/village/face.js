"use strict";

function drawRaccoonHead(b, pose) {
  const { id, age, time, face, head, gesture, speaking, aimY } = pose;
  const scale = 1 - age * .047;
  const wink = Math.max(0, 1 - Math.abs((time + id * .81) % (3.4 + id * .21) - .14) / .12);
  const closed = Math.max(wink, gesture.happy);
  const hood = id === 3;
  const turn = face * 4;
  b.local(head.x, head.y, head.angle, () => {
    if (hood) {
      b.oval(0, 0, 43, 35, b.shade(b.coat, -36, 73), "#94441d", 1.4);
      b.oval(0, 1, 39, 31, "#8c4021");
    }
    for (const sign of [-1, 1]) {
      const twitch = Math.max(0, Math.sin(time * 2.3 + sign + id) - .9) * 2.3;
      b.local(sign * 23, -15, sign * (twitch + .06 * pose.air), () => {
        b.shape("M-12 -1 Q-10 -16 3 -23 Q11 -28 13 -15 Q16 0 7 11Z",
          b.shade(hood ? b.coat : b.cream, -23, 28), "#6e4b42", 1);
        b.shape("M-6 -4 Q7 -27 9 -15 L10 -3 8 -6 6 6Z", b.shade(["#301e2b", "#9d6963"], -20, 20));
        b.shape("M-4 -5 Q6 -17 7 -9 L6 -2Z", "#efae95");
      }, sign, 1);
    }
    b.shape("M-35 -3 C-32 -19 -20 -27 -5 -28 L-10 -33 Q-3 -33 1 -29 L5 -34 7 -28 Q30 -24 35 -5 L40 2 37 2 42 9 37 9 39 14 Q32 27 3 29 Q-28 29 -39 15 L-37 11 -43 10 -37 3 -41 3Z",
      b.shade(["#e2ccbc", "#a58b86", "#705a60"], -31, 59), "#6c4944", 1.1);
    b.shape("M-38 6 Q-25 8 -20 2 Q-6 5 0 9 Q15 2 36 4 L42 9 36 9 40 14 Q31 28 1 29 Q-26 30 -39 15 L-36 12 -42 10Z",
      b.shade(b.cream, 5, 25));
    b.local(turn, aimY * 2, 0, () => {
      for (const sign of [-1, 1]) {
        b.local(0, 0, 0, () => {
          b.shape("M3 4 Q7 -22 22 -17 Q29 -14 33 -4 L37 3 Q21 16 6 9Z",
            b.shade(b.cream, -17, 26));
          b.shape("M4 5 Q6 -11 17 -11 Q24 -12 30 -3 L36 3 32 4 34 6 Q23 13 10 10Z",
            b.shade(["#49323b", "#2a2029", "#5a4243"], -12, 24));
          b.oval(26, 13, 5, 2.1, "#e690777d");
          const eyeScale = 1 - .07 * face * sign;
          b.local(15, .3, -.07, () => {
            if (closed > .69) {
              b.shape("M-7 2 Q0 -5 7 2", null, "#130f19", 2.9);
              b.shape("M-6 4 Q0 -1 6 4", null, "#f7bba569", 1);
            } else {
              b.local(0, 0, 0, () => {
                b.oval(0, 0, 8.3, 8.6, "#fff3df", "#251823", 1.6);
                b.local(-1.3 + sign * face * 1.5, aimY * 1.5, 0, () => {
                  b.oval(0, 0, 6.7, 7.9, b.shade(["#231525", "#562b1f", "#e7a24e"], -7, 14), "#311c20", 1);
                  b.oval(0, -1.5, 5.2, 5.8, "#160f1d");
                  b.oval(-2 * sign, -4.5, 2.35, 2.35, "white");
                  b.oval(2 * sign, 2.5, 1.05, 1.05, "#ffefd2");
                });
              }, 1, 1 - closed * .89);
            }
          }, eyeScale, 1);
          b.shape("M9 -12 Q13 -16 18 -15", null, "#fff6e3", 2.5);
          if (id === 2) {
            b.oval(15, 0, 13.2, 12.5, "#a0caff0e", "#79212b", 4);
            b.oval(15, -.5, 13.2, 12.5, null, "#f2594a", 1.7);
            b.shape("M7 -9L11 -11", null, "#ffcfb3", 1.4);
          }
        }, sign, 1);
      }
      if (id === 2) b.shape("M-3 -2Q0 -4 3 -2", null, "#bd3936", 3);
      const jaw = Math.max(gesture.jaw, gesture.happy * .6,
        speaking ? .23 + .66 * Math.abs(Math.sin(time * 9.4)) : id === 1 ? .35 : 0);
      b.oval(face * 2, 14, 14.5, 9.7, b.cream);
      b.local(face * 2, 0, 0, () => {
        if (jaw > .1) {
          b.local(0, 15, 0, () => {
            b.shape("M-7 -1Q0 1 7 -1Q6 10 0 10Q-6 10 -7 -1", "#431728");
            b.oval(0, 6.7, 4, 2.5, "#f58783");
            b.shape("M-5 0l1 3 2 -3M2 0l2 3 1 -3", "#fffaee");
          }, 1, .52 + jaw * .5);
        }
        b.shape("M-8 13Q-5 17 0 13Q5 17 8 13M0 10V13", null, "#582e30", 1.35);
        b.shape("M-6 7C-6 3 6 3 6 7Q5 10 0 12Q-5 10 -6 7", b.shade(["#65505a", "#160e17"], 4, 6), "#281d26", 1);
        b.oval(-2.2, 6, 1.9, 1, "#eedad2");
      });
    });
    drawRaccoonHat(b, age, turn);
  }, scale, scale);
}

function drawRaccoonHat(b, age, turn) {
  if (b.id === 1) {
    b.local(turn * .4, -25, -.08, () => {
      b.oval(0, -3, 30, 13, b.coat, "#264639");
      b.oval(-4, -18, 8, 8, b.coat, "#315244");
      b.shape("M-31 6Q-33 -1 -26 -4Q0 -13 27 -3Q34 0 31 7Q0 -3 -31 8Z", b.shade(b.coat, -9, 19), "#22483e", 1.2);
      for (let x = -26; x < 30; x += 4) {
        b.oval(x, -2.6 + x * x * .006, .8, 3.2, "#c8f2bf75", null, 0, x * .01);
      }
    });
  } else if (b.id === 5) {
    b.local(-9 + turn * .35, -25, -.32, () => {
      b.oval(1, -3, 30, 12, b.coat, "#75324a");
      b.oval(3, -15, 5, 3, b.coat);
      b.shape("M-26 3Q0 -3 24 6L23 10Q-3 3 -26 9Z", b.shade(b.coat, 0, 10));
      for (let i = 0; i < 6; i++) b.oval(-16 + 5 * Math.sin(i * Math.PI / 3), 2 + 5 * Math.cos(i * Math.PI / 3), 3.3, 3.3, b.cream);
      b.oval(-16, 2, 4, 4, b.gold);
    });
  } else if (b.id === 0 && age === 2) {
    b.local(-3, -20, -.16, () => {
      b.shape("M-32 0Q-26 -21 -8 -29Q3 -34 22 -21L6 -21 29 1Z", b.shade(b.coat, -30, 33), "#45245e");
      b.oval(0, 0, 41, 5, b.shade(b.coat, -5, 11), "#4d2a67");
      b.star(-14, -10, 7);
      b.star(-3, -21, 3);
    });
  }
}
