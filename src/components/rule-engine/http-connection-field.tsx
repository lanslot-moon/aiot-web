import { useContext, useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import { pagePath, ruleRequest, type Page } from '@/api/rule-engine/client';
import { Choice, Failure, Field, Input } from '@/components/ota/shared';
import { Button } from '@/components/ui/button';
import { FieldValue } from './node-fields';
import { ReadOnlyForm } from './form-mode';

type Connection = {
  connectionId: string;
  name: string;
  endpoint: string;
  connectionType: string;
  status: string;
};

function requestUrl(address: string) {
  if (!/^https:\/\//i.test(address) || /[\\\s#]/.test(address)) return;
  try {
    const url = new URL(address);
    if (!url.port && !url.username && !url.password && !url.pathname.startsWith('//')) return url;
  } catch {
    // The user can continue typing an incomplete address.
  }
}

export function HttpConnectionField({
  projectId, value, path, change,
}: {
  projectId: string;
  value: string;
  path: string;
  change: (id: string, path: string) => void;
}) {
  const readOnly = useContext(ReadOnlyForm);
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { data, error: loadError, mutate } = useSWR([projectId, 'http-action-connections'], async () => {
    const items: Connection[] = [];
    let cursor: string | null = null;
    do {
      const page: Page<Connection> = await ruleRequest(projectId, pagePath('connections', cursor));
      items.push(...page.items);
      cursor = page.hasMore ? page.nextCursor : null;
    } while (cursor);
    return items.filter((c) => c.connectionType === 'HTTP');
  });
  const services = (data ?? []).filter((c) => c.status === 'ENABLED');
  const selected = data?.find((c) => c.connectionId === value);
  const origin = selected && requestUrl(selected.endpoint)?.origin;
  const address = typed ?? (origin ? origin + (path || '/') : path);
  const url = requestUrl(address);
  const atOrigin = (target: URL) => services.filter((c) => requestUrl(c.endpoint)?.origin === target.origin);
  const matchingServices = url ? atOrigin(url) : [];
  const choices = !value && matchingServices.length ? matchingServices : services;
  // Registration can complete after other request fields have been edited.
  const apply = useRef(change);
  useEffect(() => { apply.current = change; }, [change]);

  if (readOnly) return <FieldValue label="请求地址" value={address || value} />;
  return (
    <div className="grid gap-3">
      <Field title="请求地址" required>
        <Input
          aria-label="请求地址" type="url" required disabled={!data || busy}
          placeholder="https://api.example.com/alarms" value={address}
          onChange={(e) => {
            const next = e.target.value;
            setTyped(next);
            setError('');
            const target = requestUrl(next);
            const candidates = target ? atOrigin(target) : [];
            const service = candidates.find((c) => c.connectionId === value) ??
              (candidates.length === 1 ? candidates[0] : undefined);
            change(service?.connectionId ?? '', service && target ? target.pathname + target.search : next);
          }}
        />
      </Field>
      <Field title="目标服务" required>
        <Choice
          label="目标服务" required disabled={!data || busy} value={selected?.status === 'ENABLED' ? value : null}
          options={choices.map((c) => ({
            value: c.connectionId, label: c.name + ' · ' + c.endpoint,
          }))}
          placeholder="选择项目中的服务"
          onValueChange={(id) => {
            const service = services.find((c) => c.connectionId === id);
            if (!service) return;
            const nextPath = url ? url.pathname + url.search : path.startsWith('/') ? path : '/';
            setTyped(null);
            setError('');
            change(id, nextPath);
          }}
        />
      </Field>
      {data && value && selected?.status !== 'ENABLED' && (
        <p className="text-xs text-destructive">原服务已不可用，请重新选择。</p>
      )}
      {address && !url && data && (
        <p className="text-xs text-destructive">请填写完整的公网 HTTPS 地址，使用默认端口。</p>
      )}
      {url && data && !value && matchingServices.length === 0 && (
        <Button type="button" size="sm" variant="outline" className="justify-self-start"
          disabled={busy} onClick={async () => {
            setBusy(true);
            setError('');
            try {
              const connection = await ruleRequest<Connection>(projectId, 'connections', 'POST', {
                name: url.hostname, endpoint: url.origin, enabled: true,
              });
              await mutate(
                (current) => [...(current ?? []).filter((c) => c.connectionId !== connection.connectionId), connection],
                { revalidate: false },
              );
              apply.current(connection.connectionId, url.pathname + url.search);
            } catch (e) {
              setError(e instanceof Error ? e.message : '添加目标服务失败');
            } finally {
              setBusy(false);
            }
          }}>
          {busy ? '正在添加…' : '添加目标服务 ' + url.host}
        </Button>
      )}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <Failure error={loadError} retry={() => mutate()} />
    </div>
  );
}
