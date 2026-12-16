import type { Definition } from '@/api/rule-engine/client';
import { isObject } from './graph';

export const fieldSources = {
  output: '前面节点的输出',
  sourceEvent: '本次设备上报',
  trigger: '触发信息',
  window: '窗口统计',
};
const triggerFields = { deviceId: '上报设备 ID', productId: '上报产品 ID', eventType: '事件类型', eventIdentifier: '物模型事件标识' };
const windowFields = { startTime: '窗口开始时间', endTime: '窗口结束时间', count: '样本数', value: '统计值' };
export type UpstreamFields = { output: Record<string, string>; window: boolean };
export const emptyUpstream: UpstreamFields = { output: {}, window: false };

export function knownFields(source: string, upstream: UpstreamFields): Record<string, string> | undefined {
  if (source === 'trigger') return triggerFields;
  if (source === 'window') return upstream.window ? windowFields : {};
  if (source === 'output') return upstream.output;
}

const windowResult = Symbol('window');
type Fields = Set<string | typeof windowResult>;

// 只沿入口可达的连线传播字段。合流后取交集，避免某条分支生成的参数在另一条路径上缺失。
export function upstreamFields(definition: Definition, targetId: string): UpstreamFields {
  const parents = new Map<string, string[]>();
  for (const edge of definition.relations) {
    const ids = parents.get(edge.toNodeId) ?? [];
    ids.push(edge.fromNodeId);
    parents.set(edge.toNodeId, ids);
  }
  const nodes = new Map(definition.nodes.map((node) => [node.nodeId, node]));
  const outputs = new Map<string, Fields | null>();
  function before(id: string): Fields | null {
    if (id === definition.entryNodeId) return new Set();
    const inputs = (parents.get(id) ?? []).map(after).filter((v): v is Fields => v !== null);
    if (!inputs.length) return null;
    return new Set([...inputs[0]].filter((key) => inputs.every((fields) => fields.has(key))));
  }
  function after(id: string): Fields | null {
    if (outputs.has(id)) return outputs.get(id) ?? null;
    outputs.set(id, null);
    const fields = before(id);
    const config = nodes.get(id)?.config;
    const transform = config?.transform;
    const condition = config?.condition;
    if (fields && isObject(condition) && condition.type === 'window') fields.add(windowResult);
    if (fields && isObject(transform)) {
      if (transform.type === 'mapping' && isObject(transform.mappings))
        Object.keys(transform.mappings).forEach((key) => fields.add(key));
      if (transform.type === 'remove' && Array.isArray(transform.fields))
        transform.fields.forEach((key) => fields.delete(String(key)));
    }
    outputs.set(id, fields);
    return fields;
  }
  const fields = before(targetId);
  if (!fields) return emptyUpstream;
  const keys = [...fields].filter((key): key is string => typeof key === 'string' && !!key.trim()).sort();
  return { output: Object.fromEntries(keys.map(key => [key, key])), window: fields.has(windowResult) };
}
