import type { UpstreamFields } from './upstream-fields';
import { useContext, useRef, useState, type ReactNode } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import useSWR from 'swr';
import { devicePath, deviceRequest, type DeviceDetail } from '@/api/device/client';
import { request } from '@/api/iam/client';
import type { ThingModelDefinition } from '@/types/apps/open-platform';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CommandSelect } from '@/components/device/command-select';
import { ScopePicker } from './scope-picker';
import type { JsonObject } from '@/api/rule-engine/client';
import { httpMethods } from './action-config';
import { isObject } from './graph';
import { ReadOnlyForm } from './form-mode';
import {
  Choice,
  FieldValue,
  MappingFields,
  TextField,
} from './node-fields';

const mappingLabels = {
  parameters: '输入参数',
  headers: '请求头',
  queryParams: '查询参数',
  body: '请求体参数',
};

const httpKeys = ['queryParams', 'headers', 'body'] as const;
type ActionTab = keyof typeof mappingLabels | 'timing';

export function ActionFields({
  projectId,
  upstream,
  action,
  nameField,
  change,
}: {
  projectId: string;
  upstream: UpstreamFields;
  action: JsonObject;
  nameField: ReactNode;
  change: (action: JsonObject) => void;
}) {
  const readOnly = useContext(ReadOnlyForm);
  const previousBody = useRef<JsonObject>({});
  const type = String(action.type);
  const command = type === 'DEVICE_COMMAND';
  const targets = Array.isArray(action.targets) ? action.targets.filter((id): id is string => typeof id === 'string') : [];
  const device = useSWR(command && !readOnly && targets.length ? [projectId, devicePath(targets[0])] : null,
    ([project, path]) => deviceRequest<DeviceDetail>(project, path));
  const model = useSWR(device.data?.productId ? [projectId, '/api/v1/products/' + encodeURIComponent(device.data.productId) + '/model/published'] : null,
    ([project, path]) => request<ThingModelDefinition | null>(path, 'GET', undefined, { projectId: project }));
  const http = type === 'HTTP_REQUEST';
  const common = action.common;
  const retry = isObject(common) ? common.retryPolicy : null;
  const [active, setActive] = useState<ActionTab>(command ? 'parameters' : 'queryParams');
  const pendingError = useRef(false);
  const sections: (keyof typeof mappingLabels)[] = command ? ['parameters'] : httpKeys.filter(key => key !== 'body' || action.method !== 'GET');
  const timingFields = isObject(common) && isObject(retry) && (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {Object.entries({
        timeoutMs: '超时（毫秒）',
        delayMs: '延迟（毫秒）',
        expiresAfterMs: '有效期（毫秒）',
      }).map(([key, label]) => (
        <TextField
          key={key}
          label={label}
          numeric
          min={key === 'delayMs' ? 0 : 1}
          value={common[key]}
          change={(value) => change({ ...action, common: { ...common, [key]: value } })}
        />
      ))}
      {Object.entries({
        maxAttempts: '最多尝试次数',
        initialBackoffMs: '首次重试间隔（毫秒）',
        maxBackoffMs: '最大重试间隔（毫秒）',
      }).map(([key, label]) => (
        <TextField
          key={key}
          label={label}
          numeric
          min={1}
          value={retry[key]}
          change={(value) =>
            change({
              ...action,
              common: { ...common, retryPolicy: { ...retry, [key]: value } },
            })
          }
        />
      ))}
    </div>
  );

  function revealInvalid(key: ActionTab, event: React.SyntheticEvent) {
    // Reveal the first invalid field before the browser tries to focus it.
    if (key === active && !pendingError.current) return;
    event.preventDefault();
    if (pendingError.current) return;
    pendingError.current = true;
    const field = event.target;
    setActive(key);
    requestAnimationFrame(() => {
      pendingError.current = false;
      if (field instanceof HTMLInputElement && field.isConnected && field.getClientRects().length)
        field.reportValidity();
    });
  }

  return (
    <>
      <div className="rule-node-field">{nameField}</div>
      {command && (
        <div className="grid gap-3">
          {readOnly ? <FieldValue label="目标设备" value={targets.join('、')} /> : (
            <ScopePicker projectId={projectId} devicesOnly scope={{ deviceIds: targets }}
              onChange={({ deviceIds }) => {
                const next: JsonObject = { ...action, targets: deviceIds, identifier: '', parameters: {} };
                delete next.sourceProductId;
                change(next);
              }}
            />
          )}
          {readOnly ? <FieldValue label="物模型动作标识符" value={String(action.identifier ?? '')} /> : <>
            <CommandSelect label="物模型动作" placeholder="选择已发布的物模型动作"
              value={String(action.identifier ?? '')} disabled={!model.data?.actions.length}
              options={(model.data?.actions ?? []).map(item => ({ value: item.code, label: item.title + ' · ' + item.code }))}
              onValueChange={identifier => change({ ...action, identifier, parameters: {} })} />
            {targets.length > 1 && <p className="text-xs text-muted-foreground">候选动作来自首台目标设备；试算时会校验所有目标设备及其命令授权。</p>}
            {(device.error || model.error) && <p role="alert" className="text-sm text-destructive">无法读取目标设备或已发布物模型，请核对已选设备。{(device.error || model.error).message}</p>}
            {model.data !== undefined && !model.data?.actions.length && <p role="status">该产品没有已发布的动作。</p>}
          </>}
        </div>
      )}
      {http && (
        <div className="rule-action-http-row">
          <TextField
            label="请求地址"
            placeholder="https://api.example.com:8443/alarms"
            value={action.url}
            change={(url) => change({ ...action, url })}
          />
          <Choice
            label="请求方法"
            value={action.method}
            options={httpMethods}
            change={(method) => {
              if (method === 'GET') {
                if (isObject(action.body)) previousBody.current = action.body;
                if (active === 'body') setActive('queryParams');
              }
              change({
                ...action,
                method,
                body:
                  method === 'GET'
                    ? {}
                    : action.method === 'GET'
                      ? previousBody.current
                      : action.body,
              });
            }}
          />
        </div>
      )}
      {(command || http) && (
        <Tabs className="min-w-0 flex-col gap-3" value={active}
          onValueChange={value => setActive(value as ActionTab)}>
          <TabsList variant="line" aria-label={command ? '动作参数' : '请求参数'} className="rule-action-tabs">
            {sections.map(key => {
              const mapping = action[key];
              const count = isObject(mapping) ? Object.keys(mapping).length : 0;
              return (
                <TabsTrigger key={key} value={key}>
                  {key === 'body' ? '请求体' : mappingLabels[key]}
                  {http && count > 0 && (
                    <span className="text-xs font-medium text-emerald-700 tabular-nums dark:text-emerald-400">
                      ({count})
                    </span>
                  )}
                </TabsTrigger>
              );
            })}
            {timingFields && (
              <TabsTrigger value="timing" className="rule-action-timing" aria-label="超时与重试" title="超时与重试">
                <SlidersHorizontal aria-hidden="true" />
                <span>超时与重试</span>
              </TabsTrigger>
            )}
          </TabsList>
          {sections.map(key => {
            const mapping = action[key];
            const props = {
              parameterLabel: mappingLabels[key],
              upstream,
              value: isObject(mapping) ? mapping : {},
              change: (value: JsonObject) => change({ ...action, [key]: value }),
            };
            return (
              <TabsContent key={key} value={key} keepMounted
                className="min-w-0 max-h-[min(40dvh,22rem)] overflow-auto"
                onInvalidCapture={event => revealInvalid(key, event)}>
                <MappingFields
                  key={command ? JSON.stringify([action.targets, action.identifier]) : key}
                  {...props}
                  headers={key === 'headers'}
                />
              </TabsContent>
            );
          })}
          {timingFields && (
            <TabsContent value="timing" keepMounted onInvalidCapture={event => revealInvalid('timing', event)}>
              {timingFields}
            </TabsContent>
          )}
        </Tabs>
      )}
      {command && !readOnly && action.sourceProductId != null && (
        <p className="text-xs text-muted-foreground">
          旧配置使用本次上报设备，填写目标设备 ID 后即可应用。
        </p>
      )}
      {!command && !http && (
        <p className="text-sm text-muted-foreground">请切换到 JSON 查看此动作的配置。</p>
      )}
    </>
  );
}
