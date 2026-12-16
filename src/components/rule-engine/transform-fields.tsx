import { useContext } from 'react';
import { RowActions } from './row-actions';
import { useBindingRows } from './use-binding-rows';
import type { Json, JsonObject } from '@/api/rule-engine/client';
import { Choice, Input } from '@/components/ota/shared';
import { GatewayDataTable } from '@/components/tables/data-table/DataTable';
import { ReadOnlyForm } from './form-mode';
import { isObject } from './graph';

type Row = { id: number; name: string; expr: Json };
const types = [{ value: 'text', label: '文本' }, { value: 'number', label: '数值' }];

function constant({ expr }: Row) {
  if (isObject(expr) && expr.type === 'constant' && isObject(expr.value) &&
    (expr.value.type === 'text' || expr.value.type === 'number')) return expr.value;
}

export function TransformFields({ value, change }: {
  value: JsonObject;
  change: (next: JsonObject) => void;
}) {
  const readOnly = useContext(ReadOnlyForm);
  const isBlank = (row: Row) => {
    const data = constant(row);
    return !row.name.trim() && !!data && (data.value === '' || data.value == null);
  };
  const { rows, addedId, errors, edit, actions } = useBindingRows<Row>(
    () => Object.entries(value).map(([name, expr], id) => ({ id, name, expr })),
    id => ({ id, name: '', expr: { type: 'constant', value: { type: 'text', value: '' } } }),
    isBlank, readOnly,
    next => change(Object.fromEntries(next.map(row => [row.name.trim(), row.expr]))),
  );

  return (
    <section className="grid min-w-0 grid-cols-1 gap-2">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-medium">输出字段</h4>
      </div>
      <div className="rule-bindings rule-transform-fields min-w-0 overflow-hidden rounded-lg border">
        <GatewayDataTable<Row> embedded rows={rows} getRowId={row => String(row.id)} emptyMessage="暂无输出字段"
          columns={[
            {
              label: '字段名称',
              render: row => readOnly ? row.name : (
                <Input aria-label="字段名称" placeholder="字段名称" required={!isBlank(row)} autoFocus={row.id === addedId}
                  value={row.name} onChange={e => edit(row, { name: e.target.value })}
                  data-mapping-error={errors.get(row.id)}
                  ref={input => { input?.setCustomValidity(errors.get(row.id) ?? ''); }} />
              ),
            },
            {
              label: '值类型',
              render: row => {
                const type = constant(row)?.type;
                if (!type) return '表达式';
                if (readOnly) return type === 'number' ? '数值' : '文本';
                return <Choice label="值类型" options={types} value={String(type)}
                  onValueChange={type => edit(row, {
                    expr: { type: 'constant', value: { type, value: type === 'number' ? null : '' } },
                  })} />;
              },
            },
            {
              label: '写入值',
              render: row => {
                const data = constant(row);
                if (!data || !isObject(row.expr)) return '请切换到 JSON 查看表达式';
                if (readOnly) return String(data.value ?? '');
                const expr = row.expr;
                const numeric = data.type === 'number';
                return <Input aria-label="写入值" placeholder="写入值" required={!isBlank(row)} value={String(data.value ?? '')}
                  type={numeric ? 'number' : 'text'} step={numeric ? 'any' : undefined}
                  onChange={e => edit(row, { expr: { ...expr, value: {
                    ...data, value: numeric ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value,
                  } } })} />;
              },
            },
            ...readOnly ? [] : [{
              label: '操作',
              render: (row: Row) => (
                <RowActions label="字段" {...actions(row)} />
              ),
            }],
          ]} />
      </div>
    </section>
  );
}
