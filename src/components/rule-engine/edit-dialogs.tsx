import type { UpstreamFields } from './upstream-fields';
import { useId, useRef, useState, type ReactNode } from 'react';
import { Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbSeparator } from '@/components/ui/breadcrumb';
import { Braces, List, Settings2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ota/shared';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { ScopePicker } from './scope-picker';
import { ActionFields } from './action-fields';
import { ExpressionFields } from './expression-fields';
import { TransformFields } from './transform-fields';
import { validateAction } from './action-config';
import { ReadOnlyForm } from './form-mode';
import type { Draft, JsonObject, NodeConfig } from '@/api/rule-engine/client';
import { durationConfig, editorKind, nodeIcons, isObject, kinds, newConfig, parseObject, type FlowNode } from './graph';
import {
  Choice,
  FieldValue,
  DetectionBranch,
  PredicateFields,
  TextField,
  TriggerFields,
} from './node-fields';

function ConfigDialog({
  title,
  initial,
  children,
  fields,
  onApply,
  onClose,
  node,
  wizard,
}: {
  title: string;
  initial: JsonObject;
  children: ReactNode;
  fields: (
    config: JsonObject,
    change: (value: JsonObject) => void,
    nameField: ReactNode,
  ) => ReactNode;
  onApply?: (config: JsonObject) => void;
  node?: FlowNode;
  wizard?: { step: number; labels: readonly string[]; next: () => void; back: () => void };
  onClose: () => void;
}) {
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const kind = node && editorKind(node.data.config);
  const Icon = kind ? nodeIcons[kind] : Settings2;
  function checkNodeType(config: JsonObject) {
    if (!node) return;
    const original = node.data.config;
    const actionTypeChanged = original.kind === 'ACTION' && (
      !isObject(config.action) || !isObject(original.action) || config.action.type !== original.action.type
    );
    if (config.kind !== original.kind || actionTypeChanged) {
      throw new Error('请保留当前节点类型。如需其他类型，请从节点库添加。');
    }
  }
  const [config, setConfig] = useState(initial);
  const [source, setSource] = useState<string | null>(null);
  const [error, setError] = useState('');
  const steps = source === null ? wizard : undefined;
  const hasNext = steps && steps.step < steps.labels.length - 1;
  function switchMode(mode: unknown) {
    if (mode === (source === null ? 'form' : 'json')) return;
    try {
      if (source === null) {
        const invalid = formRef.current?.querySelector<HTMLInputElement>('[data-mapping-error]');
        if (invalid) {
          invalid.reportValidity();
          return;
        }
        setSource(JSON.stringify(config, null, 2));
      } else {
        const parsed = parseObject(source);
        checkNodeType(parsed);
        setConfig(parsed);
        setSource(null);
      }
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : '配置格式无效');
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="rule-dialog flex! max-w-none! gap-0! rounded-xl! p-0!"
        data-settings={wizard ? true : undefined}
        data-scope-step={steps?.step === 1 || undefined}
        data-kind={kind}
        data-mode={onApply ? 'edit' : 'view'}
      >
        <header className="rule-dialog-header">
          <span className="rule-dialog-icon">
            <Icon size={19} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <DialogTitle className="text-base! font-semibold!">{title}</DialogTitle>
            {steps && (
              <Breadcrumb aria-label="规则设置步骤" className="mt-1">
                <BreadcrumbList className="text-xs">
                  <BreadcrumbItem aria-current={steps.step === 0 ? 'step' : undefined} className="aria-current:font-medium aria-current:text-foreground">
                    {steps.labels[0]}
                  </BreadcrumbItem>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem aria-current={steps.step === 1 ? 'step' : undefined} className="aria-current:font-medium aria-current:text-foreground">
                    {steps.labels[1]}
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>
            )}
            {node && (
              <div
                className="mt-1 truncate font-mono text-xs text-muted-foreground"
                title={node.id}
              >
                ID · {node.id}
              </div>
            )}
          </div>
        </header>
        <form
          ref={formRef}
          id={formId}
          className="rule-config-form"
          onSubmit={(e) => {
            e.preventDefault();
            try {
              const next = source === null ? config : parseObject(source);
              checkNodeType(next);
              if (hasNext) {
                steps.next();
                setError('');
              } else {
                onApply?.(next);
              }
            } catch (err) {
              setError(err instanceof Error ? err.message : '配置无效');
            }
          }}
        >
          <Tabs
            className="rule-dialog-tabs gap-0!"
            value={source === null ? 'form' : 'json'}
            onValueChange={switchMode}
          >
            <div className="rule-dialog-nav">
              <TabsList aria-label="配置方式" variant="line">
                <TabsTrigger value="form">
                  <List />
                  表单
                </TabsTrigger>
                <TabsTrigger value="json">
                  <Braces />
                  JSON
                </TabsTrigger>
              </TabsList>
            </div>
            <div className="rule-dialog-body">
              <TabsContent value="form" className="grid gap-4">
                <ReadOnlyForm.Provider value={!onApply}>
                  {source === null && fields(config, setConfig, children)}
                </ReadOnlyForm.Provider>
              </TabsContent>
              <TabsContent value="json" className="grid gap-4">
                {node ? <div className="rule-node-field">{children}</div> : children}
                <Textarea
                  aria-label="JSON 配置"
                  aria-invalid={!!error}
                  readOnly={!onApply}
                  spellCheck={false}
                  className="min-h-52 font-mono text-xs"
                  value={source ?? ''}
                  onChange={(e) => {
                    setSource(e.target.value);
                    setError('');
                  }}
                />
              </TabsContent>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
          </Tabs>
        </form>
        <footer className="rule-dialog-footer">
          <Button type="button" variant="outline" onClick={onClose}>
            {onApply ? '取消' : '关闭'}
          </Button>
          {steps && steps.step > 0 && (
            <Button type="button" variant="outline" onClick={() => { setError(''); steps.back(); }}>上一步</Button>
          )}
          {onApply && (
            <Button type="submit" form={formId}>
              {hasNext ? '下一步' : '应用配置'}
            </Button>
          )}
        </footer>
      </DialogContent>
    </Dialog>
  );
}

export function NodeDialog({
  projectId,
  upstream,
  node,
  onSave,
  onClose,
}: {
  projectId: string;
  upstream: UpstreamFields;
  node: FlowNode;
  onSave?: (name: string, config: NodeConfig) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(node.data.name);
  const kind = node.data.config.kind;
  const label = kinds[editorKind(node.data.config)];
  const triggerDrafts = useRef(new Map<string, JsonObject>());
  const conditionDrafts = useRef(new Map<string, JsonObject>());
  const expressionEditor = useRef<HTMLDivElement>(null);
  return (
    <ConfigDialog
      title={onSave ? '编辑' + label : label + '详情'}
      node={node}
      initial={node.data.config}
      onClose={onClose}
      onApply={
        onSave &&
        ((config) => {
          if (!name.trim()) throw new Error('请填写节点名称。');
          if (
            isObject(config.trigger) &&
            config.trigger.type === 'DOMAIN_EVENT' &&
            (!Array.isArray(config.trigger.eventTypes) || !config.trigger.eventTypes.length)
          )
            throw new Error('请至少选择一个订阅事件。');
          if (kind === 'ACTION') validateAction(config.action, upstream);
          if (kind === 'CONDITION' && isObject(config.condition) && config.condition.type === 'expression') {
            const { expression, bindings, missingFieldPolicy } = config.condition;
            if (typeof expression !== 'string' || !expression.trim() || expression.length > 4096)
              throw new Error('请填写不超过 4096 个字符的 QLExpress 条件表达式。');
            if (missingFieldPolicy !== 'SKIP' && missingFieldPolicy !== 'ERROR')
              throw new Error('请选择必填字段缺失时的处理方式。');
            if (!isObject(bindings) || Object.keys(bindings).length > 64)
              throw new Error('bindings 必须是对象，最多可绑定 64 个变量。');
            for (const [key, binding] of Object.entries(bindings)) {
              if (!key.trim() || !isObject(binding) || typeof binding.path !== 'string' ||
                  !binding.path.trim() || typeof binding.required !== 'boolean')
                throw new Error('请检查变量名、上报字段路径及必填设置。');
            }
          }
          if (
            isObject(config.transform) &&
            config.transform.type === 'mapping' &&
            (!isObject(config.transform.mappings) || !Object.keys(config.transform.mappings).length)
          )
            throw new Error('请至少添加一个输出字段。');
          onSave(name.trim(), config as NodeConfig);
        })
      }
      fields={(config, change, nameField) => {
        const { trigger, condition, transform, action } = config;
        if (kind === 'TRIGGER' && isObject(trigger))
          return (
            <>
              <div className="rule-node-field">{nameField}</div>
              <TriggerFields
                value={trigger}
                change={(trigger) => change({ ...config, trigger })}
                onTypeChange={(next) => {
                  triggerDrafts.current.set(String(trigger.type), trigger);
                  change({
                    ...config,
                    trigger: triggerDrafts.current.get(String(next.type)) ?? next,
                  });
                }}
              />
            </>
          );
        if (kind === 'CONDITION' && isObject(condition))
          return (
            <>
              <div className="rule-condition-row">
                <div className="rule-condition-name">{nameField}</div>
                <Choice
                  label="判断模式"
                  value={condition.type}
                  options={{
                    ...(!['predicate', 'expression', 'detection'].includes(String(condition.type))
                      ? { [String(condition.type)]: '自定义条件' }
                      : {}),
                    predicate: '字段比较',
                    expression: 'QLExpress 表达式',
                    detection: '持续异常与恢复',
                  }}
                  change={(type) => {
                    const invalid = expressionEditor.current?.querySelector<HTMLInputElement>('[data-mapping-error]');
                    if (invalid) {
                      invalid.reportValidity();
                      return;
                    }
                    conditionDrafts.current.set(String(condition.type), config);
                    const draft = conditionDrafts.current.get(type);
                    if (draft) return change(draft);
                    if (type === 'expression') {
                      change({ kind, condition: {
                        type, expression: '', bindings: {}, missingFieldPolicy: 'SKIP',
                      } });
                    } else {
                      change(type === 'predicate' ? newConfig('CONDITION', node.id) : durationConfig());
                    }
                  }}
                />
              </div>
              {condition.type === 'predicate' ? (
                <PredicateFields
                  value={condition}
                  change={(condition) => change({ ...config, condition })}
                />
              ) : condition.type === 'expression' ? (
                <div ref={expressionEditor} className="grid min-w-0 gap-4">
                  <ExpressionFields condition={condition} change={next => change({ ...config, condition: next })} />
                </div>
              ) : condition.type === 'detection' ? (
                <div className="grid gap-2">
                  {(['assertion', 'recovery'] as const).map((branch) => (
                    <DetectionBranch
                      key={branch}
                      branch={branch}
                      state={condition[branch]}
                      change={(next) =>
                        change({ ...config, condition: { ...condition, [branch]: next } })
                      }
                    />
                  ))}
                </div>
              ) : null}
            </>
          );
        if (kind === 'TRANSFORM' && isObject(transform) && isObject(transform.mappings))
          return (
            <>
              <div className="rule-node-field">{nameField}</div>
              <TransformFields
                value={transform.mappings}
                change={(mappings) => change({ ...config, transform: { ...transform, mappings } })}
              />
            </>
          );
        if (kind === 'ACTION' && isObject(action))
          return <ActionFields upstream={upstream} projectId={projectId} action={action}
            nameField={nameField} change={(next) => change({ ...config, action: next })} />;
        return (
          <>
            <div className="rule-node-field">{nameField}</div>
            <p className="text-sm text-muted-foreground">请切换到 JSON 查看完整配置。</p>
          </>
        );
      }}
    >
      {onSave ? (
        <Field title="节点名称" required>
          <Input
            aria-label="节点名称"
            required
            value={name}
            maxLength={128}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
      ) : (
        <FieldValue label="节点名称" value={name} />
      )}
    </ConfigDialog>
  );
}

export function SettingsDialog({
  projectId,
  draft,
  onSave,
  onClose,
}: {
  projectId: string;
  draft: Draft;
  onSave: (name: string, description: string, settings: JsonObject) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState(draft.name);
  const [description, setDescription] = useState(draft.description ?? '');
  return (
    <ConfigDialog
      title="规则设置"
      wizard={{
        step, labels: ['基本信息', '适用范围'],
        next: () => {
          if (step === 0 && !name.trim()) throw new Error('请输入规则名称。');
          setStep(step + 1);
        },
        back: () => setStep(step - 1),
      }}
      initial={draft.definition.settings}
      onClose={onClose}
      onApply={(settings) => {
        if (!name.trim()) throw new Error('请输入规则名称。');
        onSave(name.trim(), description, settings);
      }}
      fields={(settings, change, header) => {
        const { scope, executionPolicy } = settings;
        return (
          <>
            {step === 0 && header}
            {step === 1 && isObject(scope) && (
              <ScopePicker projectId={projectId} scope={scope} onChange={(scope) => change({ ...settings, scope })} />
            )}
            {step === 0 && isObject(executionPolicy) && (
              <fieldset className="rule-field-row min-w-0">
                <legend className="mb-3 text-sm font-medium">执行限制</legend>
                {Object.entries({
                  maxEventAgeMs: '事件有效期（毫秒）',
                  cooldownMs: '冷却时间（毫秒）',
                  maxHops: '最大跳数',
                  maxTargets: '最大目标数',
                }).map(([key, label]) => (
                  <TextField
                    key={key}
                    label={label}
                    numeric
                    min={key === 'cooldownMs' ? 0 : 1}
                    value={executionPolicy[key]}
                    change={(v) =>
                      change({ ...settings, executionPolicy: { ...executionPolicy, [key]: v } })
                    }
                  />
                ))}
              </fieldset>
            )}
          </>
        );
      }}
    >
      <div className="grid min-w-0 gap-3">
        <Field title="规则名称" required>
          <Input
            aria-label="规则名称"
            required
            maxLength={128}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field title="说明">
          <Textarea
            aria-label="说明"
            rows={3}
            className="field-sizing-fixed min-h-20 resize-y"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
      </div>
    </ConfigDialog>
  );
}
