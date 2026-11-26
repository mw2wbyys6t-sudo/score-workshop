import { BAND_MEMBERS } from "../lib/band";
import { Sparkle, SoundRings, StageBeams } from "./AccentMotifs";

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
    body: "吉他、钢琴、贝斯、架子鼓在一个 3D 舞台上就位，点击乐器即可聚焦、试听与查看指法。",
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
        <StageBeams title="舞台光束装饰" />
        <span className="site-orb site-orb-a" />
        <span className="site-orb site-orb-b" />
      </div>

      <header className="site-nav">
        <a className="site-brand" href="#" aria-label="创乐工坊首页">
          <span className="site-brand-mark" aria-hidden="true">♪</span>
          <span>
            <strong>创乐工坊</strong>
            <small>CREATE · PLAY · LEARN</small>
          </span>
        </a>
        <nav aria-label="站点导航" className="site-nav-links">
          <a href="#features">核心能力</a>
          <a href="#band">虚拟乐队</a>
          <a href="#availability">线上说明</a>
        </nav>
        <div className="site-nav-actions">
          <span className="site-live-pill"><i aria-hidden="true" />线上演示</span>
          <a className="site-nav-cta" href="#studio">进入工作台</a>
        </div>
      </header>

      <main>
        <section className="site-hero" aria-labelledby="site-hero-title">
          <div className="site-hero-copy">
            <div className="site-eyebrow">
              <Sparkle size={16} title="装饰星光" />
              AI MUSIC WORKSTATION · 在线可玩版
            </div>
            <h1 id="site-hero-title">
              把声音变成乐谱
              <span>把练习变成同台。</span>
            </h1>
            <p className="site-hero-lead">
              创乐工坊把转谱、四乐器虚拟舞台、分谱编辑与渐进练习放进同一个浏览器。
              现在就能用内置曲目听见乐队、点开每种乐器，再把自己的练习循环慢慢推准。
            </p>
            <div className="site-hero-actions">
              <a className="site-primary-cta" href="#studio">
                进入可玩工作台
                <span aria-hidden="true">↗</span>
              </a>
              <a className="site-secondary-cta" href="#availability">查看线上说明</a>
            </div>
            <ul className="site-hero-facts" aria-label="产品特性">
              <li><strong>真实采样</strong><span>四乐器真实录音</span></li>
              <li><strong>统一舞台</strong><span>一个 Canvas 同台</span></li>
              <li><strong>本地保存</strong><span>刷新后继续练习</span></li>
            </ul>
          </div>

          <figure className="site-hero-visual">
            <div className="site-hero-frame">
              <img
                src="/site/hero-band.svg"
                alt="原创浅色动漫风虚拟乐队友情同台，吉他、钢琴、贝斯与架子鼓在晨光录音棚中就位"
                width="1536"
                height="1024"
              />
              <div className="site-hero-shade" aria-hidden="true" />
              <div className="site-hero-live">
                <SoundRings size={18} title="声波装饰" />
                <span><strong>LIVE BAND</strong> 四轨共享一个 Transport</span>
              </div>
              <div className="site-hero-float site-hero-float-a">
                <span>现在聚焦</span>
                <strong>吉他 · 指板同步</strong>
              </div>
              <div className="site-hero-float site-hero-float-b">
                <span>练习速度</span>
                <strong>0.5× → 1.0×</strong>
              </div>
            </div>
            <figcaption>
              原创虚拟乐队视觉 · 不使用外部角色或未授权素材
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
              <div className="site-kicker">VIRTUAL ENSEMBLE</div>
              <h2 id="site-band-title">四种音色，<br />一个舞台的呼吸。</h2>
              <p>
                舞台不是循环动画：播放、暂停、点击与练习高亮都由当前音乐事件和真实采样驱动。
                聚焦任意乐器，乐谱、指法与混音仍保持同一时间轴。
              </p>
              <a href="#studio" className="site-text-link">去舞台上听一遍 <span aria-hidden="true">→</span></a>
            </div>
            <div className="site-band-stage site-cast-stage" aria-label="创乐工坊五人虚拟乐队阵容">
              <div className="site-band-glow" aria-hidden="true" />
              {BAND_MEMBERS.map((member, index) => (
                <figure key={member.id} className={`site-cast-member is-${member.id}`} style={{ ["--member-accent" as string]: member.accent }}>
                  <span className="site-cast-index">{String(index + 1).padStart(2, "0")}</span>
                  <img src={member.image} alt={`${member.label}立绘`} loading="lazy" />
                  <img className="site-cast-prop" src={member.prop.image} alt="" aria-hidden="true" loading="lazy" />
                  <img className="site-cast-grip" src={member.gripImage} alt="" aria-hidden="true" loading="lazy" />
                  <figcaption>
                    <strong>{member.label}</strong>
                    <small>{member.stageRole}</small>
                  </figcaption>
                </figure>
              ))}
              <div className="site-cast-caption">
                <span>LIVE BAND</span>
                五位原创角色已在统一舞台就位
                <i className="site-cast-swipe">左右滑动查看 →</i>
              </div>
            </div>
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
                内置曲目、真实采样、3D 舞台、编辑、混音、练习与 MIDI 导出可直接体验。
              </p>
              <a href="#studio" className="site-primary-cta">开始试玩 <span aria-hidden="true">↗</span></a>
            </div>
            <div className="site-availability-columns">
              <div>
                <h3><span aria-hidden="true">✓</span> 线上可用</h3>
                <ul>
                  <li>内置曲目与四乐器真实采样</li>
                  <li>统一 3D 舞台与乐器聚焦</li>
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
          <span className="site-brand-mark" aria-hidden="true">♪</span>
          <span><strong>创乐工坊</strong><small>声音 → 乐谱 → 练习</small></span>
        </a>
        <p>Qoder Site 在线演示 · 真实录音采样 · 原创视觉</p>
      </footer>
    </div>
  );
}
