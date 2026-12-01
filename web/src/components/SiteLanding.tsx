import { BAND_LINEUP, memberLearnLabel, memberStudioHash } from "../lib/band";
import { INSTRUMENT_NAMES } from "../lib/instrument";
import { SoundRings } from "./AccentMotifs";
import PersonaVoiceStrip from "./PersonaVoiceStrip";

const FEATURES = [
  {
    mark: "01",
    tag: "完整版能力",
    title: "声音 → 五线谱",
    body: "吉他、钢琴真实音频转录，自动推断 BPM 与拍号。线上演示保留曲谱工作台，音频识别需回到本地完整版。",
  },
  {
    mark: "02",
    tag: "线上可玩",
    title: "四乐器同台",
    body: "吉他、钢琴、贝斯、架子鼓在一个 2.5D 动漫舞台上就位，点击角色即可聚焦，手部与乐器随演奏事件运动。",
  },
  {
    mark: "03",
    tag: "线上可玩",
    title: "从谱面到练习",
    body: "五线谱、简谱、六线谱、贝斯 TAB 与鼓谱同步；循环区间、渐进变速和跟弹统计帮助你把难点练稳。",
  },
  {
    mark: "04",
    tag: "线上可玩",
    title: "多轨混音与导出",
    body: "每轨独立音量、声像、静音与独奏；项目可保存在当前浏览器，并导出 Standard MIDI File。",
  },
] as const;

const STEPS = [
  { no: "01", title: "选一首曲子", body: "从内置曲目开始，或使用规则生成器写一段旋律。" },
  { no: "02", title: "让乐队就位", body: "切换吉他、钢琴、贝斯与鼓，听真实采样和统一节拍。" },
  { no: "03", title: "把难点练稳", body: "圈出小节，设好目标速度，让每一遍都比上一遍更从容。" },
] as const;

export default function SiteLanding() {
  return (
    <div className="site-home">
      <div className="site-home-bg" aria-hidden="true">
        <div className="site-print-grid" />
      </div>

      <header className="site-nav">
        <a className="site-brand" href="#" aria-label="创乐工坊首页">
          <img
            className="site-brand-mark"
            src="/brand/creator-workshop-headphones-woman-selected-icon-128.png"
            alt=""
            aria-hidden="true"
            width={40}
            height={40}
          />
          <span>
            <strong>创乐工坊</strong>
            <small>CREATE · PLAY · LEARN</small>
          </span>
        </a>
        <nav aria-label="站点导航" className="site-nav-links">
          <a href="#" aria-current="page">首页</a>
          <a href="#studio?instrument=guitar&amp;view=learn">学习模式</a>
          <a href="#studio?view=workspace">工作台</a>
          <a href="#band">虚拟乐队</a>
          <a href="#studio?view=projects">我的作品</a>
          <a href="#features">核心能力</a>
          <a href="#availability">线上说明</a>
        </nav>
        <div className="site-nav-actions">
          <span className="site-live-pill"><i aria-hidden="true" />线上演示</span>
          <a className="site-nav-cta" href="#studio?view=workspace">进入工作台</a>
        </div>
      </header>

      <main>
        <section className="site-hero" aria-labelledby="site-hero-title">
          <div className="site-hero-copy">
            <div className="site-eyebrow">INDEPENDENT MUSIC STUDIO · 在线可玩版</div>
            <h1 id="site-hero-title">
              把声音变成乐谱
              <span>把练习变成现场</span>
            </h1>
            <p className="site-hero-lead">
              从一段声音到一张乐谱，从一首内置曲目到一支乐队同台。
              <br />
              分谱、混音与循环练习共享一条时间轴，把卡住的小节练到从容。
            </p>
            <div className="site-hero-actions">
              <a className="site-primary-cta" href="#studio?instrument=guitar&amp;view=learn">
                开始学习
                <span aria-hidden="true">→</span>
              </a>
              <a className="site-secondary-cta" href="#studio?view=workspace">
                进入工作台
                <span aria-hidden="true">↗</span>
              </a>
            </div>
            <ul className="site-hero-facts" aria-label="产品特性">
              <li><strong>真实采样</strong><span>四乐器真实录音</span></li>
              <li><strong>统一舞台</strong><span>全 2.5D 动漫舞台</span></li>
              <li><strong>本地保存</strong><span>保存在当前浏览器</span></li>
            </ul>
          </div>

          <figure className="site-hero-visual">
            <div className="site-hero-frame">
              <img
                src="/site/hero-band-live.webp"
                alt="录音棚现场概念图，吉他、钢琴、贝斯与架子鼓围绕中央舞台就位"
                width="1536"
                height="1024"
              />
              <div className="site-hero-shade" aria-hidden="true" />
              <div className="site-hero-live">
                <SoundRings size={18} title="声波装饰" />
                <span><strong>LIVE BAND</strong> 四轨共享一个 Transport</span>
              </div>
            </div>
            <figcaption>
              录音棚现场概念视觉 · 站内品牌拟人阵容见下方
            </figcaption>
          </figure>
        </section>

        <section id="features" className="site-section site-features" aria-labelledby="site-features-title">
          <div className="site-section-head">
            <div>
              <div className="site-kicker">ONE WORKSPACE</div>
              <h2 id="site-features-title">不是四个工具，<br />是一套完整的练习现场。</h2>
            </div>
            <p>从看见音符，到听见声部，再到把每一小节练稳。每个模块共享同一份音乐项目。</p>
          </div>
          <div className="site-feature-grid">
            {FEATURES.map((feature) => (
              <article key={feature.mark} className="site-feature-card">
                <div className="site-feature-top">
                  <span className="site-feature-mark">{feature.mark}</span>
                  <span className={`site-tag ${feature.tag === "线上可玩" ? "is-live" : ""}`}>{feature.tag}</span>
                </div>
                <h3>{feature.title}</h3>
                <p>{feature.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="band" className="site-section site-band" aria-labelledby="site-band-title">
          <div className="site-band-panel">
            <div className="site-band-copy">
              <div className="site-kicker">PERSONA ENSEMBLE</div>
              <h2 id="site-band-title">五种性格，<br />一个舞台的呼吸。</h2>
              <p>
                五位品牌拟人角色用各自的节奏、停顿和声线回应同一段音乐。
                舞台动作由演奏事件驱动；角色手部与乐器接触以工作台动漫舞台为准。
              </p>
              <a href="#studio" className="site-text-link">去舞台上听一遍 <span aria-hidden="true">→</span></a>
            </div>
            <div className="site-band-stage site-cast-stage" aria-label="创乐工坊五人品牌拟人乐队阵容">
              <div className="site-band-glow" aria-hidden="true" />
              {BAND_LINEUP.map((member, index) => (
                <figure key={member.id} className={`site-cast-member is-${member.id}`} style={{ ["--member-accent" as string]: member.accent }} title={`${member.persona.trait} ${member.persona.stageDirection}`}>
                  <a className="site-cast-link" href={memberStudioHash(member)} aria-label={`${member.name}，${member.label}，${member.persona.trait}，${memberLearnLabel(member)}`}>
                    <span className="site-cast-index" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                    <img src={member.image} alt={`${member.name}，${member.label}立绘`} loading="lazy" />
                    <figcaption>
                      <strong>{member.name}</strong>
                      <span className="site-cast-role">{member.label} · {member.instrument ? INSTRUMENT_NAMES[member.instrument] : "人声"}</span>
                      <small>{member.persona.trait}</small>
                      <span className="site-cast-action">{memberLearnLabel(member)} <i aria-hidden="true">→</i></span>
                    </figcaption>
                  </a>
                </figure>
              ))}
              <div className="site-cast-caption">
                <span>PERSONA BAND</span>
                非官方拟人演绎 · 角色演奏动作见动漫舞台
                <i className="site-cast-swipe">左右滑动查看 →</i>
              </div>
            </div>
          </div>
          <PersonaVoiceStrip />
          <div className="site-persona-provenance">
            <p>
              <strong>公开人格依据</strong>
              仅根据各产品公开的行为准则与产品说明做拟人化演绎；与 Google、DeepSeek、Anthropic、OpenAI、xAI 无隶属或背书关系。
            </p>
            <ul aria-label="人格资料依据">
              {BAND_LINEUP.map((member) => (
                <li key={member.id}>
                  <a href={member.persona.source.url} target="_blank" rel="noreferrer">
                    {member.name} · {member.persona.source.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="site-section site-steps" aria-labelledby="site-steps-title">
          <div className="site-section-head is-compact">
            <div>
              <div className="site-kicker">HOW IT FEELS</div>
              <h2 id="site-steps-title">三步，进入状态。</h2>
            </div>
          </div>
          <ol className="site-step-list">
            {STEPS.map((step) => (
              <li key={step.no}>
                <span>{step.no}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section id="availability" className="site-section site-availability" aria-labelledby="site-availability-title">
          <div className="site-availability-card">
            <div className="site-availability-lead">
              <span className="site-live-pill"><i aria-hidden="true" />线上演示</span>
              <h2 id="site-availability-title">先在线玩，<br />再把完整能力带回来。</h2>
              <p>
                Qoder Site 线上版是真实工作台的演示切片，不运行 Rust 推理服务。
                内置曲目、真实采样、2.5D 动漫舞台、编辑、混音、练习与 MIDI 导出可直接体验。
              </p>
              <a href="#studio" className="site-primary-cta">开始试玩 <span aria-hidden="true">↗</span></a>
            </div>
            <div className="site-availability-columns">
              <div>
                <h3><span aria-hidden="true">✓</span> 线上可用</h3>
                <ul>
                  <li>内置曲目与四乐器真实采样</li>
                  <li>统一 2.5D 动漫舞台与角色聚焦</li>
                  <li>五线谱、简谱、TAB、鼓谱</li>
                  <li>规则创作、多轨混音与练习循环</li>
                  <li>浏览器本地保存与 MIDI 导出</li>
                </ul>
              </div>
              <div className="is-local">
                <h3><span aria-hidden="true">⌂</span> 需本地完整版</h3>
                <ul>
                  <li>音频上传与麦克风转谱</li>
                  <li>服务端指法重算</li>
                  <li>MusicXML 服务端导出</li>
                  <li>跨设备项目同步</li>
                  <li>完整 955 MB 采样音色库</li>
                </ul>
              </div>
            </div>
          </div>
          <p className="site-availability-note">
            <strong>最近更新：2026-12-01</strong> · 扩展曲库新增《5:20AM》转谱体验，并同步当前完整版站点构建。
            <br />
            线上演示页面会禁用依赖本地服务的入口，并说明原因；不会用静态示例冒充音频识别结果。
          </p>
        </section>

        <section className="site-final-cta" aria-labelledby="site-final-title">
          <div className="site-final-orbit" aria-hidden="true"><SoundRings size={120} title="声波装饰" /></div>
          <div className="site-kicker">READY WHEN YOU ARE</div>
          <h2 id="site-final-title">下一遍，和乐队一起。</h2>
          <p>不用安装。先听见四种乐器的位置，再把一小节练成你自己的声音。</p>
          <a href="#studio" className="site-primary-cta">进入可玩工作台 <span aria-hidden="true">↗</span></a>
        </section>
      </main>

      <footer className="site-footer">
        <a className="site-brand is-small" href="#" aria-label="回到创乐工坊首页">
          <img
            className="site-brand-mark"
            src="/brand/creator-workshop-headphones-woman-selected-icon-128.png"
            alt=""
            aria-hidden="true"
            width={40}
            height={40}
          />
          <span><strong>创乐工坊</strong><small>声音 → 乐谱 → 练习</small></span>
        </a>
        <p>Qoder Site 在线演示 · 真实录音采样 · 原创视觉</p>
      </footer>
    </div>
  );
}
