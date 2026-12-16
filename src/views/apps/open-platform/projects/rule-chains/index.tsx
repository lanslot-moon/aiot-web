import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import useSWR, { SWRConfig } from 'swr';
import { History, Plus, Thermometer } from 'lucide-react';
import { ProjectWorkspaceShell } from '@/components/open-platform/project-workspace-shell';
import { BreadcrumbTrail } from '@/layouts/full/shared/breadcrumb/BreadcrumbComp';
import { useIam } from '@/context/iam-context/identity';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ExecutionHistoryDialog } from '@/components/rule-engine/execution-history';
import { RuleEditor, RuleViewer } from '@/components/rule-engine/rule-editor';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { GatewayDataTable } from '@/components/tables/data-table/DataTable';
import { formatDateTime } from '@/lib/date-time';
import { RuleStatus } from '@/components/rule-engine/rule-status';
import { preset } from '@/components/rule-engine/graph';
import { pagePath, ruleRequest, type Page, type Rule } from '@/api/rule-engine/client';

const lifecycleOptions = [
  { value: 'ALL', label: '全部生命周期' },
  { value: 'DRAFT', label: '未启用' },
  { value: 'ENABLED', label: '已启用' },
  { value: 'DISABLED', label: '已停用' },
];
const pageSizes = [10, 30, 50].map((size) => ({ value: String(size), label: size + ' 条 / 页' }));

function Workspace({ projectId, ruleId }: { projectId: string; ruleId?: string }) {
  const [params, setParams] = useSearchParams();
  const historyRuleId = !ruleId ? params.get('history') : null;
  const [query, setQuery] = useState({ keyword: '', status: '' });
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [history, setHistory] = useState<string[]>(['']);
  const [pageSize, setPageSize] = useState('30');
  const cursor = history[history.length - 1];
  const isNew = ruleId === 'new';
  const base = '/projects/' + encodeURIComponent(projectId) + '/rule-chains';
  const viewPath = (id: string) => base + '/' + encodeURIComponent(id) + '?mode=view';
  const listPath = pagePath('rules', cursor, {
    pageSize,
    ...(query.keyword && { keyword: query.keyword }),
    ...(query.status && { status: query.status }),
  });
  const list = useSWR(!ruleId ? [projectId, listPath] : null, () =>
    ruleRequest<Page<Rule>>(projectId, listPath),
  );
  const selectedRule = list.data?.items.find(row => row.ruleId === historyRuleId);
  const detailId = ruleId ?? (selectedRule ? null : historyRuleId);
  function selectHistory(id: string | null) {
    const next = new URLSearchParams(params);
    if (id) next.set('history', id);
    else next.delete('history');
    setParams(next, { replace: true, preventScrollReset: true });
  }
  const detail = useSWR(
    detailId && !isNew ? [projectId, 'rule', detailId] : null,
    () => ruleRequest<Rule>(projectId, 'rules/' + encodeURIComponent(detailId!)),
    { revalidateOnFocus: false },
  );
  if (isNew)
    return <RuleEditor projectId={projectId} initial={preset(params.get('example') === 'pump')} />;
  if (ruleId) {
    if (detail.error && !detail.data)
      return (
        <p role="alert">
          {detail.error.message}{' '}
          <Button variant="outline" onClick={() => void detail.mutate()}>
            重新加载
          </Button>
        </p>
      );
    if (detail.data && params.get('mode') === 'view')
      return <RuleViewer projectId={projectId} rule={detail.data} />;
    return detail.data ? (
      <RuleEditor projectId={projectId} initial={detail.data} existing={detail.data} />
    ) : (
      <p>正在读取规则草稿…</p>
    );
  }
  return (
    <section className="grid min-w-0 gap-4" aria-label="规则引擎">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <form
          className="flex min-w-0 flex-auto flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            setQuery({
              keyword: String(fields.get('keyword')).trim(),
              status: selectedStatus === 'ALL' ? '' : selectedStatus,
            });
            setHistory(['']);
          }}
          onReset={() => {
            setSelectedStatus('ALL');
            setQuery({ keyword: '', status: '' });
            setHistory(['']);
          }}
        >
          <Input
            type="search"
            name="keyword"
            defaultValue={query.keyword}
            maxLength={128}
            aria-label="规则关键字"
            placeholder="搜索名称、描述或规则 ID"
            className="w-full sm:w-80"
          />
          <Select
            value={selectedStatus}
            items={lifecycleOptions}
            onValueChange={(value) => setSelectedStatus(value ?? 'ALL')}
          >
            <SelectTrigger aria-label="生命周期" className="rule-filter-field">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="start" alignItemWithTrigger={false} className="min-w-0!">
              {lifecycleOptions.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="submit" size="sm">
            查询
          </Button>
          <Button type="reset" size="sm" variant="outline">
            重置
          </Button>
        </form>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" render={<Link to={base + '/new?example=pump'} />}>
            <Thermometer /> 使用冷却泵示例
          </Button>
          <Button render={<Link to={base + '/new'} />}>
            <Plus /> 新建规则链
          </Button>
        </div>
      </div>
      <section aria-label="项目规则链" aria-busy={list.isLoading}>
        {list.error ? (
          <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
            {list.error.message}
            <Button variant="outline" onClick={() => void list.mutate()}>
              重新加载
            </Button>
          </p>
        ) : (
          <GatewayDataTable<Rule>
            rows={list.data?.items ?? []}
            emptyMessage={
              list.isLoading
                ? '正在读取规则链…'
                : query.keyword || query.status
                  ? '没有符合条件的规则链'
                  : '暂无规则链'
            }
            columns={[
              {
                label: '规则名称',
                render: (row) => (
                  <Link
                    className="font-medium underline-offset-4 hover:underline"
                    to={viewPath(row.ruleId)}
                  >
                    {row.name}
                  </Link>
                ),
              },
              {
                label: '规则 ID',
                render: (row) => (
                  <span className="font-mono text-xs text-muted-foreground">{row.ruleId}</span>
                ),
              },
              {
                label: '描述',
                render: (row) => row.description ? (
                  <Popover>
                    <PopoverTrigger
                      aria-label={`查看「${row.name}」的完整描述`}
                      className="block max-w-72 cursor-pointer truncate rounded-sm text-left underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      {row.description}
                    </PopoverTrigger>
                    <PopoverContent side="top" align="start" aria-label="规则描述"
                      className="max-w-[calc(100vw-2rem)] whitespace-pre-wrap wrap-anywhere">
                      {row.description}
                    </PopoverContent>
                  </Popover>
                ) : '—',
              },
              { label: '生命周期', render: (row) => <RuleStatus status={row.status} /> },
              {
                label: '创建时间',
                render: (row) => (
                  <span className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateTime(row.createdTime)}
                  </span>
                ),
              },
              {
                label: '修改时间',
                render: (row) => (
                  <span className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateTime(row.updatedTime)}
                  </span>
                ),
              },
              {
                label: '操作',
                render: (row) => (
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      nativeButton={false}
                      aria-label={`查看规则：${row.name}`}
                      render={<Link to={viewPath(row.ruleId)} />}
                    >
                      查看
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      nativeButton={false}
                      aria-label={`编辑规则：${row.name}`}
                      render={<Link to={base + '/' + encodeURIComponent(row.ruleId)} />}
                    >
                      编辑
                    </Button>
                    <Button size="sm" variant="outline" id={'history-' + row.ruleId} aria-haspopup="dialog"
                      aria-label={`查看「${row.name}」的运行记录`} onClick={() => selectHistory(row.ruleId)}>
                      <History />运行记录
                    </Button>
                  </div>
                ),
              },
            ]}
          />
        )}
      </section>
      <nav
        aria-label="规则链分页"
        className="flex flex-wrap items-center justify-end gap-3 text-sm"
      >
        <span className="text-muted-foreground">
          第 {history.length} 页{list.data && ` · 本页 ${list.data.items.length} 条`}
        </span>
        <Select
          value={pageSize}
          items={pageSizes}
          onValueChange={(value) => {
            if (value) {
              setPageSize(value);
              setHistory(['']);
            }
          }}
        >
          <SelectTrigger aria-label="每页条数" className="rule-filter-field">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="start" alignItemWithTrigger={false} className="min-w-0!">
            {pageSizes.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          size="sm"
          variant="outline"
          disabled={history.length <= 1}
          onClick={() => setHistory([''])}
        >
          首页
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={history.length <= 1}
          onClick={() => setHistory(history.slice(0, -1))}
        >
          上一页
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!list.data?.hasMore || !list.data.nextCursor || !!list.error}
          onClick={() => {
            if (list.data?.nextCursor) setHistory([...history, list.data.nextCursor]);
          }}
        >
          下一页
        </Button>
      </nav>
      {historyRuleId && <ExecutionHistoryDialog key={historyRuleId} projectId={projectId} ruleId={historyRuleId}
        name={selectedRule?.name ?? detail.data?.name ?? historyRuleId} onClose={() => selectHistory(null)}
        finalFocus={() => document.getElementById('history-' + historyRuleId)} />}
    </section>
  );
}

export default function RuleChainsPage() {
  const { projectId = '', ruleId } = useParams();
  const { session } = useIam();
  useEffect(() => {
    document.title = '规则引擎 · AIoT';
  }, []);
  return (
    <div data-fill-page className="flex flex-1 flex-col gap-px bg-border p-px">
      <ProjectWorkspaceShell
        fillHeight
        navigationMode="sidebar"
        activePrimary="rule-chains"
        breadcrumbs={
          <BreadcrumbTrail title="规则引擎" items={[{ title: '项目', to: '/projects' }]} />
        }
      >
        <SWRConfig
          key={[projectId, session?.sessionId, ruleId ?? 'list'].join(':')}
          value={{ provider: () => new Map() }}
        >
          <div className="rule-workspace min-w-0 bg-background">
            <Workspace key={ruleId ?? 'list'} projectId={projectId} ruleId={ruleId} />
          </div>
        </SWRConfig>
      </ProjectWorkspaceShell>
    </div>
  );
}
