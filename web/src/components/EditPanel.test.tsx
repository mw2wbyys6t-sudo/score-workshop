import { Children, isValidElement, type ReactNode } from "react";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import EditPanel from "./EditPanel";
import { MOCK_SCORE } from "../score/mock";

interface NodeProps {
  children?: ReactNode;
  onClick?: () => void;
  onBlur?: (event: { target: { value: string } }) => void;
  onChange?: (event: { target: { value: string } }) => void;
  "aria-label"?: string;
  value?: string | number;
  min?: string | number;
  max?: string | number;
  disabled?: boolean;
}

function findAll(node: ReactNode, predicate: (props: NodeProps) => boolean): NodeProps[] {
  const found: NodeProps[] = [];
  Children.forEach(node, (child) => {
    if (!isValidElement<NodeProps>(child)) return;
    if (predicate(child.props)) found.push(child.props);
    found.push(...findAll(child.props.children, predicate));
  });
  return found;
}

const props: ComponentProps<typeof EditPanel> = {
  sel: { p: 0, m: 0, e: 0 },
  score: MOCK_SCORE,
  onShift: vi.fn(),
  onCycle: vi.fn(),
  onDelete: vi.fn(),
  onUndo: vi.fn(),
  onRedo: vi.fn(),
  canUndo: true,
  canRedo: false,
  onInsertNote: vi.fn(),
  onInsertRest: vi.fn(),
  onPitch: vi.fn(),
  onTimeSignature: vi.fn(),
  onKeySignature: vi.fn(),
  onAddMeasure: vi.fn(),
  onDeleteMeasure: vi.fn(),
  canDeleteMeasure: true,
};

function render(over: Partial<ComponentProps<typeof EditPanel>> = {}) {
  return renderToStaticMarkup(<EditPanel {...props} {...over} />);
}

describe("EditPanel basic notation editing", () => {
  it("explains that both staff and numbered notation can be selected", () => {
    const html = render({ sel: null });
    expect(html).toContain("点选五线谱或简谱音符以编辑");
    expect(html).toContain('aria-label="插入音符"');
    expect(html).toContain('aria-label="插入休止"');
  });

  it("exposes arbitrary pitch and meter/key controls for the current score", () => {
    const html = render();
    expect(html).toMatch(/aria-label="音高 MIDI"[^>]*value="60"/);
    expect(html).toMatch(/aria-label="每小节拍数"[^>]*value="4"/);
    expect(html).toMatch(/aria-label="拍号分母"[\s\S]*?<option value="4" selected=""/);
    expect(html).toMatch(/aria-label="拍号分母"[\s\S]*?<option value="8"/);
    expect(html).not.toMatch(/aria-label="拍号分母"[\s\S]*?<option value="3"/);
    expect(html).toMatch(/aria-label="调号升降号数"[^>]*value="0"/);
  });

  it("wires insertion and measure actions to their callbacks", () => {
    const handlers = {
      onInsertNote: vi.fn(), onInsertRest: vi.fn(), onAddMeasure: vi.fn(), onDeleteMeasure: vi.fn(),
    };
    const tree = EditPanel({ ...props, ...handlers });
    for (const label of ["插入音符", "插入休止", "添加小节", "删除小节"]) {
      findAll(tree, (node) => node["aria-label"] === label)[0]?.onClick?.();
    }
    expect(handlers.onInsertNote).toHaveBeenCalledOnce();
    expect(handlers.onInsertRest).toHaveBeenCalledOnce();
    expect(handlers.onAddMeasure).toHaveBeenCalledOnce();
    expect(handlers.onDeleteMeasure).toHaveBeenCalledOnce();
  });

  it("commits typed pitch, time signature and key values", () => {
    const onPitch = vi.fn();
    const onTimeSignature = vi.fn();
    const onKeySignature = vi.fn();
    const tree = EditPanel({ ...props, onPitch, onTimeSignature, onKeySignature });
    findAll(tree, (node) => node["aria-label"] === "音高 MIDI")[0]?.onBlur?.({ target: { value: "72" } });
    findAll(tree, (node) => node["aria-label"] === "每小节拍数")[0]?.onBlur?.({ target: { value: "6" } });
    findAll(tree, (node) => node["aria-label"] === "拍号分母")[0]?.onChange?.({ target: { value: "8" } });
    findAll(tree, (node) => node["aria-label"] === "调号升降号数")[0]?.onBlur?.({ target: { value: "-3" } });
    expect(onPitch).toHaveBeenCalledWith(72);
    expect(onTimeSignature).toHaveBeenNthCalledWith(1, 6, 4);
    expect(onTimeSignature).toHaveBeenNthCalledWith(2, 4, 8);
    expect(onKeySignature).toHaveBeenCalledWith(-3);
  });

  it("disables measure deletion when only one measure remains", () => {
    expect(render({ canDeleteMeasure: false })).toMatch(/aria-label="删除小节"[^>]*disabled/);
  });
});
