import { GitBranch, Globe, Play, SlidersHorizontal, Zap } from 'lucide-react';
import type { Edge, Node } from '@xyflow/react';
import type {
  Capabilities,
  Definition,
  Draft,
  JsonObject,
  Kind,
  NodeConfig,
  Relation,
} from '@/api/rule-engine/client';
import pump from './examples/pump';

export type EditorKind = Kind | 'HTTP';
export const addableKinds = ['CONDITION', 'TRANSFORM', 'ACTION', 'HTTP'] as const;
export const nodeIcons = { TRIGGER: Play, CONDITION: GitBranch, TRANSFORM: SlidersHorizontal, ACTION: Zap, HTTP: Globe };
export const kinds: Record<EditorKind, string> = {
  TRIGGER: '触发入口',
  CONDITION: '条件判断',
  TRANSFORM: '字段转换',
  ACTION: '执行动作',
  HTTP: '自定义节点',
};
export function editorKind(config: NodeConfig): EditorKind {
  return config.kind === 'ACTION' && isObject(config.action) && config.action.type === 'HTTP_REQUEST'
    ? 'HTTP'
    : config.kind;
}
export const portLabels: Record<string, string> = {
  NEXT: '下一步',
  TRUE: '满足',
  FALSE: '不满足',
  ASSERT: '异常',
  RESOLVE: '恢复',
};
export type FlowNode = Node<{ name: string; config: NodeConfig }, 'rule'>;
export type FlowEdge = Edge;
export function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function parseObject(text: string): JsonObject {
  const value: unknown = JSON.parse(text);
  if (!isObject(value)) throw new Error('请输入 JSON 对象。');
  return value;
}
export function preset(example: boolean): Draft {
  const draft = structuredClone(pump);
  if (!example) {
    draft.name = '未命名规则链';
    draft.description = '';
    draft.definition.nodes = [{ ...draft.definition.nodes[0], name: '设备属性上报' }];
    draft.definition.relations = [];
    draft.definition.settings.effectivePeriod = { startsAt: null, endsAt: null, daysOfWeek: [], dailyWindows: [], zoneId: 'Asia/Shanghai' };
    draft.definition.settings.scope = {
      productIds: [],
      deviceIds: [],
      deviceGroupIds: [],
      sourceSpacePolicy: 'PRODUCTION_ONLY',
    };
  }
  return draft;
}
export function ports(config: NodeConfig, capabilities?: Capabilities) {
  const phase =
    config.kind === 'CONDITION' &&
    isObject(config.condition) &&
    ['detection', 'silence', 'offline'].includes(String(config.condition.type));
  const defaults = phase
    ? ['ASSERT', 'RESOLVE']
    : config.kind === 'CONDITION'
      ? ['TRUE', 'FALSE']
      : ['NEXT'];
  const supported = capabilities?.nodePorts?.[phase ? 'DETECTION' : config.kind];
  return supported ? defaults.filter((port) => supported.includes(port)) : defaults;
}
const comparisonSymbols: Record<string, string> = { EQ: '=', NE: '≠', GE: '≥', GT: '>', LE: '≤', LT: '<' };

function predicateLabel(predicate: JsonObject) {
  const { left, operator, right } = predicate;
  if (!isObject(left) || !isObject(right) || !isObject(right.value) || right.type !== 'constant' || left.type !== 'field') return '';
  const field = left.source === 'trigger' && left.path === 'deviceId' ? '上报设备' : left.source === 'trigger' && left.path === 'productId' ? '上报产品' : left.path;
  return [field, comparisonSymbols[String(operator)] ?? operator, right.value.value].join(' ');
}

export function nodeSummary(config: NodeConfig): string {
  const { trigger, condition, transform, action } = config;
  if (isObject(action) && action.type === 'HTTP_REQUEST') return [action.method, action.url].filter(Boolean).join(' ');
  if (isObject(action) && action.sourceProductId != null) return '本次上报设备 → ' + action.identifier;
  if (isObject(action) && Array.isArray(action.targets)) return action.targets.join('、') + ' → ' + action.identifier;
  if (isObject(trigger) && Array.isArray(trigger.eventTypes)) return [...trigger.eventTypes, ...(Array.isArray(trigger.propertyNames) ? trigger.propertyNames : [])].join(' · ');
  if (isObject(condition)) {
    if (condition.type === 'expression') return 'QLExpress · ' + String(condition.expression ?? '');
    if (condition.type === 'predicate') return predicateLabel(condition);
    if (condition.type === 'detection' && isObject(condition.assertion) && isObject(condition.assertion.predicate))
      return [predicateLabel(condition.assertion.predicate), condition.assertion.durationMs ? Number(condition.assertion.durationMs) / 1000 + ' 秒' : ''].filter(Boolean).join(' · ');
  }
  if (isObject(transform) && isObject(transform.mappings)) return Object.entries(transform.mappings).map(([key, expr]) =>
    isObject(expr) && isObject(expr.value) && expr.type === 'constant' ? key + ' = ' + expr.value.value : key
  ).join('，');
  return '';
}

export function graphNodes(definition: Definition): FlowNode[] {
  return definition.nodes.map(({ nodeId, name, config, x, y }) => ({
    id: nodeId,
    type: 'rule',
    position: { x, y },
    data: { name, config },
    deletable: nodeId !== definition.entryNodeId,
  }));
}
export function graphEdge(relation: Relation): FlowEdge {
  return {
    id: relation.fromNodeId + ':' + relation.fromPort,
    source: relation.fromNodeId,
    sourceHandle: relation.fromPort,
    target: relation.toNodeId,
  };
}
export function definitionFromGraph(
  settings: JsonObject,
  entryNodeId: string,
  nodes: FlowNode[],
  edges: FlowEdge[],
): Definition {
  return {
    settings,
    entryNodeId,
    nodes: nodes.map(({ id, data, position }) => ({
      nodeId: id,
      name: data.name,
      config: data.config,
      x: Math.round(position.x),
      y: Math.round(position.y),
    })),
    relations: edges.map((edge) => ({
      fromNodeId: edge.source,
      fromPort: edge.sourceHandle!,
      toNodeId: edge.target,
    })),
  };
}

export function newConfig(kind: Exclude<EditorKind, 'TRIGGER'>, actionId: string): NodeConfig {
  if (kind === 'CONDITION')
    return {
      kind,
      condition: {
        type: 'predicate',
        left: { type: 'field', source: 'sourceEvent', path: 'temperature' },
        operator: 'GE',
        right: { type: 'constant', value: { type: 'number', value: 80 } },
      },
    };
  if (kind === 'TRANSFORM')
    return {
      kind,
      transform: {
        type: 'mapping',
        mappings: { status: { type: 'constant', value: { type: 'text', value: 'HIGH' } } },
      },
    };
  return {
    kind: 'ACTION',
    action: {
      ...(kind === 'HTTP'
        ? { type: 'HTTP_REQUEST', url: '', method: 'POST', headers: {}, queryParams: {}, body: {} }
        : { type: 'DEVICE_COMMAND', targets: [], identifier: '', parameters: {} }),
      actionId,
      common: {
        timeoutMs: 3000,
        delayMs: 0,
        expiresAfterMs: 60000,
        retryPolicy: {
          maxAttempts: 1,
          initialBackoffMs: 1000,
          maxBackoffMs: 1000,
          retryUncertain: false,
        },
      },
    },
  };
}

export function durationConfig(): NodeConfig {
  return structuredClone(
    pump.definition.nodes.find((node) => node.nodeId === 'temperature')!.config,
  );
}
