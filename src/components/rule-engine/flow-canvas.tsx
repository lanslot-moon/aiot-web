import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Background,
  ConnectionLineType,
  Controls,
  getNodesBounds,
  Handle,
  MarkerType,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  useReactFlow,
  useUpdateNodeInternals,
} from '@xyflow/react';
import type {
  ReactFlowInstance,
  Connection,
  NodeProps,
  OnEdgesChange,
  OnNodesChange,
} from '@xyflow/react';
import { WandSparkles, X } from 'lucide-react';
import { SmartEdgeProvider, SmartSmoothStepEdge } from '@tisoap/react-flow-smart-edge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Capabilities, Decision, RuleNode, Version } from '@/api/rule-engine/client';
import { addableKinds, editorKind, graphNodes, graphEdge, kinds, nodeIcons, type EditorKind, nodeSummary, portLabels, ports, type FlowEdge, type FlowNode } from './graph';
import { cardSize, gridSize } from './layout';
import '@xyflow/react/dist/style.css';
import './workspace.css';

const Catalog = createContext<Capabilities | undefined>(undefined);


function RuleCard({ id, data }: NodeProps<FlowNode>) {
  const catalog = useContext(Catalog);
  const outputs = ports(data.config, catalog);
  const signature = outputs.join(',');
  const updateHandles = useUpdateNodeInternals();
  useEffect(() => {
    updateHandles(id);
  }, [id, signature, updateHandles]);
  const kind = editorKind(data.config);
  const Icon = nodeIcons[kind];
  const summary = nodeSummary(data.config) || id;
  return (
    <div className="rule-node" data-kind={kind} style={cardSize}>
      {data.config.kind !== 'TRIGGER' && (
        <Handle type="target" position={Position.Left} aria-label="输入" />
      )}
      <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-(--node-ink)">
        <span className="rule-node-icon">
          <Icon size={14} strokeWidth={1.8} />
        </span>
        {kinds[kind]}
      </div>
      <strong className="mt-1 block truncate text-sm font-medium" title={data.name}>
        {data.name}
      </strong>
      <span className="block truncate font-mono text-xs text-muted-foreground" title={summary}>
        {summary}
      </span>
      {outputs.map((port, index) => {
        const top = outputs.length === 1 ? '50%' : index === 0 ? '25%' : '75%';
        return (
          <div key={port} className="rule-outlet" data-port={port} style={{ top }}>
            {outputs.length > 1 && (
              <span className="rule-port-label text-xs font-medium">{portLabels[port]}</span>
            )}
            <Handle
              type="source"
              position={Position.Right}
              id={port}
              aria-label={portLabels[port]}
            />
          </div>
        );
      })}
    </div>
  );
}

const nodeTypes = { rule: RuleCard };
const fitOptions = { padding: 0.15, maxZoom: 1 };
const edgeTypes = { routed: SmartSmoothStepEdge };
const edgeOptions = { type: 'routed', interactionWidth: 20 };
const routingOptions = {
  routeOnlyWhenBlocked: false,
  routeWhileDragging: true,
  gridRatio: gridSize,
  nodePadding: 12,
};
const labels = {
  'controls.ariaLabel': '画布视图',
  'controls.zoomIn.ariaLabel': '放大',
  'controls.zoomOut.ariaLabel': '缩小',
  'controls.fitView.ariaLabel': '显示全图',
  'minimap.ariaLabel': '流程缩略图',
};

function ArrangeButton({ onArrange, disabled }: { onArrange: () => void; disabled: boolean }) {
  const { fitView } = useReactFlow();
  return (
    <Panel position="top-right">
      <Button
        size="sm"
        variant="outline"
        className="shadow-sm"
        disabled={disabled}
        onClick={() => {
          onArrange();
          requestAnimationFrame(() => void fitView(fitOptions));
        }}
      >
        <WandSparkles /> 自动排列
      </Button>
    </Panel>
  );
}

type Props = {
  nodes: FlowNode[];
  edges: FlowEdge[];
  capabilities?: Capabilities;
  trace?: Decision;
} & ({ onViewNode: (node: FlowNode) => void } | {
  onNodesChange: OnNodesChange<FlowNode>;
  onEdgesChange: OnEdgesChange<FlowEdge>;
  onConnect: (connection: Connection) => void;
  children: ReactNode;
  onArrange: () => void;
  onDropNode: (kind: Exclude<EditorKind, 'TRIGGER'>, point: { x: number; y: number }) => void;
});

export function FlowCanvas({
  nodes,
  edges,
  capabilities,
  trace,
  ...actions
}: Props) {
  const editor = 'onViewNode' in actions ? undefined : actions;
  const flow = useRef<ReactFlowInstance<FlowNode, FlowEdge> | null>(null);
  const entry = nodes.find((node) => node.data.config.kind === 'TRIGGER');
  // 手机上先让用户看清入口。缩放工具中的“显示全图”仍按整张图计算。
  const initialFit =
    entry && window.matchMedia('(max-width: 639px)').matches
      ? { ...fitOptions, nodes: [{ id: entry.id }] }
      : fitOptions;
  const visibleNodes = useMemo(() => {
    const visited = new Set(trace?.path.map((step) => step.nodeId));
    return nodes.map((node) =>
      visited.has(node.id) ? { ...node, className: 'rule-visited' } : node,
    );
  }, [nodes, trace]);
  const visibleEdges = useMemo(() => {
    const used = new Set(
      trace?.path
        .slice(0, -1)
        .map((step, i) => JSON.stringify([step.nodeId, step.port, trace.path[i + 1].nodeId])),
    );
    return edges.map((edge) => {
      const visited = used.has(JSON.stringify([edge.source, edge.sourceHandle, edge.target]));
      const color = visited
        ? 'var(--rule-trace)'
        : edge.selected
          ? 'var(--rule-accent)'
          : 'var(--rule-wire)';
      return {
        ...edge,
        animated: visited,
        style: { stroke: color, strokeWidth: visited || edge.selected ? 2.6 : 1.7 },
        markerEnd: { type: MarkerType.ArrowClosed, color, width: 14, height: 14 },
      };
    });
  }, [edges, trace]);
  return (
    <div className="rule-canvas">
      <Catalog.Provider value={capabilities}>
        <SmartEdgeProvider nodes={nodes} options={routingOptions}>
          <ReactFlow<FlowNode, FlowEdge>
            onInit={(instance) => {
              flow.current = instance;
            }}
            onDragOver={editor && ((event) => {
              if (event.dataTransfer.types.includes('application/x-rule-node')) {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'copy';
              }
            })}
            onDrop={editor && ((event) => {
              const kind = addableKinds.find((value) => value === event.dataTransfer.getData('application/x-rule-node'));
              if (!flow.current || !kind) return;
              event.preventDefault();
              editor.onDropNode(
                kind,
                flow.current.screenToFlowPosition(
                  { x: event.clientX, y: event.clientY },
                  { snapToGrid: true },
                ),
              );
            })}
            nodes={visibleNodes}
            edges={visibleEdges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            defaultEdgeOptions={edgeOptions}
            connectionLineType={ConnectionLineType.SmoothStep}
            snapToGrid
            snapGrid={[gridSize, gridSize]}
            nodesDraggable={!!editor}
            nodesConnectable={!!editor}
            edgesReconnectable={!!editor}
            onNodeClick={'onViewNode' in actions ? (_, node) => actions.onViewNode(node) : undefined}
            onNodesChange={editor?.onNodesChange}
            onEdgesChange={editor?.onEdgesChange}
            onConnect={editor?.onConnect}
            nodeDragThreshold={4}
            nodeClickDistance={3}
            isValidConnection={(c) =>
              !!c.sourceHandle &&
              c.source !== c.target &&
              !edges.some((e) => e.source === c.source && e.sourceHandle === c.sourceHandle)
            }
            fitView
            fitViewOptions={initialFit}
            minZoom={0.15}
            maxZoom={2}
            ariaLabelConfig={labels}
            deleteKeyCode={editor ? ['Delete', 'Backspace'] : null}
          >
            <Background gap={gridSize * 2} size={1} />
            {editor?.children}
            {editor && <ArrangeButton onArrange={editor.onArrange} disabled={nodes.length < 2} />}
            <Controls
              position="top-right"
              style={editor ? { marginTop: 54 } : undefined}
              orientation="horizontal"
              fitViewOptions={fitOptions}
              showInteractive={false}
            />
            <MiniMap
              className="rule-minimap"
              pannable
              zoomable
              nodeBorderRadius={3}
              nodeColor={(node) =>
                'var(--rule-' + editorKind((node as FlowNode).data.config).toLowerCase() + ')'
              }
            />
          </ReactFlow>
        </SmartEdgeProvider>
      </Catalog.Provider>
    </div>
  );
}

type TraceTone = 'normal' | 'alert' | 'recovery';
const traceLabels: Record<TraceTone, string> = { normal: '已执行', alert: '异常', recovery: '恢复' };

function executionGraph(version: Version, trace?: Decision) {
  const visited = new Map<string, TraceTone>();
  const traversed = new Map<string, TraceTone>();
  let tone: TraceTone = 'normal';
  for (const [i, visit] of (trace?.path ?? []).entries()) {
    if (visit.port === 'ASSERT' || visit.condition?.type === 'ERROR') tone = 'alert';
    if (visit.port === 'RESOLVE') tone = 'recovery';
    visited.set(visit.nodeId, tone);
    const target = trace?.path[i + 1];
    if (target) traversed.set(JSON.stringify([visit.nodeId, visit.port, target.nodeId]), tone);
  }
  const nodes = graphNodes(version.definition).map(node => ({
    ...node,
    className: trace ? 'rule-execution-' + (visited.get(node.id) ?? 'idle') : undefined,
  }));
  const edges = version.definition.relations.map(relation => {
    const used = traversed.get(JSON.stringify([relation.fromNodeId, relation.fromPort, relation.toNodeId]));
    const color = used ? 'var(--execution-' + used + ')' : 'var(--rule-wire)';
    return {
      ...graphEdge(relation),
      animated: !!used,
      style: { stroke: color, strokeWidth: used ? 3.5 : 1.7, opacity: trace && !used ? 0.4 : 1 },
      markerEnd: { type: MarkerType.ArrowClosed, color },
    };
  });
  return { nodes, edges, tones: new Set([...visited.values(), ...traversed.values()]) };
}

export function VersionCanvas({ version, trace, renderNodeDetails, fillSpace, extraControls }: {
  version: Version; trace?: Decision; renderNodeDetails?: (node: RuleNode) => ReactNode;
  fillSpace?: boolean; extraControls?: ReactNode;
}) {
  const canvasId = useId();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [selectedId, setSelectedId] = useState<string>();
  const { nodes, edges, tones } = useMemo(() => executionGraph(version, trace), [version, trace]);
  const selected = version.definition.nodes.find(node => node.nodeId === selectedId);
  const selectedKind = selected && editorKind(selected.config);
  const SelectedIcon = selectedKind && nodeIcons[selectedKind];
  function openAtReadingSize(flow: ReactFlowInstance<FlowNode, FlowEdge>) {
    const canvas = canvasRef.current;
    const start = nodes.find(node => node.id === trace?.path[0]?.nodeId)
      ?? nodes.find(node => node.id === version.definition.entryNodeId) ?? nodes[0];
    if (!canvas || !start) return;
    const bounds = getNodesBounds(nodes.map(node => ({ ...node, ...cardSize })));
    const { clientWidth: width, clientHeight: height } = canvas;
    const margin = 24;
    const x = bounds.width + 2 * margin <= width
      ? (width - bounds.width) / 2 - bounds.x
      : Math.min(margin - bounds.x, Math.max(width - margin - bounds.x - bounds.width, margin - start.position.x));
    const y = bounds.height + 2 * margin <= height
      ? (height - bounds.height) / 2 - bounds.y
      : (height - cardSize.height) / 2 - start.position.y;
    void flow.setViewport({ x, y, zoom: 1 });
  }
  return (
    <div className={cn('rule-workspace grid gap-3', fillSpace && 'min-h-0 grid-rows-[auto_minmax(0,1fr)]')}>
      {trace && <div aria-label="路径图例" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {Array.from(tones).map(tone => <span key={tone} className="inline-flex items-center gap-1.5">
          <span aria-hidden className="w-4 border-t-2 border-dashed" style={{ borderColor: 'var(--execution-' + tone + ')' }} />{traceLabels[tone]}
        </span>)}
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-px w-4 bg-muted-foreground/50" />未经过</span>
      </div>}
      <div ref={canvasRef} className="rule-canvas overflow-hidden rounded-lg border" style={{ height: fillSpace ? '100%' : 'clamp(18rem, 52dvh, 40rem)' }}>
        <SmartEdgeProvider nodes={nodes} options={routingOptions}>
          <ReactFlow<FlowNode, FlowEdge>
            id={canvasId}
            nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
            defaultEdgeOptions={edgeOptions} nodesDraggable={false} nodesConnectable={false}
            edgesReconnectable={false} deleteKeyCode={null}
            onNodeClick={(_, node) => setSelectedId(node.id)}
            onPaneClick={() => setSelectedId(undefined)}
            fitView={!fillSpace} onInit={fillSpace ? openAtReadingSize : undefined}
            fitViewOptions={fitOptions} minZoom={0.1} maxZoom={2}
            ariaLabelConfig={labels}
          >
            <Background gap={gridSize * 2} size={1} />
            <Controls position="top-right" orientation="horizontal" fitViewOptions={fitOptions} showInteractive={false}>{extraControls}</Controls>
          </ReactFlow>
        </SmartEdgeProvider>
        {renderNodeDetails && selected && (
          <section key={selected.nodeId} aria-label={selected.name + ' · 本次执行'}
            className="absolute bottom-2 left-2 z-10 flex max-h-[48%] w-80 max-w-[calc(100%-1rem)] flex-col overflow-hidden rounded-xl border bg-popover text-sm text-popover-foreground shadow-md">
            <div data-kind={selectedKind} className="flex shrink-0 items-center gap-2 border-b border-border/60 px-3 py-2">
              {SelectedIcon && <span className="rule-node-icon shrink-0 text-(--node-ink)"><SelectedIcon aria-hidden size={14} /></span>}
              <h4 className="min-w-0 flex-1 truncate font-medium" title={selected.name}>{selected.name}</h4>
              <Button type="button" size="icon-xs" variant="ghost" aria-label="关闭节点详情" onClick={() => setSelectedId(undefined)}><X /></Button>
            </div>
            <div className="min-h-0 overflow-auto overscroll-contain px-3 py-2.5">{renderNodeDetails(selected)}</div>
          </section>
        )}
      </div>
      {!renderNodeDetails && selected ? (
        <section className="grid min-w-0 gap-2">
          <h4 className="text-sm font-medium">{selected.name} · 节点配置</h4>
          <pre className="overflow-auto rounded-md bg-muted p-3 text-xs">{JSON.stringify(selected.config, null, 2)}</pre>
        </section>
      ) : !trace && <p className="text-xs text-muted-foreground">点击节点查看发布时的配置。</p>}
    </div>
  );
}
