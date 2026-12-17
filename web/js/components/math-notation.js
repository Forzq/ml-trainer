"use strict";

// Exact equivalents for formulas that the question bank stores as plain text.
const mathNotation = new Map(String.raw`
TP/(TP+FP) => \frac{TP}{TP+FP}
TP/(TP+FN) => \frac{TP}{TP+FN}
FP/(FP+TN) => \frac{FP}{FP+TN}
TN/(TN+FP) => \frac{TN}{TN+FP}
FPR = FP/(FP+TN) => \mathrm{FPR}=\frac{FP}{FP+TN}
TPR = TP/(TP+FN) => \mathrm{TPR}=\frac{TP}{TP+FN}
F1 = 2PR/(P+R) => F_1=\frac{2PR}{P+R}
R² = 1 − SS_res/SS_tot => R^2=1-\frac{SS_{\mathrm{res}}}{SS_{\mathrm{tot}}}
AUC = P(s₊ > s₋)+0,5·P(s₊ = s₋) => \mathrm{AUC}=P(s_+>s_-)+0{,}5\cdot P(s_+=s_-)
2 × AUC − 1 => 2\times\mathrm{AUC}-1
precision ≥ 98% => \mathrm{precision}\ge 98\%
−ln(p) => -\ln(p)
−ln(1−p) => -\ln(1-p)
−ln(0,8) − ln(0,7) = −ln(0,56) => -\ln(0{,}8)-\ln(0{,}7)=-\ln(0{,}56)
z = w·x + b => z=w\cdot x+b
z = w·h + b => z=w\cdot h+b
p = 1/(1+exp(−z)) => p=\frac{1}{1+\exp(-z)}
p = sigmoid(w·x+b) => p=\operatorname{sigmoid}(w\cdot x+b)
p = sigmoid(Xw) => p=\operatorname{sigmoid}(Xw)
w·x+b=0 => w\cdot x+b=0
ln(t/(1−t)) => \ln\!\frac{t}{1-t}
x₁−2x₂+1=0 => x_1-2x_2+1=0
x₁−2x₂+1 => x_1-2x_2+1
x₁x₂ => x_1x_2
L(w)+λ∑|w_j| => L(w)+\lambda\sum_j|w_j|
|w_j| => |w_j|
w_j=0 => w_j=0
L(w) = (w − 3)² => L(w)=(w-3)^2
L(w) = (w−3)² => L(w)=(w-3)^2
w = 0 − 0,1 × (−6) = 0,6 => w=0-0{,}1\times(-6)=0{,}6
2(w − 3) => 2(w-3)
MSE = ‖Xw − y‖²/n => \mathrm{MSE}=\frac{\lVert Xw-y\rVert^2}{n}
(2/n) Xᵀ(Xw − y) => \frac{2}{n}X^\mathsf{T}(Xw-y)
(1/n) Xᵀ(p − y) => \frac{1}{n}X^\mathsf{T}(p-y)
(ŷ−y)x => (\hat{y}-y)x
(0,3−1)×2=−1,4 => (0{,}3-1)\times2=-1{,}4
(1+x·z)² => (1+x\cdot z)^2
K(x,z)=exp(−gamma·||x−z||²) => K(x,z)=\exp(-\gamma\lVert x-z\rVert^2)
p/(1−p) => \frac{p}{1-p}
sp/(1−p+sp) => \frac{sp}{1-p+sp}
(0,1/0,9)/(0,5/0,5) => \frac{0{,}1/0{,}9}{0{,}5/0{,}5}
p ≥ C_FP/(C_FP+C_FN) => p\ge\frac{C_{\mathrm{FP}}}{C_{\mathrm{FP}}+C_{\mathrm{FN}}}
C_FP/(C_FP+C_FN) => \frac{C_{\mathrm{FP}}}{C_{\mathrm{FP}}+C_{\mathrm{FN}}}
σ²[ρ + (1−ρ)/M] => \sigma^2\left[\rho+\frac{1-\rho}{M}\right]
σ² × [ρ + (1 − ρ) / M] => \sigma^2\left[\rho+\frac{1-\rho}{M}\right]
(1 − 1/n)ⁿ => \left(1-\frac{1}{n}\right)^n
(1−1/n)ⁿ => \left(1-\frac{1}{n}\right)^n
½(y − F)² => \tfrac12(y-F)^2
P(A∩B)=P(A)P(B) => P(A\cap B)=P(A)P(B)
P(A∩B)/P(B) => \frac{P(A\cap B)}{P(B)}
P(B|A)=P(A и B)/P(A) => P(B\mid A)=\frac{P(A\cap B)}{P(A)}
P(B)>0 => P(B)>0
P(B|A) => P(B\mid A)
P(H|+) = P(+|H)P(H) / [P(+|H)P(H) + P(+|не H)P(не H)] => P(H\mid +)=\frac{P(+\mid H)P(H)}{P(+\mid H)P(H)+P(+\mid\neg H)P(\neg H)}
z = (X − μ)/σ => z=\frac{X-\mu}{\sigma}
z=(x−μ)/σ => z=\frac{x-\mu}{\sigma}
r = cov(X,Y)/(σXσY) => r=\frac{\operatorname{cov}(X,Y)}{\sigma_X\sigma_Y}
σ/√n => \frac{\sigma}{\sqrt{n}}
(n−1)σ² => (n-1)\sigma^2
(O−E)²/E => \frac{(O-E)^2}{E}
(r−1)(c−1) => (r-1)(c-1)
g(a,b)=a/b => g(a,b)=\frac{a}{b}
−A/B² => -\frac{A}{B^2}
p₍ᵢ₎ ≤ i·q/m => p_{(i)}\le \frac{iq}{m}
kα/m => \frac{k\alpha}{m}
α/m => \frac{\alpha}{m}
n ≈ 2σ²(z_{1−α/2}+z_{1−β})²/Δ² => n\approx\frac{2\sigma^2(z_{1-\alpha/2}+z_{1-\beta})^2}{\Delta^2}
Cov(Y,X)/Var(X) => \frac{\operatorname{Cov}(Y,X)}{\operatorname{Var}(X)}
exp(sigma^2/2) => \exp\!\left(\frac{\sigma^2}{2}\right)
H(P) = минус сумма p log p => H(P)=-\sum_i p_i\log p_i
KL(P||Q) = сумма p log(p/q) => D_{\mathrm{KL}}(P\parallel Q)=\sum_i p_i\log\frac{p_i}{q_i}
KL(P||Q) => D_{\mathrm{KL}}(P\parallel Q)
log(P/Q) => \log\!\frac{P}{Q}
X = UΣVᵀ => X=U\Sigma V^\mathsf{T}
UΣVᵀ => U\Sigma V^\mathsf{T}
aᵀX => a^\mathsf{T}X
aᵀΣa => a^\mathsf{T}\Sigma a
a^T Cov(X) a => a^\mathsf{T}\operatorname{Cov}(X)a
a^T X => a^\mathsf{T}X
cov(Xᵢ, Xᵢ) = Var(Xᵢ) => \operatorname{cov}(X_i,X_i)=\operatorname{Var}(X_i)
cov(X_i,X_j)=cov(X_j,X_i) => \operatorname{cov}(X_i,X_j)=\operatorname{cov}(X_j,X_i)
CATE = E[Y(1)−Y(0)|X] => \mathrm{CATE}=\mathbb{E}[Y(1)-Y(0)\mid X]
ln(N/df) => \ln\!\frac{N}{\mathrm{df}}
√dₖ => \sqrt{d_k}
2√2 => 2\sqrt{2}
q = (√2; 0) => q=(\sqrt{2},0)
√2 => \sqrt{2}
d_model/h => \frac{d_{\mathrm{model}}}{h}
d_model = 512 => d_{\mathrm{model}}=512
d_out×d_in => d_{\mathrm{out}}\times d_{\mathrm{in}}
r·(d_in+d_out) => r\cdot(d_{\mathrm{in}}+d_{\mathrm{out}})
ΔW = B A => \Delta W=BA
ΔW = sBA => \Delta W=sBA
W + (alpha/r)BA => W+\frac{\alpha}{r}BA
1/(k+rank) => \frac{1}{k+\mathrm{rank}}
min(1, p/q) => \min\!\left(1,\frac{p}{q}\right)
floor((N + 2P − D(K−1) − 1)/S) + 1 => \left\lfloor\frac{N+2P-D(K-1)-1}{S}\right\rfloor+1
IoU = |A∩B|/|A∪B| => \mathrm{IoU}=\frac{|A\cap B|}{|A\cup B|}
Dice = 2|A∩B|/(|A|+|B|) => \mathrm{Dice}=\frac{2|A\cap B|}{|A|+|B|}
1 + d(K−1) => 1+d(K-1)
C_out·C_in·k_h·k_w => C_{\mathrm{out}}C_{\mathrm{in}}k_hk_w
H·W·C_in·C_out => H\,W\,C_{\mathrm{in}}\,C_{\mathrm{out}}
H_out·W_out·C_in·C_out·k² => H_{\mathrm{out}}W_{\mathrm{out}}C_{\mathrm{in}}C_{\mathrm{out}}k^2
H_out·W_out·(C_in·k² + C_in·C_out) => H_{\mathrm{out}}W_{\mathrm{out}}(C_{\mathrm{in}}k^2+C_{\mathrm{in}}C_{\mathrm{out}})
y = F(x) + x => y=F(x)+x
y = x + F(x) => y=x+F(x)
y=x+F(x) => y=x+F(x)
F = K₂^{-T} E K₁^{-1} => F=K_2^{-\mathsf{T}}E K_1^{-1}
x₂ᵀFx₁=0 => x_2^\mathsf{T}F x_1=0
x₂ᵀFx₁ = 0 => x_2^\mathsf{T}F x_1=0
x = λx1 + (1−λ)x2 => x=\lambda x_1+(1-\lambda)x_2
y = λy1 + (1−λ)y2 => y=\lambda y_1+(1-\lambda)y_2
λx₁+(1−λ)x₂ => \lambda x_1+(1-\lambda)x_2
y = f(w·x + b) => y=f(w\cdot x+b)
W₂(W₁x+b₁)+b₂ => W_2(W_1x+b_1)+b_2
W₂(W₁x + b₁) + b₂ => W_2(W_1x+b_1)+b_2
W₂W₁ => W_2W_1
W₂b₁+b₂ => W_2b_1+b_2
W₂b₁ + b₂ => W_2b_1+b_2
y = W2(W1·x + b1) + b2 => y=W_2(W_1x+b_1)+b_2
W2·W1 => W_2W_1
W2·b1 + b2 => W_2b_1+b_2
p_i = exp(z_i), делённому на сумму exp(z_j) по всем классам => p_i=\frac{\exp(z_i)}{\sum_j\exp(z_j)}
L = (y−t)² => L=(y-t)^2
∂L/∂w = 2(y−t)x => \frac{\partial L}{\partial w}=2(y-t)x
y = g(f(x)) => y=g(f(x))
g′(f(x))f′(x) => g'(f(x))f'(x)
dL/dx = dL/dy, умноженное на dy/dx => \frac{dL}{dx}=\frac{dL}{dy}\cdot\frac{dy}{dx}
dL/dz = 2z => \frac{dL}{dz}=2z
dz/dx = 2 => \frac{dz}{dx}=2
dL/dx = 4z => \frac{dL}{dx}=4z
1/(1−p) => \frac{1}{1-p}
loss / 4 => \frac{\mathrm{loss}}{4}
C/G => \frac{C}{G}
y = Wx => y=Wx
Wᵀg => W^\mathsf{T}g
2/(fan-in + fan-out) => \frac{2}{\mathrm{fan}_{\mathrm{in}}+\mathrm{fan}_{\mathrm{out}}}
2/(fan_in+fan_out) => \frac{2}{\mathrm{fan}_{\mathrm{in}}+\mathrm{fan}_{\mathrm{out}}}
2/fan-in => \frac{2}{\mathrm{fan}_{\mathrm{in}}}
2/fan_in => \frac{2}{\mathrm{fan}_{\mathrm{in}}}
(λ/2)‖w‖² => \frac{\lambda}{2}\lVert w\rVert^2
w ← w − ηg − ηλw => w\gets w-\eta g-\eta\lambda w
M/scale => \frac{M}{\mathrm{scale}}
I + dF/dx => I+\frac{dF}{dx}
I + J_F => I+J_F
1 - epsilon => 1-\varepsilon
epsilon/K => \frac{\varepsilon}{K}
-Σ y_k log p_k => -\sum_k y_k\log p_k
w_c ∝ q_c/π_c => w_c\propto\frac{q_c}{\pi_c}
π_c·w_c ∝ q_c => \pi_c w_c\propto q_c
1/T² => \frac{1}{T^2}
P·S_r/N => \frac{P S_r}{N}
P·n_r/N => \frac{P n_r}{N}
R / N_global => \frac{R}{N_{\mathrm{global}}}
xₜ = √ᾱₜ x₀ + √(1−ᾱₜ) ε => x_t=\sqrt{\bar{\alpha}_t}x_0+\sqrt{1-\bar{\alpha}_t}\,\varepsilon
xt = α_t·x0 + σ_t·ε => x_t=\alpha_t x_0+\sigma_t\varepsilon
α_t²+σ_t²=1 => \alpha_t^2+\sigma_t^2=1
v = α_t·ε − σ_t·x0 => v=\alpha_t\varepsilon-\sigma_t x_0
1/N₊ => \frac{1}{N_+}
1/N₋ => \frac{1}{N_-}
(1/2)(1/2)=1/4 => \frac12\cdot\frac12=\frac14
(1/2)(1/2)+(1/2)·1=3/4 => \frac12\cdot\frac12+\frac12\cdot1=\frac34
(1/4)/(3/4)=1/3 => \frac{\frac14}{\frac34}=\frac13
(1/4)/(3/4) = 1/3 => \frac{\frac14}{\frac34}=\frac13
P@2=1/2, P@3=2/3, AP=(1/2+2/3)/2=7/12 => P@2=\frac12,\ P@3=\frac23,\ \mathrm{AP}=\frac{\frac12+\frac23}{2}=\frac7{12}
AP = (1/2 + 2/3)/2 = 7/12 => \mathrm{AP}=\frac{\frac12+\frac23}{2}=\frac7{12}
K(K−1)/2 => \frac{K(K-1)}{2}
k/(i−1) => \frac{k}{i-1}
1−1/i => 1-\frac{1}{i}
k/i => \frac{k}{i}
CTR = SUM(clicked) / COUNT(*) => \mathrm{CTR}=\frac{\operatorname{SUM}(\mathrm{clicked})}{\operatorname{COUNT}(*)}
√(0,1·0,9/10000+0,12·0,88/10000)≈0,00442 => \sqrt{\frac{0{,}1\cdot0{,}9}{10000}+\frac{0{,}12\cdot0{,}88}{10000}}\approx0{,}00442
p(1−p)/n => \frac{p(1-p)}{n}
ceil(log(1−p) / log(1−w³)) => \left\lceil\frac{\log(1-p)}{\log(1-w^3)}\right\rceil
√(436 / 104) ≈ 2,05 => \sqrt{\frac{436}{104}}\approx 2{,}05
80 / (80 + 99) ≈ 45% => \frac{80}{80+99}\approx45\%
80 / 180 ≈ 44,4% => \frac{80}{180}\approx44{,}4\%
(9 + 3) / 13 ≈ 92,3% => \frac{9+3}{13}\approx92{,}3\%
(50%+10%)/2=30% => \frac{50\%+10\%}{2}=30\%
(0,5 + 0,75)/2 = 0,625 => \frac{0{,}5+0{,}75}{2}=0{,}625
1 − 1/K => 1-\frac{1}{K}
log₂K => \log_2 K
2 × 40 × 8 × 128 × 2 => 2\times40\times8\times128\times2
2×40×8×128×2 = 163 840 => 2\times40\times8\times128\times2=163\,840
18C² => 18C^2
25C² => 25C^2
precision = 1 => \mathrm{precision}=1
recall = 0,1 => \mathrm{recall}=0{,}1
precision = 0,7 => \mathrm{precision}=0{,}7
recall = 7/9 => \mathrm{recall}=\frac79
Fβ => F_\beta
F1 => F_1
y∈{0,1} => y\in\{0,1\}
−[y ln(p)+(1−y) ln(1−p)] => -[y\ln(p)+(1-y)\ln(1-p)]
Y=X² => Y=X^2
Y = X² => Y=X^2
f(x) = 24 => f(x)=24
IoU = 0,25 => \mathrm{IoU}=0{,}25
IoU = 0 => \mathrm{IoU}=0
IoU = 1 => \mathrm{IoU}=1
pooled IoU = 61/82 ≈ 0,74 => \mathrm{IoU}_{\mathrm{pooled}}=\frac{61}{82}\approx0{,}74
x ≤ t => x\le t
p ≥ t => p\ge t
j≤k => j\le k
≤ t => \le t
score ≥ threshold => \mathrm{score}\ge \mathrm{threshold}
gamma=0 => \gamma=0
alpha_t => \alpha_t
y=f(x) => y=f(x)
y = wx => y=wx
z = 2x => z=2x
L = z² => L=z^2
x = (2,1) => x=(2,1)
w = (−1,3) => w=(-1,3)
30/50 = 60% => \frac{30}{50}=60\%
30/40 = 75% => \frac{30}{40}=75\%
300 + 9 × площадь − 17 × расстояние до центра => 300+9\times\text{площадь}-17\times\text{расстояние до центра}
площадь × район => \text{площадь}\times\text{район}
2x₁ => 2x_1
4x₁ => 4x_1
x₁ = 3 => x_1=3
x₂ = 2 => x_2=2
0,2 / 0,8 = 0,25 => \frac{0{,}2}{0{,}8}=0{,}25
0,5 / 1,5 ≈ 0,33 => \frac{0{,}5}{1{,}5}\approx0{,}33
8/9 ≈ 0,89 => \frac89\approx0{,}89
10/3 ≈ 3,33 => \frac{10}{3}\approx3{,}33
15/20 = 0,75 => \frac{15}{20}=0{,}75
5/7 ≈ 0,71 => \frac57\approx0{,}71
2/36 = 1/18 => \frac{2}{36}=\frac{1}{18}
40/100 = 40% => \frac{40}{100}=40\%
0,04 / 0,20 = 0,20 => \frac{0{,}04}{0{,}20}=0{,}20
6/102 ≈ 5,9% => \frac{6}{102}\approx5{,}9\%
1 − 1² = 0 => 1-1^2=0
Gini = 1 − 0,4² − 0,6² = 0,48 => \mathrm{Gini}=1-0{,}4^2-0{,}6^2=0{,}48
0,8 × 10 = 8 => 0{,}8\times10=8
0,8 × 12,5 + 0,2 × 0 = 10 => 0{,}8\times12{,}5+0{,}2\times0=10
0,8 × 0,7 = 0,56 => 0{,}8\times0{,}7=0{,}56
4+9+2×3=19 => 4+9+2\times3=19
(13−10)−(9−8)=2 => (13-10)-(9-8)=2
IDF = ln(N/df) => \operatorname{IDF}=\ln\!\frac{N}{\mathrm{df}}
score = 0,2 + 0,1x => \mathrm{score}=0{,}2+0{,}1x
(итог строки × итог столбца) / общий итог => \frac{\text{итог строки}\times\text{итог столбца}}{\text{общий итог}}
N/B => \frac{N}{B}
R² = 0 => R^2=0
R² = 1 => R^2=1
pₜ = 0,95 => p_t=0{,}95
pₜ = 0,5 => p_t=0{,}5
3×10⁻⁴ => 3\times10^{-4}
Reciprocal rank = 1/2 => \mathrm{RR}=\frac12
P(A|B) => P(A\mid B)
P(A | B) => P(A\mid B)
P(H|+) => P(H\mid +)
P(+|H) => P(+\mid H)
P(+|¬H) => P(+\mid\neg H)
N_global => N_{\mathrm{global}}
`.trim().split("\n").map((line) => line.split(" => ")));
