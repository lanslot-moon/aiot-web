import type { Json, JsonObject } from '@/api/rule-engine/client';
import { isObject } from './graph';

// Keys belong to the editor only; samples and fields can be removed independently.
let nextKey = 0;
export const timelineKey = () => ++nextKey;

export type TimelineField = { key: number; name: string; value: JsonObject; input: string };
export type TimelineRow = {
  key: number; offset: string; source: JsonObject; fields: TimelineField[];
};
export type Timeline = {
  source: JsonObject; start: number; wait: string; rows: TimelineRow[];
};

function timestamp(value: Json): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error('时间线的开始、结束和样本时间必须是非负的毫秒时间戳。');
  }
  return value;
}

export function readTimeline(source: JsonObject): Timeline {
  const start = timestamp(source.startTime);
  const end = timestamp(source.endTime);
  if (!Array.isArray(source.samples)) throw new Error('时间线缺少 samples 数组。');
  let last = start;
  const rows = source.samples.map((item, index) => {
    if (!isObject(item) || !isObject(item.values) || (item.event != null && !isObject(item.event))) {
      throw new Error(`样本 ${index + 1} 的事件或字段格式无效。`);
    }
    const time = timestamp(item.time);
    if (time < last) throw new Error(`样本 ${index + 1} 的时间早于起点或上一条样本。`);
    last = time;
    const fields = Object.entries(item.values).map(([name, value]) => {
      if (!isObject(value) || typeof value.type !== 'string') throw new Error(`字段 ${name} 缺少值类型。`);
      return { key: timelineKey(), name, value, input: String(value.value ?? '') };
    });
    return { key: timelineKey(), source: item, offset: String((time - start) / 1000), fields };
  });
  if (end < last) throw new Error('结束时间早于起点或最后一条样本。');
  return { source, start, rows, wait: String((end - last) / 1000) };
}

function milliseconds(seconds: string, label: string) {
  const value = Math.round(Number(seconds) * 1000);
  if (!seconds.trim() || !Number.isSafeInteger(value) || value < 0 || value / 1000 !== Number(seconds)) {
    throw new Error(`${label}请输入非负秒数，最多保留三位小数。`);
  }
  return value;
}

export function writeTimeline(timeline: Timeline): JsonObject {
  let last = timeline.start;
  const samples = timeline.rows.map((row, index) => {
    const label = `样本 ${index + 1}`;
    const time = timeline.start + milliseconds(row.offset, label + '的上报时间');
    if (!Number.isSafeInteger(time) || time < last) throw new Error(label + '的上报时间无效，请按先后顺序填写。');
    last = time;
    const values: JsonObject = Object.create(null);
    for (const field of row.fields) {
      const name = field.name;
      if (!name.trim() || name in values) throw new Error(label + '的字段标识不能为空或重复。');
      const { type } = field.value;
      if (type === 'number' && (!field.input.trim() || !Number.isFinite(Number(field.input)))) {
        throw new Error(`${label} 的 ${name} 需要填写有效数值。`);
      }
      if (type === 'number') values[name] = { ...field.value, value: Number(field.input) };
      else if (type === 'text') values[name] = { ...field.value, value: field.input };
      else if (type === 'boolean') values[name] = { ...field.value, value: field.input === 'true' };
      else values[name] = field.value;
    }
    return { ...row.source, time, values };
  });
  const endTime = last + milliseconds(timeline.wait, '末次上报后的等待时间');
  if (!Number.isSafeInteger(endTime)) throw new Error('结束时间超出有效范围。');
  return { ...timeline.source, startTime: timeline.start, endTime, samples };
}
