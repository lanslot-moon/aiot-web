import type { JsonObject, Rule } from '@/api/rule-engine/client';
import { isObject } from './graph';

function firstString(values: unknown) {
  return Array.isArray(values) && typeof values[0] === 'string' ? values[0] : '';
}

export function initialSample(rule: Rule) {
  const config = rule.definition.nodes.find(node => node.nodeId === rule.definition.entryNodeId)?.config;
  const trigger = isObject(config?.trigger) ? config.trigger : {};
  const scope = rule.definition.settings.scope;
  const event = firstString(trigger.eventTypes) || 'deviceMessage.propertyReport';
  const field = firstString(trigger.propertyNames);
  const device = (isObject(scope) && firstString(scope.deviceIds)) || 'test-device';
  const product = isObject(scope) ? firstString(scope.productIds) : '';
  const time = Date.now();
  const raw = JSON.stringify({
    deviceId: device, productId: product || undefined, startTime: time, endTime: time,
    samples: [{ time, event: { eventType: event, eventIdentifier: firstString(trigger.eventIdentifiers) || undefined },
      values: field ? { [field]: { type: 'number', value: 0 } } : {} }],
  }, null, 2);
  return { advanced: event !== 'deviceMessage.propertyReport', field, device, product, raw, value: '', type: 'number' };
}

export type Sample = ReturnType<typeof initialSample>;

export function propertyReport(sample: Sample): JsonObject {
  const time = Date.now();
  const value = sample.type === 'number' ? Number(sample.value)
    : sample.type === 'boolean' ? sample.value === 'true' : sample.value;
  return {
    deviceId: sample.device.trim(), ...(sample.product.trim() && { productId: sample.product.trim() }),
    startTime: time, endTime: time,
    samples: [{ time, event: { eventType: 'deviceMessage.propertyReport' },
      values: { [sample.field.trim()]: { type: sample.type, value } } }],
  };
}
