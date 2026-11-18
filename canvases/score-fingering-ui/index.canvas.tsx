import { H1, H2, Text, Stack, Row, Grid, Card, CardBody, useHostTheme } from 'qoder/canvas';

/* 产品色彩规范（白底 + 二次元）——这是设计稿要交付的具体规格，因此用固定色值 */
const P = {
  paper: '#FBFBFD',
  surface: '#FFFFFF',
  ink: '#2B2D42',
  ink2: '#6B6F8A',
  ink3: '#A3A7BD',
  line: '#E4E6F0',
  primary: '#4C8DF6',
  primarySoft: '#DCE9FF',
  accent: '#FF6B57',
  accentSoft: '#FFE4DF',
  success: '#2FBF9B',
  successSoft: '#D6F5EC',
  violet: '#9B7BFF',
  violetSoft: '#E9E2FF',
  amber: '#FFB020',
  amberSoft: '#FFF0D4',
  wood: '#DDAE80',
  woodDark: '#A9763F',
  metal: '#DCE0EC',
  metalDark: '#98A0B8',
  fret: '#EDF0F7',
};

const outline = '2.5 2.5';

/* ---------------- 3D 吉他指板（二次元平涂 + 描边） ---------------- */
function Fretboard3D() {
  const strings = [0, 1, 2, 3, 4, 5];
  const w = [3.6, 2.9, 2.3, 1.9, 1.5, 1.2]; // 弦径由粗到细
  const frets = [30, 78, 118, 152, 182, 208, 231, 252, 271, 288, 304, 318, 331];
  const markers = [78, 182, 271, 331];
  const notes = [
    { x: 78, s: 0, finger: 2, color: P.accent },   // 高亮：第1品 6弦
    { x: 182, s: 2, finger: 1, color: P.primary },  // 高亮：另一音
    { x: 252, s: 4, finger: 3, color: P.violet },
  ];
  const y = (s: number) => 42 + s * 22;
  return (
    <svg viewBox="0 0 360 190" width="100%" style={{ display: 'block' }}>
      <defs>
        <linearGradient id="fbWood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={P.wood} />
          <stop offset="100%" stopColor={P.woodDark} />
        </linearGradient>
        <linearGradient id="fbMetal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="55%" stopColor={P.metal} />
          <stop offset="100%" stopColor={P.metalDark} />
        </linearGradient>
      </defs>

      {/* 指板本体（透视梯形 + 立体侧边） */}
      <path d="M14 20 L352 34 L352 168 L14 182 Z" fill="rgba(43,45,66,0.10)" transform="translate(3,4)" />
      <path d="M14 20 L352 34 L352 168 L14 182 Z" fill="url(#fbWood)" stroke={P.ink} strokeWidth={outline} strokeLinejoin="round" />
      <path d="M14 20 L352 34 L352 44 L14 30 Z" fill="#FFFFFF" opacity="0.35" />

      {/* 品位标记点 */}
      {markers.map((x, i) => (
        <circle key={i} cx={x + 8} cy={y(2.5)} r="5" fill="#FFF8EC" stroke={P.ink} strokeWidth="1.6" opacity="0.9" />
      ))}

      {/* 品丝 */}
      {frets.map((x, i) => (
        <g key={i}>
          <rect x={x} y={26 + (x / 352) * 6} width="5.5" height="140" rx="2.5" fill="url(#fbMetal)" stroke={P.ink} strokeWidth="1.4" />
        </g>
      ))}

      {/* 琴弦 */}
      {strings.map((s, i) => (
        <g key={s}>
          <line x1="16" y1={y(s)} x2="350" y2={y(s) + 12} stroke="rgba(43,45,66,0.35)" strokeWidth={w[i] + 1.5} strokeLinecap="round" />
          <line x1="16" y1={y(s)} x2="350" y2={y(s) + 12} stroke="#F2F4FA" strokeWidth={w[i]} strokeLinecap="round" />
          <line x1="16" y1={y(s) - w[i] / 2 + 1} x2="350" y2={y(s) + 12 - w[i] / 2 + 1} stroke="#FFFFFF" strokeWidth={w[i] * 0.3} strokeLinecap="round" />
        </g>
      ))}

      {/* 高亮音位 + 指号 */}
      {notes.map((n, i) => (
        <g key={i}>
          <ellipse cx={n.x + 8} cy={y(n.s) + 4} rx="13" ry="10" fill={n.color} stroke={P.ink} strokeWidth={outline} />
          <ellipse cx={n.x + 8} cy={y(n.s) + 4} rx="13" ry="10" fill="#FFFFFF" opacity="0.28" transform="translate(-2,-3)" />
          <text x={n.x + 8} y={y(n.s) + 9} textAnchor="middle" fontSize="12" fontWeight="700" fill="#FFFFFF" stroke={P.ink} strokeWidth="0.6" paintOrder="stroke">
            {n.finger}
          </text>
        </g>
      ))}
    </svg>
  );
}

/* ---------------- 3D 钢琴键盘（二次元平涂 + 描边） ---------------- */
function Piano3D() {
  const whiteCount = 14;
  const blackPattern = [0, 1, 3, 4, 5]; // C# D# F# G# A#
  const kw = 26;
  const whiteW = 34;
  const blacks: { x: number; label: string }[] = [];
  for (let o = 0; o < 2; o++) {
    for (let i = 0; i < whiteCount; i++) {
      const isBlack = blackPattern.includes(i % 7);
      if (isBlack) blacks.push({ x: o * whiteCount * whiteW + i * whiteW + whiteW - kw / 2, label: '' });
    }
  }
  const pressed = [3, 8];
  return (
    <svg viewBox="0 0 500 120" width="100%" style={{ display: 'block' }}>
      <defs>
        <linearGradient id="pkWhite" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#EDEFF6" />
        </linearGradient>
      </defs>
      {/* 白键 */}
      {Array.from({ length: whiteCount * 2 }).map((_, i) => {
        const isPressed = pressed.includes(i);
        return (
          <g key={i}>
            <rect x={i * whiteW + 2} y={30} width={whiteW - 3} height="76" rx="4" fill="rgba(43,45,66,0.12)" transform="translate(2,3)" />
            <rect
              x={i * whiteW + 2}
              y={30}
              width={whiteW - 3}
              height="76"
              rx="4"
              fill={isPressed ? P.primary : 'url(#pkWhite)'}
              stroke={P.ink}
              strokeWidth={outline}
            />
            {isPressed && <rect x={i * whiteW + 2} y={30} width={whiteW - 3} height="20" rx="4" fill="#FFFFFF" opacity="0.35" />}
          </g>
        );
      })}
      {/* 黑键 */}
      {blacks.map((b, i) => (
        <g key={i}>
          <rect x={b.x + 2} y={26} width={kw - 3} height="48" rx="3" fill="rgba(43,45,66,0.20)" transform="translate(2,4)" />
          <rect x={b.x + 2} y={26} width={kw - 3} height="48" rx="3" fill={P.ink} stroke="#000000" strokeWidth="1.4" />
          <rect x={b.x + 4} y={28} width={kw - 7} height="12" rx="2" fill="#FFFFFF" opacity="0.16" />
        </g>
      ))}
      {/* 目标音标记 */}
      <g>
        <ellipse cx={3 * whiteW + 2 + whiteW / 2} cy={92} rx="13" ry="11" fill={P.accent} stroke={P.ink} strokeWidth={outline} />
        <text x={3 * whiteW + 2 + whiteW / 2} y={97} textAnchor="middle" fontSize="12" fontWeight="700" fill="#FFFFFF">{2}</text>
      </g>
    </svg>
  );
}

/* ---------------- 五线谱示意 ---------------- */
function StaffScore() {
  const notes = [
    { x: 70, line: 2 },
    { x: 130, line: 4 },
    { x: 195, line: 3 },
    { x: 255, line: 1 },
    { x: 315, line: 0 },
  ];
  return (
    <svg viewBox="0 0 400 96" width="100%" style={{ display: 'block' }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <line key={i} x1="18" y1={26 + i * 11} x2="382" y2={26 + i * 11} stroke={P.ink} strokeWidth="1.4" />
      ))}
      <line x1="18" y1="14" x2="18" y2="81" stroke={P.ink} strokeWidth="2.6" />
      {notes.map((n, i) => {
        const cy = 26 + n.line * 11;
        const isCur = i === 2;
        return (
          <g key={i}>
            {isCur && <text x="4" y="72" fontSize="9" fill={P.ink} fontStyle="italic">3</text>}
            <ellipse cx={n.x} cy={cy} rx="7" ry="5.5" fill={isCur ? P.accent : P.ink} stroke={P.ink} strokeWidth="1.6" transform={`rotate(-18 ${n.x} ${cy})`} />
            <line x1={n.x + 6} y1={cy} x2={n.x + 6} y2={cy - 34} stroke={P.ink} strokeWidth="1.8" />
          </g>
        );
      })}
      <line x1="382" y1="14" x2="382" y2="81" stroke={P.ink} strokeWidth="3.2" />
    </svg>
  );
}

/* ---------------- 简谱示意 ---------------- */
function JianpuScore() {
  const items = [
    { n: '1', dot: 0, sub: 0 },
    { n: '3', dot: 0, sub: 0 },
    { n: '5', dot: 1, sub: 0 },
    { n: '6', dot: 0, sub: 0 },
    { n: '1', dot: -1, sub: 0 },
    { n: '2', dot: 0, sub: 1 },
  ];
  return (
    <svg viewBox="0 0 400 96" width="100%" style={{ display: 'block' }}>
      <line x1="18" y1="70" x2="382" y2="70" stroke={P.ink} strokeWidth="1.6" />
      {items.map((it, i) => {
        const x = 42 + i * 58;
        return (
          <g key={i}>
            <text x={x} y={56} textAnchor="middle" fontSize="30" fontWeight="600" fill={i === 2 ? P.accent : P.ink} fontFamily="Georgia, serif">
              {it.n}
            </text>
            {it.dot > 0 && <circle cx={x + 13} cy={34} r="3.6" fill={P.ink} />}
            {it.dot < 0 && <circle cx={x + 13} cy={68} r="3.6" fill={P.ink} />}
            {it.sub > 0 && <line x1={x - 12} y1={62} x2={x + 12} y2={62} stroke={P.ink} strokeWidth="2" />}
            {i === 5 && <line x1="18" y1="70" x2="18" y2="82" stroke={P.ink} strokeWidth="2.6" />}
          </g>
        );
      })}
      <line x1="18" y1="70" x2="18" y2="82" stroke={P.ink} strokeWidth="2.6" />
      <line x1="382" y1="70" x2="382" y2="82" stroke={P.ink} strokeWidth="3.2" />
    </svg>
  );
}

/* ---------------- 波形时间轴 ---------------- */
function Waveform() {
  const bars = [12, 20, 34, 46, 30, 18, 40, 52, 38, 22, 16, 30, 44, 26, 14, 28, 40, 24, 34, 18, 12, 26, 36, 20];
  return (
    <svg viewBox="0 0 600 74" width="100%" style={{ display: 'block' }}>
      <rect x="0" y="0" width="600" height="74" rx="8" fill={P.paper} stroke={P.line} strokeWidth="1.4" />
      {bars.map((h, i) => {
        const x = 10 + i * 24;
        const inBar = i % 6 < 4;
        return (
          <rect
            key={i}
            x={x}
            y={37 - h / 2}
            width="14"
            height={h}
            rx="3"
            fill={inBar ? P.primarySoft : P.violetSoft}
            stroke={inBar ? P.primary : P.violet}
            strokeWidth="1.4"
          />
        );
      })}
      {/* 小节线 */}
      {[10, 154, 298, 442].map((x, i) => (
        <line key={i} x1={x} x2={x} y1="6" y2="68" stroke={P.ink} strokeWidth="2" strokeDasharray="4 3" />
      ))}
      {/* 播放头 */}
      <line x1="226" x2="226" y1="4" y2="70" stroke={P.accent} strokeWidth="3" />
      <path d="M220 4 L232 4 L226 14 Z" fill={P.accent} />
    </svg>
  );
}

/* ---------------- 通用小组件 ---------------- */
function Chip({ label, value, tone = 'plain' }: { label: string; value: string; tone?: 'plain' | 'accent' | 'warn' }) {
  const bg = tone === 'accent' ? P.accentSoft : tone === 'warn' ? P.amberSoft : P.paper;
  const fg = tone === 'accent' ? P.accent : tone === 'warn' ? '#B57400' : P.ink;
  const bd = tone === 'accent' ? P.accent : tone === 'warn' ? P.amber : P.line;
  return (
    <div style={{ background: bg, border: `1.5px solid ${bd}`, borderRadius: 999, padding: '3px 10px', display: 'flex', gap: 6, alignItems: 'center' }}>
      <span style={{ fontSize: 11, color: P.ink2 }}>{label}</span>
      <span style={{ fontSize: 12, fontWeight: 700, color: fg, fontVariantNumeric: 'tabular-nums' }}>{value}</span>
    </div>
  );
}

function ToolButton({ children, active }: { children: string; active?: boolean }) {
  return (
    <div
      style={{
        background: active ? P.primary : P.surface,
        color: active ? '#FFFFFF' : P.ink2,
        border: `1.5px solid ${active ? P.primary : P.line}`,
        borderRadius: 10,
        padding: '6px 12px',
        fontSize: 12,
        fontWeight: 600,
      }}
    >
      {children}
    </div>
  );
}

/* ---------------- 主界面 mockup ---------------- */
function AppMockup() {
  return (
    <div style={{ background: P.paper, borderRadius: 18, border: `2px solid ${P.line}`, overflow: 'hidden', boxShadow: '0 3px 0 rgba(43,45,66,0.06), 0 16px 40px rgba(43,45,66,0.08)' }}>
      {/* 顶栏 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '11px 16px', background: P.surface, borderBottom: `1.5px solid ${P.line}` }}>
        <div style={{ width: 26, height: 26, borderRadius: 8, background: P.primary, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 15, fontWeight: 700 }}>
          ♪
        </div>
        <div style={{ fontSize: 14, fontWeight: 800, color: P.ink, letterSpacing: 0.3 }}>谱面工坊</div>
        <div style={{ width: 1.5, height: 18, background: P.line }} />
        <div style={{ fontSize: 13, color: P.ink2 }}>深夜的 C 大调</div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: P.ink2, background: P.paper, border: `1.5px solid ${P.line}`, borderRadius: 999, padding: '4px 11px' }}>
            <span style={{ width: 7, height: 7, borderRadius: 999, background: P.success }} />
            转录完成 · 已校对 3 处
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: P.primary, border: `1.5px solid ${P.primary}`, borderRadius: 10, padding: '5px 12px' }}>导出</div>
        </div>
      </div>

      <div style={{ display: 'flex', minHeight: 400 }}>
        {/* 3D 舞台 */}
        <div style={{ flex: '0 0 42%', padding: 14, borderRight: `1.5px solid ${P.line}`, background: 'linear-gradient(180deg,#FFFFFF 0%,#F4F6FC 100%)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: P.ink3, letterSpacing: 1 }}>3D 乐器舞台</span>
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
              <ToolButton active>吉他</ToolButton>
              <ToolButton>钢琴</ToolButton>
            </div>
          </div>

          <div style={{ background: P.surface, borderRadius: 14, border: `2px solid ${P.line}`, padding: 10, boxShadow: '0 2px 0 rgba(43,45,66,0.05)' }}>
            <Fretboard3D />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
              <span style={{ fontSize: 11, color: P.ink2 }}>第 3 品 · 6 弦 · 按 2 指</span>
              <span style={{ fontSize: 11, color: P.ink3 }}>点弦可试听 · 点品丝改音</span>
            </div>
          </div>

          <div style={{ marginTop: 10, background: P.surface, borderRadius: 14, border: `1.5px solid ${P.line}`, padding: 10, opacity: 0.95 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: P.ink3, letterSpacing: 1, marginBottom: 6 }}>切换到钢琴时</div>
            <Piano3D />
          </div>

          <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Chip label="标准调弦" value="E A D G B E" />
            <Chip label="当前音" value="A3 · 2 指" tone="accent" />
          </div>
        </div>

        {/* 右栏 */}
        <div style={{ flex: 1, padding: 14, display: 'flex', flexDirection: 'column', gap: 12, background: P.surface }}>
          {/* 谱面 */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <div style={{ display: 'flex', background: P.paper, border: `1.5px solid ${P.line}`, borderRadius: 10, padding: 3 }}>
                <div style={{ background: P.primary, color: '#fff', fontSize: 12, fontWeight: 700, padding: '4px 14px', borderRadius: 8 }}>五线谱</div>
                <div style={{ fontSize: 12, fontWeight: 600, color: P.ink2, padding: '4px 14px' }}>简谱</div>
              </div>
              <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                <Chip label="1=C" value="C 大调" />
                <Chip label="拍号" value="4/4" />
              </div>
            </div>
            <div style={{ background: P.paper, borderRadius: 12, border: `1.5px solid ${P.line}`, padding: '6px 10px' }}>
              <StaffScore />
              <div style={{ borderTop: `1.5px dashed ${P.line}`, margin: '6px 0' }} />
              <JianpuScore />
            </div>
          </div>

          {/* 波形 */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: P.ink3, letterSpacing: 1 }}>波形 / 小节</span>
              <span style={{ marginLeft: 'auto', fontSize: 11, color: P.ink2 }}>点波形定位 · 拖动改小节线</span>
            </div>
            <Waveform />
          </div>

          {/* 跟弹 */}
          <div style={{ borderRadius: 12, border: `2px solid ${P.violet}`, background: P.violetSoft, padding: '10px 12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: P.violet }}>跟弹判定</span>
              <span style={{ fontSize: 11, color: P.ink2 }}>目标 A3 · 等待你弹</span>
              <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: P.success, background: P.successSoft, borderRadius: 999, padding: '3px 10px', border: `1.5px solid ${P.success}` }}>
                  命中 7
                </div>
                <div style={{ fontSize: 11, fontWeight: 700, color: P.accent, background: P.accentSoft, borderRadius: 999, padding: '3px 10px', border: `1.5px solid ${P.accent}` }}>
                  弹错 1
                </div>
              </div>
            </div>
            <div style={{ height: 8, borderRadius: 999, background: P.surface, marginTop: 8, overflow: 'hidden', border: `1.5px solid ${P.line}` }}>
              <div style={{ width: '78%', height: '100%', background: P.success, borderRadius: 999 }} />
            </div>
          </div>
        </div>
      </div>

      {/* 底部工具条 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', background: P.surface, borderTop: `1.5px solid ${P.line}` }}>
        <div style={{ width: 38, height: 38, borderRadius: 11, background: P.primary, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, boxShadow: `0 3px 0 ${P.primary}` }}>
          ▶
        </div>
        <div style={{ fontSize: 12, fontWeight: 700, color: P.ink, background: P.paper, border: `1.5px solid ${P.line}`, borderRadius: 10, padding: '8px 12px' }}>
          ● 录音
        </div>
        <div style={{ width: 1.5, height: 22, background: P.line }} />
        <Chip label="BPM" value="120" />
        <Chip label="拍号" value="4/4" />
        <Chip label="量化" value="自动" />
        <Chip label="清理强度" value="中" />
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <ToolButton>撤销</ToolButton>
          <ToolButton>对照机器结果</ToolButton>
          <ToolButton active>跟弹</ToolButton>
        </div>
      </div>
    </div>
  );
}

export default function ScoreFingeringUIDesign() {
  const { tokens } = useHostTheme();

  const swatches: { name: string; hex: string; usage: string }[] = [
    { name: 'paper', hex: P.paper, usage: '页面底色（不用纯白，避免白色 3D 乐器失去边界）' },
    { name: 'ink', hex: P.ink, usage: '主文字 + 二次元轮廓线（深灰蓝，非纯黑）' },
    { name: 'primary', hex: P.primary, usage: '主强调：当前音 / 选中 / 主按钮' },
    { name: 'accent', hex: P.accent, usage: '语义色：按下 / 命中 / 弹错' },
    { name: 'success', hex: P.success, usage: '正确 / 已保存' },
    { name: 'violet', hex: P.violet, usage: '跟弹目标 / 八度扩展音' },
    { name: 'amber', hex: P.amber, usage: '警告：钢琴小节线可能不准' },
  ];

  return (
    <Stack gap={22}>
      <Stack gap={8}>
        <H1>谱面工坊 · 页面设计稿</H1>
        <Text tone="secondary">
          白底 + 二次元。3D 指板与键盘是视觉主角，谱面与波形是校对工具，两者同屏。设计目标：新手看得懂「手往哪放」，熟手能快速「把谱改对」。
        </Text>
      </Stack>

      <Card>
        <CardBody>
          <Stack gap={14}>
            <H2>主界面</H2>
            <AppMockup />
          </Stack>
        </CardBody>
      </Card>

      <Grid columns={3} gap={14}>
        <Card>
          <CardBody>
            <Stack gap={10}>
              <H2>色彩</H2>
              {swatches.map((s) => (
                <Row key={s.name} gap={10}>
                  <div style={{ width: 30, height: 30, borderRadius: 9, background: s.hex, border: `1.5px solid ${P.line}`, flexShrink: 0 }} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: tokens.text.primary }}>
                      {s.name} <span style={{ color: P.ink3, fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>{s.hex}</span>
                    </div>
                    <div style={{ fontSize: 11, color: tokens.text.secondary }}>{s.usage}</div>
                  </div>
                </Row>
              ))}
              <div style={{ fontSize: 11, color: tokens.text.tertiary, lineHeight: 1.6 }}>
                圆角：卡片 18px / 控件 10px / 药丸 999px
                <br />
                描边：1.5px {P.line}，重点元素 2px {P.ink}
                <br />
                阴影：0 3px 0 rgba(43,45,66,.06) + 0 16px 40px rgba(43,45,66,.08)
                <br />
                二次元关键：<b>平涂色块 + 硬描边</b>，不用渐变堆叠；3D 部分用色阶化光照 + 反向外壳描边
              </div>
            </Stack>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <Stack gap={10}>
              <H2>两种入口，同一套内核</H2>
              <div style={{ background: P.primarySoft, border: `1.5px solid ${P.primary}`, borderRadius: 12, padding: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: P.primary, marginBottom: 4 }}>A · 想自学乐器的人</div>
                <div style={{ fontSize: 12, color: P.ink2, lineHeight: 1.7 }}>
                  主角 = 3D 乐器。看完谱他仍不知道手往哪放；看完 3D 指板上的指号，他立刻知道。
                  <br />
                  首屏：3D 舞台占 60%，谱面折叠。
                </div>
              </div>
              <div style={{ background: P.violetSoft, border: `1.5px solid ${P.violet}`, borderRadius: 12, padding: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: P.violet, marginBottom: 4 }}>B · 会乐器但不会扒谱的人</div>
                <div style={{ fontSize: 12, color: P.ink2, lineHeight: 1.7 }}>
                  主角 = 谱面。3D 指板降级为「我不记得按哪了」的答案面板。
                  <br />
                  首屏：谱面占 60%，3D 舞台收窄为横条。
                </div>
              </div>
              <div style={{ fontSize: 11, color: tokens.text.tertiary, lineHeight: 1.6 }}>
                同一份 MusicalScore，同一套转录。差别只是布局权重 —— 由用户选「我在学」/「我在扒谱」决定，也可后改。
              </div>
            </Stack>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <Stack gap={10}>
              <H2>3D 渲染要点</H2>
              {[
                ['色彩', 'Toon 色阶化光照（3 阶）+ 边缘光；不用 PBR / HDRI'],
                ['描边', '反向外壳（BackSide 膨胀 1.02）+ 纯色 unlit'],
                ['几何', '程序化生成：22 品丝 + 6 根弦 / 88 键。零外部 3D 资产'],
                ['材质', '平涂纯色 + 少量渐变（金属弦、木质指板）；无贴图'],
                ['拾取', 'Raycaster 命中 → (弦, 品) 或 MIDI 音高'],
                ['性能', '几百个 mesh，draw call 可控；低端机关阴影与描边'],
              ].map(([k, v]) => (
                <Row key={k} gap={10} style={{ alignItems: 'flex-start' }}>
                  <div style={{ width: 58, flexShrink: 0, fontSize: 11, fontWeight: 800, color: P.ink3, paddingTop: 1 }}>{k}</div>
                  <div style={{ fontSize: 12, color: tokens.text.secondary, lineHeight: 1.6 }}>{v}</div>
                </Row>
              ))}
              <div style={{ fontSize: 11, color: tokens.text.tertiary, lineHeight: 1.6 }}>
                二次元风格让 3D 的成本降了一个量级：不需要 HDRI、PBR 贴图、模型授权。程序化几何也顺带解掉了 3D 资产的许可风险。
              </div>
            </Stack>
          </CardBody>
        </Card>
      </Grid>

      <Card>
        <CardBody>
          <Stack gap={12}>
            <H2>关键交互状态</H2>
            <Grid columns={4} gap={12}>
              {[
                ['待校对', P.amber, P.amberSoft, '机器结果与用户修改不一致的位置，用琥珀色描边标记'],
                ['当前音', P.primary, P.primarySoft, '播放头所在音，3D 舞台与谱面同步高亮'],
                ['命中', P.success, P.successSoft, '跟弹时弹对了，3D 键位闪绿 + 音名上浮'],
                ['弹错', P.accent, P.accentSoft, '弹错了，键位闪橙并抖动，同时在谱面标出正确音'],
              ].map(([name, c, soft, desc]) => (
                <div key={name as string} style={{ background: soft as string, border: `1.5px solid ${c as string}`, borderRadius: 12, padding: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: c as string, marginBottom: 6 }}>{name as string}</div>
                  <div style={{ fontSize: 11, color: P.ink2, lineHeight: 1.65 }}>{desc as string}</div>
                </div>
              ))}
            </Grid>
            <div style={{ fontSize: 11, color: tokens.text.tertiary }}>
              二次元风格的取舍：颜色承担语义（可辨识性优先于写实），描边承担形体（替代 PBR 细节），因此即使材质简化，画面仍「有形」。
            </div>
          </Stack>
        </CardBody>
      </Card>
    </Stack>
  );
}
