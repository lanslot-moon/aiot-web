import { useState } from 'react';
import { Play } from 'lucide-react';
import type { JsonObject } from '@/api/rule-engine/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { propertyReport, type Sample } from './simulation-sample';
import { parseObject } from './graph';

export function SimulationForm({ sample, onChange, onRun, busy, dirty, validating }: {
  sample: Sample; onChange: (sample: Sample) => void; onRun: (input: JsonObject) => void;
  busy: boolean; dirty: boolean; validating: boolean;
}) {
  const [error, setError] = useState('');
  const update = (patch: Partial<Sample>) => { setError(''); onChange({ ...sample, ...patch }); };
  return (
    <form className="grid gap-5" onSubmit={event => {
      event.preventDefault();
      if (!sample.advanced && (!sample.field.trim() || !sample.device.trim())) {
        setError('请填写设备 ID 和属性标识。');
        return;
      }
      try {
        const input = sample.advanced ? parseObject(sample.raw) : propertyReport(sample);
        if (!Array.isArray(input.samples)) throw new Error();
        setError('');
        onRun(input);
      } catch {
        setError('请检查时间线 JSON，样本列表应放在 samples 数组中。');
      }
    }}>
      <fieldset disabled={busy} className="grid min-w-0 gap-4">
        <legend className="mb-3 text-sm font-medium">测试方式</legend>
        <div className="inline-flex w-fit gap-1 rounded-md bg-muted p-1" role="group" aria-label="测试方式">
          {([false, true] as const).map(advanced => (
            <Button type="button" key={String(advanced)} size="sm" variant={sample.advanced === advanced ? 'outline' : 'ghost'}
              aria-pressed={sample.advanced === advanced} onClick={() => update({ advanced })}>
              {advanced ? '自定义时间线' : '单次属性上报'}
            </Button>
          ))}
        </div>
        {sample.advanced ? (
          <label className="grid gap-2 text-sm">样本时间线（JSON）
            <span className="text-xs text-muted-foreground">可模拟多次上报、设备事件和等待超时。</span>
            <Textarea required value={sample.raw} className="min-h-56 font-mono text-xs" onChange={e => update({ raw: e.target.value })} />
          </label>
        ) : (
          <>
            <div className="grid gap-3 rounded-lg border p-4">
              <h3 className="text-sm font-medium">模拟上报的设备</h3>
              <label className="grid gap-1 text-xs">设备 ID<Input required value={sample.device} onChange={e => update({ device: e.target.value })} /></label>
              <label className="grid gap-1 text-xs">产品 ID（选填）<Input value={sample.product} onChange={e => update({ product: e.target.value })} /></label>
            </div>
            <div className="grid gap-3 rounded-lg border p-4">
              <h3 className="text-sm font-medium">上报一个属性值</h3>
              <label className="grid gap-1 text-xs">属性标识<Input required placeholder="例如 temperature" value={sample.field} onChange={e => update({ field: e.target.value })} /></label>
              <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3">
                <label className="grid gap-1 text-xs">数据类型
                  <select className="rounded-md border bg-background px-2" value={sample.type} onChange={e => update({ type: e.target.value, value: e.target.value === 'boolean' ? 'true' : '' })}>
                    <option value="number">数值</option><option value="text">文本</option><option value="boolean">布尔值</option>
                  </select>
                </label>
                <label className="grid gap-1 text-xs">上报值
                  {sample.type === 'boolean' ? <select className="h-8 rounded-md border bg-background px-2" value={sample.value} onChange={e => update({ value: e.target.value })}><option>true</option><option>false</option></select>
                  : <Input required type={sample.type === 'number' ? 'number' : 'text'} step="any" placeholder="输入测试值" value={sample.value} onChange={e => update({ value: e.target.value })} />}
                </label>
              </div>
            </div>
          </>
        )}
      </fieldset>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={dirty || busy} className="justify-self-end"><Play />{validating ? '正在校验草稿…' : busy ? '正在试算…' : '运行试算'}</Button>
    </form>
  );
}
