import { useContext, useRef, type ReactNode } from 'react';
import useSWR from 'swr';
import { devicePath, deviceRequest, type DeviceDetail } from '@/api/device/client';
import { request } from '@/api/iam/client';
import type { ThingModelDefinition } from '@/types/apps/open-platform';
import { CommandSelect } from '@/components/device/command-select';
import { ScopePicker } from './scope-picker';
import type { JsonObject } from '@/api/rule-engine/client';
import { httpMethods } from './action-config';
import { isObject } from './graph';
import { ReadOnlyForm } from './form-mode';
import { HttpConnectionField } from './http-connection-field';
import {
  Choice,
  CommandPreview,
  FieldValue,
  MappingFields,
  TextField,
} from './node-fields';

export function ActionFields({
  projectId,
  outputFields,
  action,
  nameField,
  change,
}: {
  projectId: string;
  outputFields: string[];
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
  const mapping = command ? action.parameters : action.body;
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
          <HttpConnectionField
            projectId={projectId}
            value={String(action.connectionId ?? '')}
            path={String(action.relativePath ?? '')}
            change={(connectionId, relativePath) => change({ ...action, connectionId, relativePath })}
          />
          <Choice
            label="请求方法"
            value={action.method}
            options={httpMethods}
            change={(method) => {
              if (method === 'GET' && isObject(action.body)) previousBody.current = action.body;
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
      {(command || (http && action.method !== 'GET')) && (
        <section className="grid gap-2 border-t pt-4">
          <h4 className="text-sm font-medium">{command ? '输入参数' : '请求体参数'}</h4>
          <MappingFields
            command
            outputFields={outputFields}
            value={isObject(mapping) ? mapping : {}}
            change={(value) => change({ ...action, [command ? 'parameters' : 'body']: value })}
          />
        </section>
      )}
      {command && !readOnly && action.sourceProductId != null && (
        <p className="text-xs text-muted-foreground">
          旧配置使用本次上报设备，填写目标设备 ID 后即可应用。
        </p>
      )}
      {command && <CommandPreview action={action} />}
      {(command || http) && isObject(common) && isObject(retry) && (
        <details className="rounded-lg border px-3 py-2 text-sm">
          <summary className="cursor-pointer font-medium">超时与重试</summary>
          <div className="rule-field-row mt-3">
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
        </details>
      )}
      {!command && !http && (
        <p className="text-sm text-muted-foreground">请切换到 JSON 查看此动作的配置。</p>
      )}
    </>
  );
}
