import { useId, useRef, useState, type ReactNode } from 'react';
import { Braces, GitBranch, List, Play, Settings2, SlidersHorizontal, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ota/shared';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { ReadOnlyForm } from './form-mode';
import type { Draft, JsonObject, NodeConfig } from '@/api/rule-engine/client';
import { durationConfig, isObject, kinds, newConfig, parseObject, type FlowNode } from './graph';
import {
  Choice,
  FieldValue,
  CommandPreview,
  DetectionBranch,
  ListField,
  MappingFields,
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
  onClose: () => void;
}) {
  const formId = useId();
  const kind = node?.data.config.kind;
  const Icon = kind
    ? { TRIGGER: Play, CONDITION: GitBranch, TRANSFORM: SlidersHorizontal, ACTION: Zap }[kind]
    : Settings2;
  const [config, setConfig] = useState(initial);
  const [source, setSource] = useState<string | null>(null);
  const [error, setError] = useState('');
  function switchMode(mode: unknown) {
    if (mode === (source === null ? 'form' : 'json')) return;
    try {
      if (source === null) setSource(JSON.stringify(config, null, 2));
      else {
        setConfig(parseObject(source));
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
        data-kind={kind}
      >
        <header className="rule-dialog-header">
          <span className="rule-dialog-icon">
            <Icon size={19} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <DialogTitle className="text-base! font-semibold!">{title}</DialogTitle>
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
          id={formId}
          className="rule-config-form"
          onSubmit={(e) => {
            e.preventDefault();
            try {
              onApply?.(source === null ? config : parseObject(source));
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
          {onApply && (
            <Button type="submit" form={formId}>
              应用配置
            </Button>
          )}
        </footer>
      </DialogContent>
    </Dialog>
  );
}

export function NodeDialog({
  node,
  onSave,
  onClose,
}: {
  node: FlowNode;
  onSave?: (name: string, config: NodeConfig) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(node.data.name);
  const kind = node.data.config.kind;
  const triggerDrafts = useRef(new Map<string, JsonObject>());
  return (
    <ConfigDialog
      title={onSave ? '编辑' + kinds[kind] : kinds[kind] + '详情'}
      node={node}
      initial={node.data.config}
      onClose={onClose}
      onApply={
        onSave &&
        ((config) => {
          if (!name.trim() || config.kind !== kind)
            throw new Error('请填写节点名称并保留节点类型。');
          if (
            isObject(config.trigger) &&
            config.trigger.type === 'DOMAIN_EVENT' &&
            (!Array.isArray(config.trigger.eventTypes) || !config.trigger.eventTypes.length)
          )
            throw new Error('请至少选择一个订阅事件。');
          if (
            isObject(config.action) &&
            config.action.type === 'DEVICE_COMMAND' &&
            (!Array.isArray(config.action.targets) || !config.action.targets.length)
          )
            throw new Error('请填写目标设备。');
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
              <div className="rule-field-row">
                {nameField}
                <Choice
                  label="判断模式"
                  value={condition.type}
                  options={{
                    ...(!['predicate', 'detection'].includes(String(condition.type))
                      ? { [String(condition.type)]: '自定义条件' }
                      : {}),
                    predicate: '单次阈值',
                    detection: '持续异常与恢复',
                  }}
                  change={(type) =>
                    change(
                      type === 'predicate' ? newConfig('CONDITION', node.id) : durationConfig(),
                    )
                  }
                />
              </div>
              {condition.type === 'predicate' ? (
                <PredicateFields
                  value={condition}
                  change={(condition) => change({ ...config, condition })}
                />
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
              <MappingFields
                value={transform.mappings}
                change={(mappings) => change({ ...config, transform: { ...transform, mappings } })}
              />
            </>
          );
        if (kind === 'ACTION' && isObject(action) && action.type === 'DEVICE_COMMAND')
          return (
            <>
              <div className="rule-field-row">
                {nameField}
                <ListField
                  required
                  label="目标设备 ID"
                  value={action.targets}
                  change={(targets) => change({ ...config, action: { ...action, targets } })}
                />
                <TextField
                  label="物模型动作标识符"
                  value={action.identifier}
                  change={(identifier) => change({ ...config, action: { ...action, identifier } })}
                />
              </div>
              {isObject(action.parameters) && (
                <section className="grid gap-2 border-t pt-4">
                  <h4 className="text-sm font-medium">输入参数</h4>
                  <MappingFields
                    command
                    value={action.parameters}
                    change={(parameters) =>
                      change({ ...config, action: { ...action, parameters } })
                    }
                  />
                </section>
              )}
              {onSave && (
                <p className="text-xs text-muted-foreground">
                  动作标识符和参数名须与目标设备所属产品的物模型一致。
                </p>
              )}
              <CommandPreview action={action} />
            </>
          );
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
  draft,
  onSave,
  onClose,
}: {
  draft: Draft;
  onSave: (name: string, description: string, settings: JsonObject) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(draft.name);
  const [description, setDescription] = useState(draft.description ?? '');
  return (
    <ConfigDialog
      title="规则设置"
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
            {header}
            {isObject(scope) && (
              <fieldset className="rule-field-row min-w-0 border-t pt-3">
                <legend className="pr-2 text-sm font-medium">适用范围</legend>
                {Object.entries({
                  productIds: '产品 ID',
                  deviceIds: '设备 ID',
                  deviceGroupIds: '设备分组 ID',
                }).map(([key, label]) => (
                  <ListField
                    key={key}
                    label={label}
                    value={scope[key]}
                    change={(ids) => change({ ...settings, scope: { ...scope, [key]: ids } })}
                  />
                ))}
              </fieldset>
            )}
            {isObject(executionPolicy) && (
              <fieldset className="rule-field-row min-w-0 border-t pt-3">
                <legend className="pr-2 text-sm font-medium">执行限制</legend>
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
      <div className="rule-field-row">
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
          <Input
            aria-label="说明"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
      </div>
    </ConfigDialog>
  );
}
