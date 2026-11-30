import { useMemo, useState } from "react";
import { filterAndSortProjects, type ProjectSort, type ProjectSummary } from "../lib/projectDb";

interface Props {
  projects: ProjectSummary[];
  loading: boolean;
  error: string | null;
  deletingId?: string | null;
  onLoad: (id: string) => void;
  onDelete: (id: string) => void;
  onBack?: () => void;
  embedded?: boolean;
}

function updatedLabel(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "保存时间未知";
  return `更新于 ${new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" }).format(date)}`;
}

export default function ProjectsView({ projects, loading, error, deletingId = null, onLoad, onDelete, onBack, embedded = false }: Props) {
  const Container = embedded ? "section" : "main";
  const Heading = embedded ? "h2" : "h1";
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<ProjectSort>("updated");
  const visibleProjects = useMemo(() => filterAndSortProjects(projects, query, sort), [projects, query, sort]);
  return (
    <Container className="projects-view">
      <div className="projects-heading">
        <div>
          <span className="micro">本地作品库</span>
          <Heading>我的作品</Heading>
          <p>作品仅保存在当前浏览器，不会跨设备同步。清理浏览器数据会同时移除这些作品。</p>
        </div>
        {!embedded && onBack && <button className="btn" onClick={onBack}>返回工作台</button>}
      </div>

      <div className="projects-toolbar">
        <label className="projects-search">
          <input
            type="search"
            aria-label="搜索作品"
            placeholder="搜索作品名称"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="projects-sort">
          <span>排序</span>
          <select aria-label="作品排序" value={sort} onChange={(event) => setSort(event.target.value as ProjectSort)}>
            <option value="updated">最近更新</option>
            <option value="title">作品名称</option>
          </select>
        </label>
        <span className="projects-count" aria-live="polite">{projects.length} 个作品</span>
      </div>

      {error && <div className="projects-error" role="alert">{error}</div>}
      {loading ? (
        <div className="projects-state" role="status">正在读取本地作品…</div>
      ) : projects.length === 0 ? (
        <div className="projects-state">
          <strong>还没有保存的作品</strong>
          <p>在 Header 保存作品后，可在这里重新打开。</p>
          {!embedded && onBack && <button className="btn btn-primary" onClick={onBack}>去创作第一个作品</button>}
        </div>
      ) : visibleProjects.length === 0 ? (
        <div className="projects-state">
          <strong>没有匹配的作品</strong>
          <p>换一个关键词，或清空搜索后再试。</p>
          <button className="btn" onClick={() => setQuery("")}>清空搜索</button>
        </div>
      ) : (
        <ul className="projects-list" aria-label="本地保存的作品">
          {visibleProjects.map((project) => {
            const title = project.title.trim() || "未命名作品";
            const confirming = pendingDelete === project.id;
            const deleting = deletingId === project.id;
            return (
              <li key={project.id} className="project-row">
                <div className="project-info">
                  <strong>{title}</strong>
                  <span>{updatedLabel(project.updatedAt)}</span>
                </div>
                <div className="project-actions">
                  <button className="btn btn-primary" aria-label={`打开作品 ${title}`} disabled={loading || deletingId !== null} onClick={() => onLoad(project.id)}>
                    打开
                  </button>
                  {confirming ? (
                    <>
                      <button className="btn projects-delete-confirm" aria-label={`确认删除作品 ${title}`} disabled={deleting} onClick={() => { setPendingDelete(null); onDelete(project.id); }}>
                        {deleting ? "删除中…" : "确认删除"}
                      </button>
                      <button className="btn" disabled={deleting} onClick={() => setPendingDelete(null)}>取消</button>
                    </>
                  ) : (
                    <button className="btn projects-delete" aria-label={`删除作品 ${title}`} disabled={deletingId !== null} onClick={() => setPendingDelete(project.id)}>
                      删除
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Container>
  );
}
