import type { JsonObject, Rule } from '@/api/rule-engine/client';
import { isObject } from './graph';
import { readTimeline } from './simulation-timeline';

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
  const identifier = firstString(trigger.eventIdentifiers);
  const timeline = readTimeline({
    deviceId: device, ...(product && { productId: product }), startTime: time, endTime: time,
    samples: [{ time, event: { eventType: event, ...(identifier && { eventIdentifier: identifier }) },
      values: field ? { [field]: { type: 'number', value: 0 } } : {} }],
  });
  return { advanced: event !== 'deviceMessage.propertyReport', field, device, product, timeline, raw: null as string | null, value: '', type: 'number' };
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
