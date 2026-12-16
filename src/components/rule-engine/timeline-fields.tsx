import { RowActions } from './row-actions';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { events } from './event-names';
import { isObject } from './graph';
import { timelineKey, type Timeline, type TimelineField, type TimelineRow } from './simulation-timeline';

const selectClass = 'h-9 min-w-0 rounded-md border bg-background px-2 text-sm';
const fieldLabel = 'grid min-w-0 gap-1 text-xs text-muted-foreground';
const types: Record<string, string> = { number: '数值', text: '文本', boolean: '布尔值' };

function newField(): TimelineField {
  return { key: timelineKey(), name: '', input: '', value: { type: 'number' } };
}

export function TimelineFields({ timeline, change }: { timeline: Timeline; change: (next: Timeline) => void }) {
  const { rows, source } = timeline;
  function updateRow(key: number, patch: Partial<TimelineRow>) {
    change({ ...timeline, rows: rows.map(row => row.key === key ? { ...row, ...patch } : row) });
  }
  function insertSample(index: number) {
    const previous = rows[index];
    const following = rows[index + 1];
    const start = previous ? Math.round(Number(previous.offset) * 1000) : 0;
    const interval = following ? Math.floor((Math.round(Number(following.offset) * 1000) - start) / 2) : 30000;
    const row = {
      key: timelineKey(),
      source: previous?.source ?? { event: { eventType: 'deviceMessage.propertyReport' } },
      offset: previous ? String((start + interval) / 1000) : '0',
      fields: previous ? previous.fields.map(field => ({ ...field, key: timelineKey() })) : [newField()],
    };
    const next = [...rows];
    next.splice(index + 1, 0, row);
    change({ ...timeline, rows: next });
  }
  return (
    <div className="grid min-w-0 gap-4">
      <div className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2">
        <label className={fieldLabel}>设备 ID<Input value={String(source.deviceId ?? '')}
          onChange={e => change({ ...timeline, source: { ...source, deviceId: e.target.value } })} /></label>
        <label className={fieldLabel}>产品 ID（选填）<Input value={String(source.productId ?? '')}
          onChange={e => change({ ...timeline, source: { ...source, productId: e.target.value } })} /></label>
      </div>
      {rows.map((row, index) => {
        const event = isObject(row.source.event) ? row.source.event : {};
        const eventType = String(event.eventType ?? '');
        const sessionEvent = eventType === 'deviceConnection.online' || eventType === 'deviceConnection.offline';
        function changeField(key: number, patch: Partial<TimelineField>) {
          updateRow(row.key, { fields: row.fields.map(field => field.key === key ? { ...field, ...patch } : field) });
        }
        return (
          <section key={row.key} aria-label={`样本 ${index + 1}`} className="grid gap-3 rounded-lg border p-4">
            <header className="flex items-center justify-between">
              <h4 className="text-sm font-medium">样本 {index + 1}</h4>
              <RowActions label="样本" index={index} atLimit={rows.length >= 256}
                onInsert={() => insertSample(index)}
                onRemove={() => change({ ...timeline, rows: rows.filter(item => item.key !== row.key) })} />
            </header>
            <div className="grid grid-cols-2 gap-3">
              <label className={fieldLabel}>第几秒上报<Input required type="number" min="0" step="0.001" value={row.offset}
                onChange={e => updateRow(row.key, { offset: e.target.value })} /></label>
              <label className={fieldLabel}>事件类型<select className={selectClass} value={eventType}
                onChange={e => updateRow(row.key, { source: { ...row.source, event: { ...event, eventType: e.target.value } } })}>
                {!Object.prototype.hasOwnProperty.call(events, eventType) && <option value={eventType}>{eventType || '未指定'}</option>}
                {Object.entries(events).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select></label>
            </div>
            {(eventType === 'deviceMessage.eventReport' || event.eventIdentifier != null) &&
              <label className={fieldLabel}>事件标识<Input value={String(event.eventIdentifier ?? '')}
                onChange={e => updateRow(row.key, { source: { ...row.source, event: { ...event, eventIdentifier: e.target.value } } })} /></label>}
            {sessionEvent && <div className="grid gap-3 sm:grid-cols-2">
              <label className={fieldLabel}>会话编号<Input required value={String(event.connectionId ?? '')}
                onChange={e => updateRow(row.key, { source: { ...row.source, event: { ...event, connectionId: e.target.value } } })} /></label>
              <label className={fieldLabel}>会话建立时间（距起点秒数）<Input type="number" step="0.001" required
                value={typeof event.connectedTime === 'number' ? (event.connectedTime - timeline.start) / 1000 : ''}
                onChange={e => updateRow(row.key, { source: { ...row.source, event: { ...event, connectedTime: e.target.value === '' ? null : timeline.start + Math.round(Number(e.target.value) * 1000) } } })} /></label>
            </div>}
            {row.fields.map((field, fieldIndex) => {
              const type = String(field.value.type);
              const simple = Object.prototype.hasOwnProperty.call(types, type);
              return <div className="grid grid-cols-[minmax(0,1fr)_6rem_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)_auto]" key={field.key}>
                <label className={fieldLabel}>字段标识<Input required placeholder="temperature" value={field.name}
                  onChange={e => changeField(field.key, { name: e.target.value })} /></label>
                <label className={fieldLabel}>数据类型<select className={selectClass} value={type}
                  onChange={e => changeField(field.key, { value: { type: e.target.value }, input: e.target.value === 'boolean' ? 'true' : '' })}>
                  {!simple && <option value={type}>{type}</option>}
                  {Object.entries(types).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select></label>
                <label className={cn(fieldLabel, 'col-span-full row-start-2 sm:col-span-1 sm:row-auto')}>上报值
                  {type === 'boolean' ? <select className={selectClass} value={field.input} onChange={e => changeField(field.key, { input: e.target.value })}>
                    <option value="true">真</option><option value="false">假</option>
                  </select> : <Input required={type === 'number'} type={type === 'number' ? 'number' : 'text'} step="any"
                    value={simple ? field.input : '在 JSON 中编辑'} readOnly={!simple} onChange={e => changeField(field.key, { input: e.target.value })} />}
                </label>
                <div className="col-start-3 row-start-1 sm:col-auto sm:row-auto">
                  <RowActions label="字段" index={fieldIndex} atLimit={row.fields.length >= 256}
                    onInsert={() => {
                      const fields = [...row.fields];
                      fields.splice(fieldIndex + 1, 0, newField());
                      updateRow(row.key, { fields });
                    }}
                    onRemove={() => updateRow(row.key, { fields: row.fields.filter(item => item.key !== field.key) })} />
                </div>
              </div>;
            })}
            {!row.fields.length && <div className="flex items-center justify-between text-xs text-muted-foreground">
              暂无上报字段
              <RowActions label="字段" index={-1} onInsert={() => updateRow(row.key, { fields: [newField()] })} />
            </div>}
          </section>
        );
      })}
      {!rows.length && <div className="flex items-center justify-between text-xs text-muted-foreground">
        暂无样本
        <RowActions label="样本" index={-1} onInsert={() => insertSample(-1)} />
      </div>}
      <label className={fieldLabel}>{rows.length ? '最后一次上报后继续等待（秒）' : '无上报时的等待时间（秒）'}
        <Input required type="number" min="0" step="0.001" value={timeline.wait} onChange={e => change({ ...timeline, wait: e.target.value })} />
      </label>
    </div>
  );
}
