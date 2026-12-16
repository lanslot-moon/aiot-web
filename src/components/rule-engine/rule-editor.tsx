import { useMemo, useState } from 'react';
import { addEdge, NodeToolbar, useEdgesState, useNodesState, type Connection } from '@xyflow/react';
import { Link, useNavigate } from 'react-router';
import useSWR from 'swr';
import { toast } from 'sonner';
import {
  ArrowLeft,
  ChevronDown,
  Eye,
  Pencil,
  Save,
  Settings2,
  Trash2,
  PanelLeft,
} from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Button } from '@/components/ui/button';
import { clearDraft, useDraftRegistration } from '@/components/iam/drafts';
import {
  ruleRequest,
  pagePath,
  type Page,
  type Version,
  type Capabilities,
  type Decision,
  type Draft,
  type Rule,
} from '@/api/rule-engine/client';
import {
  definitionFromGraph,
  addableKinds,
  nodeIcons,
  type EditorKind,
  graphEdge,
  graphNodes,
  kinds,
  newConfig,
  ports,
  type FlowEdge,
  type FlowNode,
} from './graph';
import { upstreamOutputFields } from './upstream-fields';
import { FlowCanvas } from './flow-canvas';
import { NodeDialog, SettingsDialog } from './edit-dialogs';
import { RunPanel } from './run-panel';
import { arrangeNodes, cardSize, columnGap, snap } from './layout';
import { RuleStatus } from './rule-status';

export function RuleViewer({ projectId, rule }: { projectId: string; rule: Rule }) {
  const base = '/projects/' + encodeURIComponent(projectId) + '/rule-chains';
  const [selected, setSelected] = useState<FlowNode>();
  const nodes = useMemo(() => graphNodes(rule.definition), [rule.definition]);
  const edges = useMemo(() => rule.definition.relations.map(graphEdge), [rule.definition]);
  return (
    <div className="grid min-w-0 gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline" to={base}>
            <ArrowLeft size={14} />规则链列表
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="break-all text-base font-medium">{rule.name}</h2>
            <RuleStatus status={rule.status} />
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Eye size={14} />只读 · 草稿修订 {rule.draftRevision}
            </span>
          </div>
        </div>
        <Button variant="outline" nativeButton={false} render={<Link to={base + '/' + encodeURIComponent(rule.ruleId)} />}>
          <Pencil />编辑
        </Button>
      </div>
      <section aria-label="只读画布" className="rule-surface min-w-0 overflow-hidden">
        <div className="flex flex-wrap justify-between gap-2 border-b px-4 py-3 text-xs text-muted-foreground">
          <span>{nodes.length} 节点 · {edges.length} 连线</span>
          <span>拖动画布平移，点击节点查看配置</span>
        </div>
        <FlowCanvas nodes={nodes} edges={edges} onViewNode={setSelected} />
      </section>
      {selected && (
        <NodeDialog
          projectId={projectId}
          node={selected}
          outputFields={selected.data.config.kind === 'ACTION' ? upstreamOutputFields(rule.definition, selected.id) : []}
          onClose={() => setSelected(undefined)}
        />
      )}
    </div>
  );
}

export function RuleEditor({
  projectId,
  initial,
  existing,
}: {
  projectId: string;
  initial: Draft;
  existing?: Rule;
}) {
  const navigate = useNavigate();
  const base = '/projects/' + encodeURIComponent(projectId) + '/rule-chains';
  const [rule, setRule] = useState(existing);
  const versionsPath = rule && pagePath('rules/' + encodeURIComponent(rule.ruleId) + '/versions', '');
  const versions = useSWR(versionsPath ? [projectId, versionsPath] : null,
    ([project, path]) => ruleRequest<Page<Version>>(project, path));
  const [lastPublished, setLastPublished] = useState<Version>();
  const published = lastPublished && lastPublished.draftRevision === rule?.draftRevision
    ? lastPublished
    : versions.data?.items.find(version => version.draftRevision === rule?.draftRevision);
  const [meta, setMeta] = useState({
    name: initial.name,
    description: initial.description ?? '',
    settings: initial.definition.settings,
  });
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>(graphNodes(initial.definition));
  const [edges, setEdges, onEdgesChange] = useEdgesState<FlowEdge>(
    initial.definition.relations.map(graphEdge),
  );
  const [nodeDialog, setNodeDialog] = useState<{ id: string; mode: 'view' | 'edit' }>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [trace, setTrace] = useState<Decision>();
  const { data: capabilities, error: capabilityError } = useSWR(
    [projectId, 'rule-capabilities'],
    () => ruleRequest<Capabilities>(projectId, 'capabilities'),
  );
  const draft: Draft = {
    name: meta.name,
    description: meta.description,
    definition: definitionFromGraph(meta.settings, (rule ?? initial).definition.entryNodeId, nodes, edges),
  };
  // 用同一序列化方式比较服务端草稿和编辑结果，节点选中、高亮和缩放不会改变草稿。
  const [baseline, setBaseline] = useState(() =>
    JSON.stringify({
      name: initial.name,
      description: initial.description ?? '',
      definition: definitionFromGraph(
        initial.definition.settings,
        initial.definition.entryNodeId,
        graphNodes(initial.definition),
        initial.definition.relations.map(graphEdge),
      ),
    }),
  );
  const dirty = baseline !== JSON.stringify(draft);
  const registration = useDraftRegistration(dirty);
  const selected = nodes.find((n) => n.selected);
  const edge = edges.find((e) => e.selected);
  const current = nodes.find((n) => n.id === nodeDialog?.id);
  const outputFields = current?.data.config.kind === 'ACTION'
    ? upstreamOutputFields(draft.definition, current.id)
    : [];
  function append(kind: Exclude<EditorKind, 'TRIGGER'>, drop?: { x: number; y: number }) {
    const nodeId =
      'n_' +
      Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) =>
        n.toString(16).padStart(2, '0'),
      ).join('');
    const anchor = selected?.position ?? nodes[nodes.length - 1]?.position ?? { x: 0, y: 0 };
    const position = drop ?? { x: snap(anchor.x + cardSize.width + columnGap), y: snap(anchor.y) };
    // 当前节点右侧可能已经接过分支，新增卡片放到这一列的下一个空位。
    while (
      !drop &&
      nodes.some(
        (node) =>
          Math.abs(node.position.x - position.x) < cardSize.width + 8 &&
          Math.abs(node.position.y - position.y) < cardSize.height + 8,
      )
    ) {
      position.y += cardSize.height + 64;
    }
    const node: FlowNode = {
      id: nodeId,
      type: 'rule',
      data: { name: kinds[kind], config: newConfig(kind, nodeId) },
      position,
      selected: true,
    };
    setNodes((all) => [...all.map((n) => ({ ...n, selected: false })), node]);
    if (!drop) setNodeDialog({ id: nodeId, mode: 'edit' });
    setTrace(undefined);
  }
  function connect(c: Connection) {
    if (!c.sourceHandle) return;
    const port = c.sourceHandle;
    setEdges((all) =>
      addEdge(graphEdge({ fromNodeId: c.source, fromPort: port, toNodeId: c.target }), all),
    );
    setTrace(undefined);
  }
  function removeNode(node: FlowNode) {
    if (node.deletable === false) return;
    setNodes((all) => all.filter((n) => n.id !== node.id));
    setEdges((all) => all.filter((e) => e.source !== node.id && e.target !== node.id));
    setTrace(undefined);
  }
  async function save() {
    if (busy || (rule && !dirty)) return;
    setBusy(true);
    setError('');
    try {
      const saved = rule
        ? await ruleRequest<Rule>(
            projectId,
            'rules/' + encodeURIComponent(rule.ruleId) + '/draft',
            'PUT',
            { ...draft, expectedRevision: rule.draftRevision },
          )
        : await ruleRequest<Rule>(projectId, 'rules', 'POST', draft);
      clearDraft(registration);
      setTrace(undefined);
      toast.success('草稿已保存');
      if (!rule) {
        void navigate(base + '/' + encodeURIComponent(saved.ruleId), { replace: true });
        return;
      }
      let current = saved;
      try {
        current = await ruleRequest<Rule>(projectId, 'rules/' + encodeURIComponent(saved.ruleId));
      } catch {
        toast.warning('草稿已保存，重新读取失败，当前显示保存接口返回的数据');
      }
      const definition = current.definition;
      const savedNodes = graphNodes(definition);
      const savedEdges = definition.relations.map(graphEdge);
      const description = current.description ?? '';
      setRule(current);
      setMeta({ name: current.name, description, settings: definition.settings });
      setNodes(savedNodes);
      setEdges(savedEdges);
      setBaseline(JSON.stringify({
        name: current.name,
        description,
        definition: definitionFromGraph(definition.settings, definition.entryNodeId, savedNodes, savedEdges),
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid min-w-0 gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link
            className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"
            to={base}
          >
            <ArrowLeft size={14} />
            规则链列表
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="break-all text-base font-medium">{meta.name}</h2>
            <RuleStatus status={rule ? rule.status : 'DRAFT'} />
            <span role="status" className="text-xs text-muted-foreground">
              {dirty || !rule ? '草稿 · 未保存' : published ? `已发布 · 版本 ${published.versionNumber}`
                : versions.data ? '草稿 · 待发布' : versions.error ? '发布状态读取失败' : '正在读取发布状态…'}
            </span>
          </div>
        </div>
        <div className="rule-editor-actions flex flex-wrap items-center gap-2">
          {!rule && <Button variant="outline" disabled={busy} onClick={() => setSettingsOpen(true)}>
            <Settings2 />
            规则设置
          </Button>}
          <Button variant={!rule || dirty ? 'default' : 'outline'} disabled={busy || (!!rule && !dirty)} onClick={() => void save()}>
            <Save />
            {busy ? '正在保存…' : rule ? '保存草稿' : '创建草稿'}
          </Button>
          {rule && (
            <RunPanel
              key={rule.ruleId + '-' + rule.draftRevision}
              projectId={projectId}
              rule={rule}
              dirty={dirty}
              saving={busy}
              firstPage={versions}
              publishedVersion={published}
              onPublished={setLastPublished}
              onSettings={() => setSettingsOpen(true)}
              onDeleted={() => {
                clearDraft(registration);
                void navigate(base, { replace: true });
              }}
              onTrace={setTrace}
              onActivation={current => setRule(previous => previous && {
                ...previous,
                generation: current.generation,
                activeVersionId: current.activeVersionId,
                status: current.status,
                // 画布仍展示旧草稿时，保留其修订号，让后端拦截并发删除。
                revision: current.draftRevision === previous.draftRevision ? current.revision : previous.revision,
              })}
            />
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {capabilityError && (
        <p role="alert" className="text-sm text-destructive">
          读取当前项目的节点能力失败：{capabilityError.message}
        </p>
      )}
      <Collapsible
        defaultOpen={false}
        render={
          <section
            inert={busy}
            className="rule-surface min-w-0 overflow-hidden"
            aria-label="编排画布"
          />
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-3">
          <div className="flex items-center gap-2">
            <CollapsibleTrigger render={<Button size="sm" variant="outline" className="group" />}>
              <PanelLeft />
              节点库
              <ChevronDown className="transition-transform group-aria-expanded:rotate-180" />
            </CollapsibleTrigger>
            <span className="ml-1 text-xs tabular-nums text-muted-foreground">
              {nodes.length} 节点 · {edges.length} 连线
            </span>
          </div>
          {edge && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setEdges((all) => all.filter((e) => e.id !== edge.id))}
            >
              <Trash2 /> 删除连线
            </Button>
          )}

        </div>
        <div className="flex flex-col sm:flex-row">
          <CollapsibleContent className="shrink-0 sm:w-40">
            <aside
              aria-label="节点库"
              className="flex flex-wrap items-start gap-2 border-b bg-muted/20 p-3 sm:flex-col sm:items-stretch sm:border-r sm:border-b-0"
            >
              {addableKinds.map((kind) => {
                const actionType = kind === 'HTTP' ? 'HTTP_REQUEST' : kind === 'ACTION' ? 'DEVICE_COMMAND' : undefined;
                if (actionType && capabilities?.actionTypes && !capabilities.actionTypes.includes(actionType)) return null;
                const Icon = nodeIcons[kind];
                return (
                  <Button
                    key={kind}
                    className="rule-tool justify-start cursor-grab active:cursor-grabbing"
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData('application/x-rule-node', kind);
                      event.dataTransfer.effectAllowed = 'copy';
                    }}
                    data-kind={kind}
                    size="sm"
                    variant="outline"
                    aria-label={'添加' + kinds[kind]}
                    onClick={() => append(kind)}
                  >
                    <Icon className="text-(--node-ink)" />
                    {kinds[kind]}
                  </Button>
                );
              })}
              <p className="w-full text-xs leading-5 text-muted-foreground">
                点击或拖入节点，拖动端口连线。
              </p>
            </aside>
          </CollapsibleContent>
          <div className="min-w-0 flex-1">
            <FlowCanvas
              onDropNode={append}
              nodes={nodes}
              edges={edges}
              capabilities={capabilities}
              trace={!dirty ? trace : undefined}
              onConnect={connect}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onArrange={() => setNodes(arrangeNodes(nodes, edges))}
            >
              {selected && !selected.dragging && (
                <NodeToolbar
                  nodeId={selected.id}
                  role="group"
                  aria-label={selected.data.name + '的操作'}
                  className="nodrag nopan flex gap-0.5 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
                >
                  <Button size="sm" variant="ghost" onClick={() => setNodeDialog({ id: selected.id, mode: 'view' })}>
                    <Eye /> 查看
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setNodeDialog({ id: selected.id, mode: 'edit' })}>
                    <Pencil /> 编辑
                  </Button>
                  <Button size="sm" variant="destructive" disabled={selected.deletable === false} onClick={() => removeNode(selected)}>
                    <Trash2 /> 删除
                  </Button>
                </NodeToolbar>
              )}
            </FlowCanvas>
          </div>
        </div>
      </Collapsible>
      {current && nodeDialog?.mode === 'view' && (
        <NodeDialog
          projectId={projectId}
          outputFields={outputFields}
          node={current}
          onClose={() => setNodeDialog(undefined)}
        />
      )}
      {current && nodeDialog?.mode === 'edit' && (
        <NodeDialog
          projectId={projectId}
          outputFields={outputFields}
          key={current.id}
          node={current}
          onClose={() => setNodeDialog(undefined)}
          onSave={(name, config) => {
            const outputs = ports(config, capabilities);
            if (edges.some((e) => e.source === current.id && !outputs.includes(e.sourceHandle!))) {
              throw new Error('新条件使用不同的出口。请先移除旧出口的连线，再应用配置。');
            }
            setNodes((all) =>
              all.map((n) => (n.id === current.id ? { ...n, data: { name, config } } : n)),
            );
            setNodeDialog(undefined);
            setTrace(undefined);
          }}
        />
      )}
      {settingsOpen && (
        <SettingsDialog
          projectId={projectId}
          draft={draft}
          onClose={() => setSettingsOpen(false)}
          onSave={(name, description, settings) => {
            setMeta({ name, description, settings });
            setSettingsOpen(false);
          }}
        />
      )}
    </div>
  );
}
