import type { Definition } from '@/api/rule-engine/client';
import { isObject } from './graph';

// 只沿入口可达的连线传播字段。合流后取交集，避免某条分支生成的参数在另一条路径上缺失。
export function upstreamOutputFields(definition: Definition, targetId: string): string[] {
  const parents = new Map<string, string[]>();
  for (const edge of definition.relations) {
    const ids = parents.get(edge.toNodeId) ?? [];
    ids.push(edge.fromNodeId);
    parents.set(edge.toNodeId, ids);
  }
  const nodes = new Map(definition.nodes.map((node) => [node.nodeId, node]));
  const outputs = new Map<string, Set<string> | null>();
  function before(id: string): Set<string> | null {
    if (id === definition.entryNodeId) return new Set();
    const inputs = (parents.get(id) ?? []).map(after).filter((v): v is Set<string> => v !== null);
    if (!inputs.length) return null;
    return new Set([...inputs[0]].filter((key) => inputs.every((fields) => fields.has(key))));
  }
  function after(id: string): Set<string> | null {
    if (outputs.has(id)) return outputs.get(id) ?? null;
    outputs.set(id, null);
    const fields = before(id);
    const transform = nodes.get(id)?.config.transform;
    if (fields && isObject(transform)) {
      if (transform.type === 'mapping' && isObject(transform.mappings))
        Object.keys(transform.mappings).forEach((key) => fields.add(key));
      if (transform.type === 'remove' && Array.isArray(transform.fields))
        transform.fields.forEach((key) => fields.delete(String(key)));
    }
    outputs.set(id, fields);
    return fields;
  }
  return [...(before(targetId) ?? [])].sort();
}
