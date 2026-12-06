import type { Json } from '@/api/rule-engine/client';
import { isObject } from './graph';

export const httpMethods = { GET: 'GET', POST: 'POST', PUT: 'PUT', DELETE: 'DELETE' };

function inRange(value: Json | undefined, min: number, max = Number.MAX_SAFE_INTEGER) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

export function validateAction(action: Json | undefined) {
  if (!isObject(action)) throw new Error('请配置执行动作。');
  if (action.type === 'DEVICE_COMMAND') {
    if (
      !Array.isArray(action.targets) ||
      !action.targets.length ||
      action.targets.some((id) => typeof id !== 'string' || !id.trim())
    )
      throw new Error('请填写目标设备 ID。');
    if (action.sourceProductId != null) throw new Error('请将旧版动作转换为指定目标设备的命令。');
    if (typeof action.identifier !== 'string' || !action.identifier.trim())
      throw new Error('请填写物模型动作标识符。');
  } else if (action.type === 'HTTP_REQUEST') {
    if (typeof action.connectionId !== 'string' || !action.connectionId.trim())
      throw new Error('请填写请求地址，并选择或添加对应的目标服务。');
    if (!Object.prototype.hasOwnProperty.call(httpMethods, String(action.method)))
      throw new Error('请选择请求方法。');
    const path = action.relativePath;
    if (
      typeof path !== 'string' ||
      !path.startsWith('/') ||
      path.startsWith('//') ||
      /[\\\s#]/.test(path)
    )
      throw new Error('请填写以单个 / 开头的请求路径，例如 /alarms。');
  } else return;
  const mapping = action.type === 'DEVICE_COMMAND' ? action.parameters : action.body;
  if (!isObject(mapping)) throw new Error('请填写参数映射，无参数时使用空对象。');
  for (const [key, expression] of Object.entries(mapping)) {
    if (
      isObject(expression) &&
      expression.type === 'field' &&
      (typeof expression.path !== 'string' || !expression.path.trim())
    )
      throw new Error('请为参数「' + key + '」选择或填写来源字段。');
  }
  const common = action.common;
  if (
    !isObject(common) ||
    !inRange(common.timeoutMs, 1, 30000) ||
    !inRange(common.delayMs, 0) ||
    !inRange(common.expiresAfterMs, Number(common.delayMs) + 1, 86400000)
  )
    throw new Error('超时应为 1–30000 毫秒，有效期须大于延迟且最多为 24 小时。');
  const retry = common.retryPolicy;
  if (
    !isObject(retry) ||
    !inRange(retry.maxAttempts, 1, 20) ||
    !inRange(retry.initialBackoffMs, 1) ||
    !inRange(retry.maxBackoffMs, Number(retry.initialBackoffMs))
  )
    throw new Error('尝试次数应为 1–20 次，最大重试间隔须大于等于首次间隔。');
  if (retry.retryUncertain === true)
    throw new Error('结果未知时不支持自动重试，请在 JSON 中关闭 retryUncertain。');
}
