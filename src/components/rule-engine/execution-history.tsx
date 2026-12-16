import { useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, Search } from 'lucide-react';
import useSWR from 'swr';
import { pagePath, ruleRequest, type Execution, type Page, type Version } from '@/api/rule-engine/client';
import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ExecutionHistoryList } from './execution-history-list';

export function ExecutionHistoryDialog({ projectId, ruleId, name, onClose, finalFocus }: {
  projectId: string; ruleId: string; name: string; onClose: () => void; finalFocus?: () => HTMLElement | null;
}) {
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent finalFocus={finalFocus}
      className="rule-history-dialog grid grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
      <DialogHeader className="border-b px-5 py-4 pr-12">
        <DialogTitle>运行记录</DialogTitle>
        <DialogDescription className="break-words">{name}</DialogDescription>
      </DialogHeader>
      <ExecutionHistory projectId={projectId} ruleId={ruleId} />
    </DialogContent>
  </Dialog>;
}

function ExecutionHistory({ projectId, ruleId }: { projectId: string; ruleId: string }) {
  const [device, setDevice] = useState('');
  const [filter, setFilter] = useState('');
  const [pages, setPages] = useState(['']);
  const versionsPath = pagePath('rules/' + encodeURIComponent(ruleId) + '/versions');
  const versions = useSWR([projectId, versionsPath], ([project, url]) => ruleRequest<Page<Version>>(project, url));
  const path = pagePath('executions', pages[pages.length - 1], { ruleId, ...(filter && { deviceId: filter }) });
  const history = useSWR([projectId, path], ([project, url]) => ruleRequest<Page<Execution>>(project, url));
  const rows = history.data?.items ?? [];
  const next = history.data?.nextCursor;
  const empty = filter ? '未找到这台设备的运行记录' : '暂无运行记录';

  return <section aria-label="查询运行记录" className="flex min-h-0 min-w-0 flex-col text-sm">
    <form className="flex shrink-0 flex-wrap items-center gap-2 px-5 py-3" onSubmit={event => {
      event.preventDefault();
      const value = device.trim();
      if (filter === value && pages.length === 1) void history.mutate();
      else { setFilter(value); setPages(['']); }
    }}>
      <InputGroup className="h-9! min-w-40 max-w-sm flex-1 rounded-lg!">
        <InputGroupAddon><Search aria-hidden className="size-4" /></InputGroupAddon>
        <InputGroupInput type="search" aria-label="设备编号" placeholder="按设备编号筛选" value={device}
          onChange={event => setDevice(event.target.value)} />
      </InputGroup>
      <Button type="submit" variant="outline" size="sm">查询记录</Button>
      {filter && <Button type="button" variant="ghost" size="sm" onClick={() => {
        setDevice(''); setFilter(''); setPages(['']);
      }}>重置</Button>}
      <Button type="button" variant="ghost" size="sm" className="ml-auto" disabled={history.isValidating}
        onClick={() => void history.mutate()}><RefreshCw />刷新</Button>
    </form>
    <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-4">
    {history.error && <p role="alert" className="flex items-center gap-2 text-destructive">{history.error.message}
      <Button variant="outline" size="sm" onClick={() => void history.mutate()}>重试</Button></p>}
    {history.isLoading && <p role="status" className="py-8 text-center text-muted-foreground">正在加载运行记录…</p>}
    {history.data && (rows.length ? <ExecutionHistoryList rows={rows} versions={versions.data} projectId={projectId} ruleId={ruleId} />
      : <p role="status" className="rounded-lg border border-dashed py-8 text-center text-muted-foreground">{empty}</p>)}
    </div>
    {(pages.length > 1 || next) && <nav aria-label="运行记录分页" className="flex items-center justify-end gap-2 border-t px-5 py-3">
      <span className="mr-1 text-muted-foreground">第 {pages.length} 页</span>
      <Button size="sm" variant="outline" disabled={pages.length === 1} onClick={() => setPages(pages.slice(0, -1))}><ChevronLeft />上一页</Button>
      <Button size="sm" variant="outline" disabled={!next} onClick={() => next && setPages([...pages, next])}>下一页<ChevronRight /></Button>
    </nav>}
  </section>;
}
