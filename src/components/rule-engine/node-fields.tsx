import { fieldSources, knownFields, type UpstreamFields } from './upstream-fields';
import { events } from './event-names';
import { useContext, useRef, useState, type ReactNode } from 'react';
import { RowActions } from './row-actions';
import { Field, Help, Input, Choice as ProjectSelect } from '@/components/ota/shared';
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';

import type { Json, JsonObject } from '@/api/rule-engine/client';
import { isObject } from './graph';
import { ReadOnlyForm } from './form-mode';

type EditorProps = { value: JsonObject; change: (next: JsonObject) => void };
type Comparison = { symbol: string; label: string };
const ops: Record<string, Comparison> = {
  GE: { symbol: '≥', label: '大于等于' },
  GT: { symbol: '>', label: '大于' },
  LE: { symbol: '≤', label: '小于等于' },
  LT: { symbol: '<', label: '小于' },
  EQ: { symbol: '=', label: '等于' },
  NE: { symbol: '≠', label: '不等于' },
};
export function FieldValue({ label, value }: { label: string; value: ReactNode }) {
  return (
    <dl className="min-w-0 space-y-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="wrap-anywhere text-sm">{value || '未设置'}</dd>
    </dl>
  );
}

export function TextField({
  label,
  value,
  change,
  placeholder,
  numeric = false,
  min,
  required = true,
}: {
  label: string;
  value: Json | undefined;
  change: (v: string | number | null) => void;
  placeholder?: string;
  numeric?: boolean;
  min?: number;
  required?: boolean;
}) {
  if (useContext(ReadOnlyForm)) return <FieldValue label={label} value={String(value ?? '')} />;
  return (
    <Field title={label} required={required}>
      <Input
        aria-label={label}
        required={required}
        type={numeric ? 'number' : 'text'}
        placeholder={placeholder}
        min={min}
        step={numeric && min === undefined ? 'any' : undefined}
        value={typeof value === 'string' || typeof value === 'number' ? value : ''}
        onChange={(e) =>
          change(numeric ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)
        }
      />
    </Field>
  );
}
export function ListField({
  label,
  value,
  change,
  required = false,
}: {
  label: string;
  value: Json | undefined;
  change: (v: string[]) => void;
  required?: boolean;
}) {
  const [text, setText] = useState(() => (Array.isArray(value) ? value.join(', ') : ''));
  if (useContext(ReadOnlyForm)) return <FieldValue label={label} value={text} />;
  return (
    <Field title={label} required={required}>
      <Input
        aria-label={label}
        required={required}
        value={text}
        placeholder="多个值用逗号分隔"
        onChange={(e) => {
          setText(e.target.value);
          change([
            ...new Set(
              e.target.value
                .split(/[,，\n]/)
                .map((v) => v.trim())
                .filter(Boolean),
            ),
          ]);
        }}
      />
    </Field>
  );
}
export function Choice({
  disabledReasons,
  label,
  value,
  options,
  change,
}: {
  label: string;
  value: Json | undefined;
  options: Record<string, string>;
  disabledReasons?: Record<string, string>;
  change: (v: string) => void;
}) {
  if (useContext(ReadOnlyForm))
    return <FieldValue label={label} value={options[String(value)] ?? String(value ?? '')} />;
  return (
    <Field title={label}>
      <ProjectSelect
        label={label}
        value={String(value ?? '')}
        options={Object.entries(options).map(([value, label]) => {
          const reason = disabledReasons?.[value];
          return { value, label: reason ? label + '（' + reason + '）' : label, disabled: !!reason };
        })}
        onValueChange={change}
      />
    </Field>
  );
}
export function TriggerFields({
  value,
  change,
  onTypeChange,
}: EditorProps & { onTypeChange: (next: JsonObject) => void }) {
  const readOnly = useContext(ReadOnlyForm);
  const selected = Array.isArray(value.eventTypes) ? value.eventTypes : [];
  const eventNames = selected.map((key) => events[String(key)] ?? String(key)).join('、');
  return (
    <div className="rule-field-row">
      <Choice
        label="触发方式"
        value={value.type}
        options={{ DOMAIN_EVENT: '设备事件', MANUAL: '手动触发', SCHEDULE: '定时触发' }}
        change={(type) =>
          onTypeChange(
            type === 'DOMAIN_EVENT'
              ? { type, eventTypes: ['deviceMessage.propertyReport'], eventIdentifiers: [] }
              : type === 'MANUAL'
                ? { type, allowed: true }
                : { type, cron: '0 0 9 * * *', zoneId: 'Asia/Shanghai', misfirePolicy: 'SKIP' },
          )
        }
      />
      {value.type === 'DOMAIN_EVENT' && (
        <>
          {readOnly ? (
            <FieldValue label="订阅事件" value={eventNames} />
          ) : (
            <Field title="订阅事件" required>
              <Select
                multiple
                value={selected.filter((key): key is string => typeof key === 'string')}
                onValueChange={(eventTypes) => change({ ...value, eventTypes })}
              >
                <SelectTrigger aria-label="订阅事件" className="w-full min-w-0">
                  <SelectValue className="min-w-0">
                    <span className="truncate">{eventNames || '选择订阅事件'}</span>
                  </SelectValue>
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false} className="max-h-64 rounded-md!">
                  {Object.entries(events).map(([key, text]) => (
                    <SelectItem key={key} value={key}>
                      {text}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <ListField
            label="物模型事件标识（可选）"
            value={value.eventIdentifiers}
            change={(eventIdentifiers) => change({ ...value, eventIdentifiers })}
          />
          {Array.isArray(value.propertyNames) && (
            <ListField
              label="属性标识"
              value={value.propertyNames}
              change={(propertyNames) => change({ ...value, propertyNames })}
            />
          )}
        </>
      )}
      {value.type === 'MANUAL' &&
        (readOnly ? (
          <FieldValue label="允许手动执行" value={value.allowed ? '已开启' : '已关闭'} />
        ) : (
          <Field title="允许手动执行">
            <Label className="flex h-9 w-full cursor-pointer items-center justify-between gap-2 text-sm font-normal">
              <span>{value.allowed ? '已开启' : '已关闭'}</span>
              <Switch
                aria-label="允许手动执行"
                checked={value.allowed === true}
                onCheckedChange={(allowed) => change({ ...value, allowed })}
              />
            </Label>
          </Field>
        ))}
      {value.type === 'SCHEDULE' && (
        <>
          <TextField
            label="执行计划（六段 Cron）"
            value={value.cron}
            change={(cron) => change({ ...value, cron })}
          />
          <TextField
            label="时区"
            value={value.zoneId}
            change={(zoneId) => change({ ...value, zoneId })}
          />
          <Choice
            label="错过计划时"
            value={value.misfirePolicy}
            options={{ SKIP: '跳过', COALESCE: '合并执行一次' }}
            change={(misfirePolicy) => change({ ...value, misfirePolicy })}
          />
        </>
      )}
    </div>
  );
}
function OperatorLabel({ symbol, label }: Comparison) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <span
        aria-hidden="true"
        className="inline-grid size-5 shrink-0 place-items-center rounded bg-violet-100 font-mono text-sm font-semibold leading-none text-violet-800 dark:bg-violet-400/15 dark:text-violet-200"
      >
        {symbol}
      </span>
      <span className="truncate">{label}</span>
    </span>
  );
}

export function PredicateFields({ value, change }: EditorProps) {
  const readOnly = useContext(ReadOnlyForm);
  const { left, right } = value;
  if (
    !isObject(left) ||
    left.type !== 'field' ||
    !isObject(right) ||
    right.type !== 'constant' ||
    !isObject(right.value) ||
    !['text', 'number'].includes(String(right.value.type)) ||
    !Object.prototype.hasOwnProperty.call(ops, String(value.operator))
  )
    return <p className="text-sm text-muted-foreground">请切换到 JSON 查看完整表达式。</p>;
  const constant = right.value;
  const identityField = left.source === 'trigger' && (left.path === 'deviceId' || left.path === 'productId');
  const operator = String(value.operator);
  const selected = <OperatorLabel {...ops[operator]} />;
  return (
    <div className="rule-condition-row">
      {(left.source === 'sourceEvent' || identityField) && (
        <Choice label="比较来源" value={identityField ? String(left.path) : 'property'}
          options={{ property: '设备上报字段', deviceId: '上报设备 ID', productId: '上报产品 ID' }}
          change={(source) => {
            const identity = source !== 'property';
            change({
              ...value, operator: identity ? 'EQ' : 'GE',
              left: { type: 'field', source: identity ? 'trigger' : 'sourceEvent', path: identity ? source : 'temperature' },
              right: { type: 'constant', value: identity ? { type: 'text', value: '' } : { type: 'number', value: 80 } },
            });
          }}
        />
      )}
      {!identityField && <TextField
        label="比较字段"
        value={left.path}
        change={(path) => change({ ...value, left: { ...left, path } })}
      />}
      {readOnly ? (
        <FieldValue label="比较方式" value={selected} />
      ) : (
        <Field title="比较方式">
          <Select
            value={operator}
            onValueChange={(next) => {
              if (next) change({ ...value, operator: next });
            }}
          >
            <SelectTrigger aria-label="比较方式" className="w-full min-w-0">
              <SelectValue className="min-w-0">{selected}</SelectValue>
            </SelectTrigger>
            <SelectContent align="start" alignItemWithTrigger={false}>
              {Object.entries(constant.type === 'text' ? { EQ: ops.EQ, NE: ops.NE } : ops).map(([key, comparison]) => (
                <SelectItem key={key} value={key} label={comparison.label}>
                  <OperatorLabel {...comparison} />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
      <TextField
        numeric={constant.type === 'number'}
        label={constant.type === 'number' ? '阈值' : left.path === 'deviceId' ? '设备 ID' : left.path === 'productId' ? '产品 ID' : '比较值'}
        value={constant.value}
        change={(number) =>
          change({ ...value, right: { ...right, value: { ...constant, value: number } } })
        }
      />
    </div>
  );
}

export function DetectionBranch({
  branch,
  state,
  change,
}: {
  branch: 'assertion' | 'recovery';
  state: Json | undefined;
  change: (next: JsonObject) => void;
}) {
  const label = branch === 'assertion' ? '确认异常' : '确认恢复';
  if (!isObject(state) || state.stateType !== 'DURATION' || !isObject(state.predicate))
    return <p className="text-sm">{label}使用自定义配置，请在 JSON 中查看。</p>;
  return (
    <fieldset className="grid min-w-0 gap-3 border-t pt-3">
      <legend className="pr-2 text-sm font-medium">{label}</legend>
      <PredicateFields
        value={state.predicate}
        change={(predicate) => change({ ...state, predicate })}
      />
      <div className="rule-condition-row">
        {Object.entries({
          durationMs: '持续时间（毫秒）',
          requiredCount: '最少样本数',
          maxGapMs: '最大间隔（毫秒）',
        }).map(([key, title]) => (
          <TextField
            key={key}
            numeric
            min={1}
            label={title}
            value={state[key]}
            change={(v) => change({ ...state, [key]: v })}
          />
        ))}
      </div>
    </fieldset>
  );
}
function MappedField({ expression, outputs, change, blank }: {
  expression: JsonObject; outputs: UpstreamFields; change: (path: string | number | null) => void; blank: boolean;
}) {
  const options = knownFields(String(expression.source), outputs);
  const readOnly = useContext(ReadOnlyForm);
  if (!options) {
    const placeholder = expression.source === 'sourceEvent' ? '请输入上报字段路径' : '请重新选择取值来源';
    return <TextField label="来源字段" placeholder={placeholder} required={!blank} value={expression.path} change={change} />;
  }
  const path = String(expression.path ?? '');
  if (readOnly) return <FieldValue label="来源字段" value={options[path] ?? path} />;
  const choices = Object.entries(options).map(([value, label]) => ({ value, label }));
  const unavailable = path && !Object.prototype.hasOwnProperty.call(options, path);
  const hint = unavailable
    ? '已有映射「' + path + '」不在当前可选字段中，请核对字段或更换取值来源。'
    : !choices.length ? '请先配置对应的上游节点，或更换取值来源。' : '';
  return (
    <Field title="来源字段" required={!blank}>
      <div className="flex min-h-10 items-center">
        {choices.length ? (
          <div className="min-w-0 flex-1">
            <ProjectSelect label="来源字段" value={path || null} placeholder="请选择来源字段"
              options={choices} onValueChange={change} />
          </div>
        ) : (
          <span className="min-w-0 truncate pl-2.5 text-xs text-muted-foreground">{path || '暂无可用字段'}</span>
        )}
        {hint && <Help label="来源字段"><p className="wrap-anywhere">{hint}</p></Help>}
      </div>
    </Field>
  );
}

function emptyText(): JsonObject {
  return { type: 'constant', value: { type: 'text', value: '' } };
}

function MappingValue({
  expr,
  upstream,
  change,
  blank = false,
}: {
  expr: Json;
  upstream: UpstreamFields;
  change: (next: Json) => void;
  blank?: boolean;
}) {
  const readOnly = useContext(ReadOnlyForm);
  const constant =
    isObject(expr) && expr.type === 'constant' && isObject(expr.value) ? expr.value : null;
  return (
    <>
      <Choice
        label="取值来源"
        disabledReasons={{
          output: Object.keys(upstream.output).length ? '' : '暂无上游输出',
          window: upstream.window ? '' : '暂无上游窗口',
        }}
        value={
          constant ? 'constant' : isObject(expr) && expr.type === 'field' ? expr.source : 'custom'
        }
        options={{
          ...(!constant && !(isObject(expr) && expr.type === 'field')
            ? { custom: '自定义表达式' }
            : {}),
          constant: '填写固定值',
          ...fieldSources,
        }}
        change={(source) =>
          change(source === 'constant' ? emptyText() : { type: 'field', source, path: '' })
        }
      />
      {isObject(expr) && expr.type === 'field' ? (
        <>
          {!readOnly && (
            <Field title="值类型">
              <span className="flex min-h-10 items-center px-2.5 text-xs text-muted-foreground">跟随来源</span>
            </Field>
          )}
          <MappedField blank={blank} expression={expr} outputs={upstream}
            change={(path) => change({ ...expr, path })} />
        </>
      ) : constant &&
        isObject(expr) &&
        (constant.type === 'text' ||
          constant.type === 'number' ||
          constant.type === 'boolean') ? (
        <>
          <Choice
            label="值类型"
            value={constant.type}
            options={{ text: '文本', number: '数值', boolean: '布尔值' }}
            change={(type) =>
              change({
                ...expr,
                value: { type, value: type === 'number' ? null : type === 'boolean' ? false : '' },
              })
            }
          />
          {constant.type === 'boolean' ? (
            <Choice
              label="发送的值"
              value={String(constant.value)}
              options={{ true: '真', false: '假' }}
              change={(v) => change({ ...expr, value: { ...constant, value: v === 'true' } })}
            />
          ) : (
            <TextField
              label="发送的值"
              required={!blank}
              placeholder={constant.type === 'number' ? '请输入数值' : '请输入文本'}
              value={constant.value}
              numeric={constant.type === 'number'}
              change={(v) => change({ ...expr, value: { ...constant, value: v } })}
            />
          )}
        </>
      ) : (
        <span className="text-sm">请切换到 JSON 查看完整表达式。</span>
      )}
    </>
  );
}

type MappingRow = { id: number; name: string; expr: Json };

function isBlankRow({ name, expr }: MappingRow) {
  if (isObject(expr) && expr.type === 'field') return !name.trim() && !String(expr.path ?? '').trim();
  return (
    !name.trim() &&
    isObject(expr) &&
    expr.type === 'constant' &&
    isObject(expr.value) &&
    (expr.value.value === '' || expr.value.value == null)
  );
}

export function MappingFields({
  value,
  change,
  parameterLabel,
  upstream,
  headers,
}: EditorProps & {
  parameterLabel: string;
  upstream: UpstreamFields;
  headers: boolean;
}) {
  const readOnly = useContext(ReadOnlyForm);
  // Keep row identity independent of the editable name, including incomplete and duplicate keys.
  const [rows, setRows] = useState<MappingRow[]>(() => {
    const entries = Object.entries(value).map(([name, expr], id) => ({ id, name, expr }));
    return entries.length ? entries : [{ id: 0, name: '', expr: emptyText() }];
  });
  const label = parameterLabel + '名';
  const normalize = (name: string) => (headers ? name.trim().toLowerCase() : name.trim());
  const names = new Set<string>();

  const nextId = useRef(rows.length);
  const [insertedId, setInsertedId] = useState<number>();

  function insert(index: number) {
    const id = nextId.current++;
    const next = [...rows];
    next.splice(index + 1, 0, { id, name: '', expr: emptyText() });
    setInsertedId(id);
    setRows(next);
  }

  function update(row: MappingRow, patch?: Partial<Pick<MappingRow, 'name' | 'expr'>>) {
    const next = patch
      ? rows.map((item) => (item === row ? { ...row, ...patch } : item))
      : rows.filter((item) => item !== row);
    if (!next.length) next.push({ id: nextId.current++, name: '', expr: emptyText() });
    setRows(next);
    change(
      Object.fromEntries(
        next.filter((item) => item.name.trim()).map((item) => [item.name.trim(), item.expr]),
      ),
    );
  }

  if (readOnly) {
    const entries = Object.entries(value);
    if (!entries.length) return <p className="text-sm text-muted-foreground">无{parameterLabel}</p>;
    return (
      <div className="grid gap-3">
        {entries.map(([name, expr]) => (
          <div key={name} className="rule-field-row min-w-0 border-b pb-3">
            <FieldValue label={label} value={name} />
            <MappingValue expr={expr} upstream={upstream} change={() => {}} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="rule-http-params min-w-0 overflow-clip rounded-lg border">
      <div className="rule-http-head sticky top-0 z-10 bg-muted text-xs font-medium text-muted-foreground" aria-hidden="true">
        <span>{label}</span><span>取值来源</span><span>值类型</span><span>值 / 来源字段</span>
        <span className="text-center">操作</span>
      </div>
      {rows.map((row, index) => {
        const blank = isBlankRow(row);
        const name = normalize(row.name);
        const error = blank ? '' : !name ? '请填写' + label : names.has(name) ? label + '重复' : '';
        if (name) names.add(name);
        return (
          <fieldset key={row.id} aria-label={parameterLabel + ' ' + (index + 1)}
            className="group flex min-w-0 items-start border-t focus-within:bg-muted/30 hover:bg-muted/30">
            <div className="rule-http-cells min-w-0 flex-1">
              <Field title={label} required={!blank}>
                <Input
                  aria-label={label}
                  autoFocus={row.id === insertedId}
                  placeholder={label}
                  value={row.name}
                  required={!blank}
                  ref={(input) => {
                    input?.setCustomValidity(error);
                  }}
                  data-mapping-error={error || undefined}
                  aria-invalid={!!error}
                  onChange={(e) => update(row, { name: e.target.value })}
                />
              </Field>
              <MappingValue
                blank={blank}
                expr={row.expr}
                upstream={upstream}
                change={(expr) => update(row, { expr })}
              />
            </div>
            <RowActions label={parameterLabel} index={index} name={row.name}
              onInsert={() => insert(index)}
              onRemove={rows.length > 1 || !blank ? () => update(row) : undefined} />
          </fieldset>
        );
      })}
    </div>
  );
}
