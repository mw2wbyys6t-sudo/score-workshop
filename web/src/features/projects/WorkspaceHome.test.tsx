import { Children, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import WorkspaceHome from "./WorkspaceHome";

const props = {
  toolbar: <div>QUICK ACTIONS</div>,
  summary: <div>PROJECT SUMMARY</div>,
  projects: <div>SAVED PROJECTS</div>,
  projectsOpen: false,
  onToggleProjects: vi.fn(),
  onOpenMixer: vi.fn(),
};

function render(over: Partial<typeof props> = {}) {
  return renderToStaticMarkup(<WorkspaceHome {...props} {...over} />);
}

function clickable(node: ReactNode, label: string): () => void {
  const candidates: ReactNode[] = [];
  const visit = (value: ReactNode) => {
    Children.forEach(value, (child) => {
      if (!isValidElement<{ children?: ReactNode; onClick?: () => void }>(child)) return;
      if (child.props.onClick) candidates.push(child);
      visit(child.props.children);
    });
  };
  visit(node);
  const button = candidates.find((child) => renderToStaticMarkup(child).includes(label));
  expect(button, label).toBeDefined();
  const onClick = (button as { props: { onClick?: () => void } }).props.onClick;
  expect(onClick, label).toBeTypeOf("function");
  return onClick!;
}

describe("WorkspaceHome", () => {
  it("composes quick actions, overview, mixer entry and internal project library", () => {
    const html = render();
    for (const label of ["工作台快速操作", "项目概览", "混音入口"]) expect(html).toContain(`aria-label="${label}"`);
    for (const slot of ["QUICK ACTIONS", "PROJECT SUMMARY"]) expect(html).toContain(slot);
    expect(html).not.toContain("SAVED PROJECTS");
    expect(html).not.toContain("mixer-panel");
  });

  it("opens projects and navigates to the score mixer through real handlers", () => {
    const closed = WorkspaceHome(props);
    clickable(closed, "作品库").apply(null);
    clickable(closed, "进入混音").apply(null);
    expect(props.onToggleProjects).toHaveBeenCalledOnce();
    expect(props.onOpenMixer).toHaveBeenCalledOnce();
    expect(render({ projectsOpen: true })).toContain("SAVED PROJECTS");
  });
});
