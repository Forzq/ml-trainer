"use strict";

// Keep the trainer's saved reference and narration in plain text.
const displayMath = [
  [
    "Для события H и положительного теста P(H|+)=P(+|H)P(H)/P(+), где P(+)=P(+|H)P(H)+P(+|¬H)P(¬H).",
    String.raw`Для события \(H\) и положительного теста:
\[
\begin{gathered}
P(H\mid +)=\frac{P(+\mid H)\,P(H)}{P(+)}\\[0.35em]
\begin{aligned}
P(+) &= P(+\mid H)\,P(H)\\
&\quad {}+ P(+\mid \neg H)\,P(\neg H)
\end{aligned}
\end{gathered}
\]`,
  ],
  [
    "Аналог для производства: P(линия 2 | брак)=(0,2·0,05)/(0,8·0,01+0,2·0,05)=5/9≈55,6%.",
    String.raw`Аналог для производства:
\[
\begin{gathered}
P(\text{линия 2}\mid \text{брак})\\
= \frac{0{,}2\cdot 0{,}05}{0{,}8\cdot 0{,}01+0{,}2\cdot 0{,}05}\\
= \frac{5}{9}\approx 55{,}6\%
\end{gathered}
\]`,
  ],
];

const mathMarkup = /(\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$|(?<![\\$])\$(?![\s$])[^$\r\n]*?[^\s$]\$(?![\d$]))/u;
const escapeMathPattern = (value) => value.replace(/[.*+?^\$\{\}()|[\]\\]/g, "\\$&");
const knownMath = Array.from(mathNotation.keys()).sort((a, b) => b.length - a.length)
  .map(escapeMathPattern).join("|");
const mathNumber = String.raw`\d+(?:[,.]\d+)?`;
const simpleMath = [
  String.raw`${mathNumber}[ \t]*/[ \t]*${mathNumber}`,
  String.raw`(?:\d+|[A-Za-z])(?:[ \t]*×[ \t]*(?:\d+|[A-Za-z]))+`,
  String.raw`[A-Za-z\u0370-\u03ff][₀-₉₊₋ᵢⱼₖₘₙₜᵧₓ]+[⁻⁰¹²³⁴⁵⁶⁷⁸⁹ᵀⁿ]*|[A-Za-z\u0370-\u03ff\d]+[⁻⁰¹²³⁴⁵⁶⁷⁸⁹ᵀⁿ]+`,
  String.raw`(?:[A-Za-z]|[A-Z]{2,5}|[\u0370-\u03ff])[ \t]*(?:=[ \t]*(?!=)|[≈≤≥<>][ \t]*)[−-]?${mathNumber}%?`,
  String.raw`[≈≤≥<>][ \t]*[−-]?${mathNumber}%?`,
  String.raw`[−-]?${mathNumber}(?:[ \t]*[+\u2212·=≈][ \t]*[−-]?${mathNumber}%?)+`,
].join("|");
const plainMath = new RegExp(String.raw`(?<![\p{L}\p{N}_/])(?<!\d[,.])(?:${knownMath}|${simpleMath})(?![\p{L}\p{N}_/]|[,.]\d)`, "gu");
const subscriptSymbols = "₀₁₂₃₄₅₆₇₈₉₊₋ᵢⱼₖₘₙₜᵧₓ";
const superscriptSymbols = "⁰¹²³⁴⁵⁶⁷⁸⁹⁻ᵀⁿ";
const mathOperators = { "×": "\\times ", "·": "\\cdot ", "≈": "\\approx ", "≤": "\\le ", "≥": "\\ge ", "%": "\\%" };
const decimalTeX = (value) => value.replaceAll(",", "{,}");

function normalizeScript(part, symbols, values) {
  return Array.from(part, (character) => values[symbols.indexOf(character)]).join("");
}

function simpleMathTeX(expression) {
  const fraction = /^([\d,.]+)\s*\/\s*([\d,.]+)$/.exec(expression);
  if (fraction) return "\\frac{" + decimalTeX(fraction[1]) + "}{" + decimalTeX(fraction[2]) + "}";
  return expression
    .replace(/\d,\d/g, decimalTeX)
    .replace(/[₀-₉₊₋ᵢⱼₖₘₙₜᵧₓ]+/g, (part) => "_{" + normalizeScript(part, subscriptSymbols, "0123456789+-ijkmntyx") + "}")
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻ᵀⁿ]+/g, (part) => "^{" + normalizeScript(part, superscriptSymbols, "0123456789-Tn") + "}")
    .replace(/[×·≈≤≥%]/g, (c) => mathOperators[c])
    .replaceAll("−", "-");
}

function formatMathText(text, explicitOnly = false) {
  return text.split(mathMarkup).map((part, index) => {
    if (index % 2) {
      if (part.startsWith("$") && !part.startsWith("$$")) return "\\(" + part.slice(1, -1) + "\\)";
      return part;
    }
    if (explicitOnly) return part;
    const formatted = displayMath.reduce((value, [plain, tex]) => value.replaceAll(plain, tex), part);
    if (formatted !== part) return formatMathText(formatted);
    return part.replace(plainMath, (expression) => {
      if (expression === "50/50" || expression === "0/1") return expression;
      return "\\(" + (mathNotation.get(expression) ?? simpleMathTeX(expression)) + "\\)";
    });
  }).join("");
}

function renderMathWithin(container) {
  if (!globalThis.renderMathInElement) return;
  for (const element of container.querySelectorAll("[data-math]")) {
    if (element.querySelector(".katex")) continue;
    const text = element.textContent;
    const formatted = formatMathText(text, element.dataset.math === "explicit");
    if (formatted === text && !mathMarkup.test(text)) continue;
    if (formatted !== text) element.textContent = formatted;
    renderMathInElement(element, {
      trust: false,
      strict: "ignore",
      maxExpand: 200,
      maxSize: 10,
    });
  }
}
