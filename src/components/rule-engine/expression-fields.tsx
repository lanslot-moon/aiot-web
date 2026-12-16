import { useContext } from 'react';
import { RowActions } from './row-actions';
import { useBindingRows } from './use-binding-rows';
import type { JsonObject } from '@/api/rule-engine/client';
import { GatewayDataTable } from '@/components/tables/data-table/DataTable';
import { Choice as FieldSelect, Field, Help, Input } from '@/components/ota/shared';
import { Textarea } from '@/components/ui/textarea';
import { ReadOnlyForm } from './form-mode';
import { isObject } from './graph';
import { Choice } from './node-fields';

type Binding = { id: number; name: string; path: string; required: boolean };

export function ExpressionFields({ condition, change }: {
  condition: JsonObject;
  change: (next: JsonObject) => void;
}) {
  const readOnly = useContext(ReadOnlyForm);
  const expression = String(condition.expression ?? '');
  const isBlank = (row: Binding) => !row.name.trim() && !row.path.trim();
  const { rows, addedId, errors, edit, actions } = useBindingRows<Binding>(
    () => Object.entries(isObject(condition.bindings) ? condition.bindings : {}).map(([name, binding], id) => ({
      id, name,
      path: isObject(binding) ? String(binding.path ?? '') : '',
      required: isObject(binding) && binding.required === true,
    })),
    id => ({ id, name: '', path: '', required: true }),
    isBlank, readOnly,
    next => change({ ...condition, bindings: Object.fromEntries(next.map(({ name, path, required }) => [
      name.trim(), { path: path.trim(), required },
    ])) }),
  );

  return (
    <>
      <Field
        title="QLExpress 表达式"
        required={!readOnly}
        help={readOnly ? undefined : '仅支持单个布尔表达式，可使用算术、比较和逻辑运算。请在下方绑定变量，不能直接访问对象或调用函数。'}
      >
        <Textarea
          aria-label="QLExpress 表达式"
          className="min-h-24 font-mono text-sm"
          readOnly={readOnly}
          required={!readOnly}
          maxLength={4096}
          spellCheck={false}
          placeholder="temp >= 80 && humidity < 60"
          value={expression}
          onChange={e => change({ ...condition, expression: e.target.value })}
        />
      </Field>
      <section className="grid min-w-0 grid-cols-1 gap-3 border-t pt-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1">
            <h4 className="text-sm font-medium">变量绑定</h4>
            {!readOnly && (
              <Help label="变量绑定">
                <p>最多绑定 64 个变量。路径取自本次设备上报。例如将 temp 绑定到 sensor.temperature。</p>
              </Help>
            )}
          </div>
        </div>
        <div className="rule-bindings min-w-0 overflow-hidden rounded-lg border">
          <GatewayDataTable<Binding>
            embedded
            rows={rows}
            getRowId={row => String(row.id)}
            emptyMessage="暂无绑定变量"
            columns={[
              {
                label: '变量名',
                render: row => readOnly ? row.name : (
                  <Input aria-label="变量名" required={!isBlank(row)} placeholder="temp" value={row.name} autoFocus={row.id === addedId}
                    data-mapping-error={errors.get(row.id)}
                    ref={input => { input?.setCustomValidity(errors.get(row.id) ?? ''); }}
                    onChange={e => edit(row, { name: e.target.value })} />
                ),
              },
              {
                label: '上报字段路径',
                render: row => readOnly ? row.path : (
                  <Input aria-label="上报字段路径" required={!isBlank(row)} placeholder="sensor.temperature"
                    value={row.path} onChange={e => edit(row, { path: e.target.value })} />
                ),
              },
              {
                label: '字段要求',
                render: row => readOnly ? (row.required ? '必填' : '可选') : (
                  <FieldSelect label="字段要求" value={String(row.required)}
                    options={[{ value: 'true', label: '必填' }, { value: 'false', label: '可选' }]}
                    onValueChange={value => edit(row, { required: value === 'true' })} />
                ),
              },
              ...readOnly ? [] : [{
                label: '操作',
                render: (row: Binding) => (
                  <RowActions label="变量" {...actions(row)} atLimit={rows.length >= 64} />
                ),
              }],
            ]}
          />
        </div>
      </section>
      <Choice label="必填字段缺失时" value={condition.missingFieldPolicy}
        options={{ SKIP: '跳过本次判断', ERROR: '报错' }}
        change={missingFieldPolicy => change({ ...condition, missingFieldPolicy })} />
    </>
  );
}
