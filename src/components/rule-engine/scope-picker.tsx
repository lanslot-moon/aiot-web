import { useEffect, useId, useState } from 'react';
import useSWR from 'swr';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { request } from '@/api/iam/client';
import { deviceRequest, query, type CursorPage, type DeviceGroup, type DeviceSummary } from '@/api/device/client';
import type { ProductListItem } from '@/types/apps/open-platform';
import type { JsonObject } from '@/api/rule-engine/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Transfer } from 'antd';
import { CommandControlTheme } from '@/components/device/command-control-theme';
import { SearchFieldSelect } from '@/components/shared/search-field-select';

const dimensions = {
  productIds: { label: '产品', fields: [{ value: 'productName', label: '产品名称' }, { value: 'productId', label: '产品 ID' }] },
  deviceIds: { label: '设备', fields: [{ value: 'keyword', label: '设备名称前缀' }, { value: 'deviceId', label: '设备 ID' }, { value: 'productId', label: '所属产品 ID' }] },
  deviceGroupIds: { label: '设备分组', fields: [{ value: 'keyword', label: '分组名称前缀' }] },
};
type Dimension = keyof typeof dimensions;
type Option = { id: string; name: string };
const kinds = Object.keys(dimensions) as Dimension[];

function ids(scope: JsonObject, kind: Dimension): string[] {
  const values = scope[kind];
  return Array.isArray(values) ? values.filter((v): v is string => typeof v === 'string') : [];
}

async function loadOptions(projectId: string, kind: Dimension, params: string) {
  if (kind === 'productIds') {
    const page = await request<CursorPage<ProductListItem>>('/api/v1/products' + params, 'GET', undefined, { projectId });
    return { ...page, items: page.items.map(p => ({ id: p.productId, name: p.productName })) };
  }
  if (kind === 'deviceIds') {
    const page = await deviceRequest<CursorPage<DeviceSummary>>(projectId, 'devices' + params);
    return { ...page, items: page.items.map(d => ({ id: d.deviceId, name: d.deviceName })) };
  }
  const page = await deviceRequest<CursorPage<DeviceGroup>>(projectId, 'device-groups' + params);
  return { ...page, items: page.items.map(g => ({ id: g.groupId, name: g.name })) };
}

type Resource = Option & { key: string; kind: Dimension };

function resource(kind: Dimension, item: Option): Resource {
  return { ...item, kind, key: kind + ':' + item.id };
}

export function ScopePicker({ projectId, scope, onChange, devicesOnly = false }: {
  projectId: string; scope: JsonObject; onChange: (next: JsonObject) => void; devicesOnly?: boolean;
}) {
  const [kind, setKind] = useState<Dimension>(() => devicesOnly ? 'deviceIds' : kinds.find(k => ids(scope, k).length) ?? 'productIds');
  const radioName = useId();
  const fields = dimensions[kind].fields;
  const [field, setField] = useState(fields[0].value);
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  const [pages, setPages] = useState(['']);
  const [chosen, setChosen] = useState(new Map<string, Resource>());
  const [checked, setChecked] = useState<string[]>([]);
  useEffect(() => {
    const timer = window.setTimeout(() => { setTerm(text.trim()); setPages(['']); }, 250);
    return () => window.clearTimeout(timer);
  }, [text]);
  const params = query({ [field]: term, pageSize: 20, cursor: pages[pages.length - 1] });
  const { data, error, mutate } = useSWR(['rule-scope', projectId, kind, params], () => loadOptions(projectId, kind, params));
  const pending = term !== text.trim() || (!error && !data);
  const results = (data?.items ?? []).map(option => resource(kind, option));
  const selected = ids(scope, kind).map(id => {
    const item = resource(kind, { id, name: '' });
    return chosen.get(item.key) ?? item;
  });
  const items = new Map(selected.map(item => [item.key, item]));
  if (!pending && !error) for (const item of results) items.set(item.key, item);

  function rememberNames() {
    setChecked(previous => previous.filter(key => selected.some(item => item.key === key)));
    setChosen(previous => {
      const next = new Map(previous);
      for (const item of results) {
        if (ids(scope, item.kind).includes(item.id)) next.set(item.key, item);
      }
      return next;
    });
  }

  function resetSearch(next: string) {
    setField(next);
    setText('');
    setTerm('');
    setPages(['']);
  }

  return (
    <section aria-label={devicesOnly ? '目标设备' : '适用范围'} className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-b pb-3">
        {devicesOnly ? <span className="text-sm font-medium">目标设备</span> : <div role="radiogroup" aria-label="资源类型" className="rule-resource-nav">
          {kinds.map(key => (
            <label key={key}>
              <input type="radio" name={radioName} value={key} checked={kind === key} className="sr-only"
                onChange={() => {
                  rememberNames();
                  setChecked([]);
                  setKind(key);
                  resetSearch(dimensions[key].fields[0].value);
                }} />
              <span>{dimensions[key].label}</span>
            </label>
          ))}
        </div>}
        <div className="flex min-w-0 grow sm:max-w-md">
          <SearchFieldSelect label="范围查询字段" options={fields} value={field} className="h-9!"
            onChange={next => { rememberNames(); resetSearch(next); }} />
          <div className="relative min-w-0 flex-1">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="范围搜索" className="h-9! rounded-l-none! pl-9!" value={text}
              placeholder={'搜索' + fields.find(f => f.value === field)?.label}
              onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }}
              onChange={e => { rememberNames(); setText(e.target.value); }} />
          </div>
        </div>
      </div>
      {error && <p role="alert" className="text-sm">{error.message} <Button type="button" size="sm" variant="outline" onClick={() => void mutate()}>重试</Button></p>}
      <CommandControlTheme>
        <Transfer<Resource>
          className="rule-resource-transfer"
          dataSource={[...items.values()]}
          targetKeys={selected.map(item => item.key)}
          selectedKeys={checked}
          titles={['可选' + dimensions[kind].label, '已选' + dimensions[kind].label]}
          actions={[
            <Button key="add" type="button" size="icon" variant="outline" aria-label="加入已选范围" title="加入已选范围"><ArrowRight /></Button>,
            <Button key="remove" type="button" size="icon" variant="outline" aria-label="移出已选范围" title="移出已选范围"><ArrowLeft /></Button>,
          ]}
          locale={{ itemUnit: '项', itemsUnit: '项', selectAll: '全选', selectInvert: '反选',
            notFoundContent: [pending ? '正在查询…' : '没有可选资源', '尚未选择' + dimensions[kind].label] }}
          styles={{ section: { flex: '1 1 0', minWidth: 0 }, header: { fontSize: 'var(--text-xs)' }, itemContent: { minWidth: 0, whiteSpace: 'normal', overflow: 'visible' } }}
          onSelectChange={(left, right) => setChecked([...left, ...right].map(String))}
          onChange={keys => {
            const moved = keys.flatMap(key => {
              const item = items.get(String(key));
              return item ? [item] : [];
            });
            setChosen(previous => {
              const next = new Map(previous);
              for (const item of moved) next.set(item.key, item);
              return next;
            });
            setChecked([]);
            onChange({ ...scope, [kind]: moved.map(item => item.id) });
          }}
          footer={(_, info) => info?.direction === 'left' && (pages.length > 1 || data?.hasMore) ? (
            <div className="flex items-center justify-between px-3 py-1 text-xs text-muted-foreground">
              <span>第 {pages.length} 页</span>
              <div className="flex gap-1">
                <Button type="button" variant="ghost" size="icon" aria-label="上一页" disabled={pages.length === 1 || pending}
                  onClick={() => { rememberNames(); setPages(pages.slice(0, -1)); }}><ChevronLeft /></Button>
                <Button type="button" variant="ghost" size="icon" aria-label="下一页" disabled={!data?.hasMore || !data.nextCursor || pending}
                  onClick={() => { rememberNames(); if (data?.nextCursor) setPages([...pages, data.nextCursor]); }}><ChevronRight /></Button>
              </div>
            </div>
          ) : null}
          render={item => (
            <span className="grid min-w-0 gap-1 py-1.5 text-left">
              <span className="wrap-anywhere text-xs font-normal">{item.name || dimensions[item.kind].label}</span>
              <span className="break-all font-mono text-xs text-muted-foreground">{item.id}</span>
            </span>
          )}
        />
      </CommandControlTheme>
      {!devicesOnly && kinds.every(dimension => ids(scope, dimension).length === 0) && (
        <p className="text-xs text-muted-foreground">未限定范围，适用于全部设备。</p>
      )}
    </section>
  );
}
