import type { Json, JsonObject } from '@/api/rule-engine/client';
import { isObject } from './graph';
import { fieldSources, knownFields, type UpstreamFields } from './upstream-fields';

export const httpMethods = { GET: 'GET', POST: 'POST', PUT: 'PUT', DELETE: 'DELETE' };

function inRange(value: Json | undefined, min: number, max = Number.MAX_SAFE_INTEGER) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

const managedHeaders = new Set([
  'host', 'content-length', 'transfer-encoding', 'connection', 'upgrade', 'content-encoding',
  'x-tenant-id', 'x-user-id', 'idempotency-key', 'traceparent', 'tracestate',
]);
const credentialHeaders = new Set(['authorization', 'proxy-authorization', 'cookie', 'x-api-key']);

function validateMapping(mapping: Json | undefined, label: string, upstream: UpstreamFields) {
  if (!isObject(mapping)) throw new Error(label + '须为对象。');
  for (const [key, expression] of Object.entries(mapping)) {
    if (!key.trim()) throw new Error(label + '名称不能为空。');
    const field = label + '「' + key + '」';
    if (isObject(expression) && expression.type === 'constant') continue;
    if (!isObject(expression) || expression.type !== 'field' || typeof expression.source !== 'string' ||
        !Object.prototype.hasOwnProperty.call(fieldSources, expression.source))
      throw new Error(field + '的取值来源无效，请重新选择。');
    const { source, path } = expression;
    if (typeof path !== 'string' || !path.trim() || path.split('.').includes(''))
      throw new Error('请为' + field + '选择或填写有效的来源字段。');
    const options = knownFields(source, upstream);
    const keyPath = source === 'output' ? path.split('.')[0] : path;
    if (options && !Object.prototype.hasOwnProperty.call(options, keyPath))
      throw new Error(field + '的来源字段「' + path + '」不可用，请重新选择。');
  }
  return mapping;
}

function validateHttp(action: JsonObject, upstream: UpstreamFields) {
  const address = typeof action.url === 'string' ? action.url.split('#', 1)[0] : '';
  if (
    !/^https:\/\/[^/?#@]+(?:[/?]|$)/i.test(address) ||
    /[\\\s]|%(?![0-9a-f]{2})/i.test(address) ||
    !URL.canParse(address) || new URL(address).port === '0'
  )
    throw new Error('请填写不含登录信息的完整 HTTPS 地址，端口范围为 1–65535。');
  if (typeof action.method !== 'string' || !Object.prototype.hasOwnProperty.call(httpMethods, action.method))
    throw new Error('请选择请求方法。');
  const body = validateMapping(action.body ?? {}, '请求体参数', upstream);
  if (action.method === 'GET' && Object.keys(body).length)
    throw new Error('GET 请求请使用查询参数，并清空请求体。');
  const headers = validateMapping(action.headers ?? {}, '请求头', upstream);
  const query = validateMapping(action.queryParams ?? {}, '查询参数', upstream);
  const names = new Set<string>();
  for (const key of Object.keys(headers)) {
    const name = key.toLowerCase();
    if (!/^[!#$%&'*+.^_\x60|~a-z0-9-]+$/i.test(key) || names.has(name))
      throw new Error('请求头名称无效或重复「' + key + '」。');
    names.add(name);
    if (managedHeaders.has(name)) throw new Error('请求头「' + key + '」由平台管理。');
    if (credentialHeaders.has(name)) throw new Error('不支持保存明文认证请求头「' + key + '」。');
  }
  for (const mapping of [headers, query]) {
    for (const [key, expr] of Object.entries(mapping)) {
      if (!isObject(expr) || expr.type !== 'constant') continue;
      if (!isObject(expr.value) || !['string', 'number', 'boolean'].includes(typeof expr.value.value))
        throw new Error('请求头和查询参数「' + key + '」仅支持文本、数值或布尔值。');
      if (mapping === headers && /[^\t\x20-\x7e\x80-\xff]/.test(String(expr.value.value)))
        throw new Error('请求头「' + key + '」含非法字符，请将该值放入查询参数或请求体。');
    }
  }
}

export function validateAction(action: Json | undefined, upstream: UpstreamFields) {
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
    validateMapping(action.parameters, '输入参数', upstream);
  } else if (action.type === 'HTTP_REQUEST') {
    validateHttp(action, upstream);
  } else return;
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
