import { useId, useRef, useState, type ReactNode } from 'react';
import { Box, Braces, ChevronRight, Cpu, GitBranch, Layers, List, Play, Plus, Settings2, SlidersHorizontal, X, Zap } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { InputGroup, InputGroupInput } from '@/components/ui/input-group';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ota/shared';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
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
            (config.action.sourceProductId != null
              ? !String(config.action.sourceProductId).trim() || (Array.isArray(config.action.targets) && config.action.targets.length > 0)
              : !Array.isArray(config.action.targets) || !config.action.targets.length)
          )
            throw new Error('请选择固定目标设备，或填写本次上报设备所属产品。');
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
                    predicate: '字段比较',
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
                <Choice
                  label="下发给"
                  value={action.sourceProductId != null ? 'source' : 'fixed'}
                  options={{ fixed: '指定设备', source: '本次上报设备' }}
                  change={(mode) => change({ ...config, action: { ...action, targets: [], sourceProductId: mode === 'source' ? '' : null } })}
                />
                {action.sourceProductId != null ? (
                  <TextField
                    label="上报产品 ID"
                    value={action.sourceProductId}
                    change={(sourceProductId) => change({ ...config, action: { ...action, sourceProductId } })}
                  />
                ) : <ListField
                  required
                  label="目标设备 ID"
                  value={action.targets}
                  change={(targets) => change({ ...config, action: { ...action, targets } })}
                />}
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

const scopeDimensions = [
  { key: 'deviceIds', name: '设备', icon: Cpu },
  { key: 'productIds', name: '产品', icon: Box },
  { key: 'deviceGroupIds', name: '设备分组', icon: Layers },
] as const;

type ScopeKey = typeof scopeDimensions[number]['key'];

function ScopeTagInput({ id, name, ids, change }: {
  id: string;
  name: string;
  ids: string[];
  change: (ids: string[]) => void;
}) {
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);

  function commit(value: string) {
    const additions = value.split(/[,，\n]/).map((part) => part.trim()).filter(Boolean);
    if (additions.length) change([...new Set([...ids, ...additions])]);
    setText('');
  }

  return (
    <InputGroup className="h-auto! min-h-10 flex-wrap justify-start gap-1.5 rounded-lg! px-2 py-1"
      onClick={(event) => { if (event.target === event.currentTarget) input.current?.focus(); }}>
      {ids.map((value) => (
        <Badge key={value} variant="secondary"
          className="h-auto! min-h-6 max-w-full gap-1 rounded-md! border-primary/15 bg-primary/[0.07] py-0.5 pl-2 pr-0.5 font-normal">
          <span className="min-w-0 whitespace-normal break-all font-mono">{value}</span>
          <Button type="button" variant="ghost" size="icon" aria-label={'移除' + name + ' ' + value}
            className="size-5! shrink-0 rounded-sm text-muted-foreground hover:text-foreground"
            onClick={() => { change(ids.filter((item) => item !== value)); input.current?.focus(); }}>
            <X aria-hidden="true" className="size-3" />
          </Button>
        </Badge>
      ))}
      <InputGroupInput ref={input} id={id} aria-label={name + ' ID'} value={text}
        placeholder={ids.length ? '添加 ID' : '输入' + name + ' ID'}
        className="h-7! w-auto min-w-20 flex-1 px-1!"
        onChange={(event) => setText(event.target.value)}
        onBlur={(event) => commit(event.currentTarget.value)}
        onPaste={(event) => {
          const pasted = event.clipboardData.getData('text');
          if (!/[,，\n]/.test(pasted)) return;
          event.preventDefault();
          const { selectionStart, selectionEnd } = event.currentTarget;
          commit(text.slice(0, selectionStart ?? text.length) + pasted + text.slice(selectionEnd ?? text.length));
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (['Enter', ',', '，'].includes(event.key)) {
            event.preventDefault();
            commit(event.currentTarget.value);
          }
        }}
      />
    </InputGroup>
  );
}

function DeviceScopeFields({ scope, onChange }: {
  scope: JsonObject;
  onChange: (next: JsonObject) => void;
}) {
  const prefix = useId();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ScopeKey[]>([]);
  const focusKey = useRef<ScopeKey | null>(null);
  const groups = scopeDimensions.map((dimension) => {
    const value = scope[dimension.key];
    return { ...dimension, ids: Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [] };
  });
  const visible = groups.filter(({ key, ids }) => ids.length || editing.includes(key));
  return (
    <section aria-label="适用范围" className="my-1 grid min-w-0 gap-3 rounded-xl border border-border bg-muted/25 p-3 sm:p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">适用范围{groups.filter(({ ids }) => ids.length).length > 1 && '（同时满足）'}</h3>
        <Popover open={open} onOpenChange={(next) => { if (next) focusKey.current = null; setOpen(next); }}>
          <PopoverTrigger render={<Button type="button" variant="outline" size="sm" />}>
            <Plus aria-hidden="true" /> 添加范围
          </PopoverTrigger>
          <PopoverContent align="end" aria-label="添加范围" className="w-44 gap-0.5 overflow-hidden rounded-xl! p-1"
            finalFocus={() => focusKey.current ? document.getElementById(prefix + focusKey.current) : true}>
            {groups.map(({ key, name, icon: Icon }) => (
              <Button key={key} type="button" size="sm" variant="ghost" className="justify-start gap-2"
                onClick={() => {
                  setEditing((current) => [...new Set([...current, key])]);
                  focusKey.current = key;
                  setOpen(false);
                }}>
                <Icon aria-hidden="true" className="text-muted-foreground" />{name}
                <ChevronRight aria-hidden="true" className="ml-auto size-3.5 text-muted-foreground" />
              </Button>
            ))}
          </PopoverContent>
        </Popover>
      </div>
      {!visible.length && <div className="flex items-center gap-2 text-sm"><Cpu className="size-4" />全部设备</div>}
      {visible.map(({ key, name, icon: Icon, ids }) => (
        <div key={key} className="grid items-center gap-1.5 sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:gap-3">
          <label htmlFor={prefix + key} className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            <Icon aria-hidden="true" className="size-3.5" />{name}
          </label>
          <ScopeTagInput id={prefix + key} name={name} ids={ids}
            change={(values) => onChange({ ...scope, [key]: values })} />
        </div>
      ))}
    </section>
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
              <DeviceScopeFields scope={scope} onChange={(scope) => change({ ...settings, scope })} />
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
