import { useState } from 'react';
import useSWRImmutable from 'swr/immutable';
import { CalendarDays, ChevronDown, Expand, Fingerprint } from 'lucide-react';
import { pagePath, ruleRequest, type Execution, type Page, type RuleNode, type Version } from '@/api/rule-engine/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { CopyIdButton } from '@/components/open-platform/copy-id-button';
import { formatDateTime } from '@/lib/date-time';
import { cn } from '@/lib/utils';
import { portLabels } from './graph';
import { VersionCanvas } from './flow-canvas';
import { ExecutionNodeDetails } from './execution-evidence';

const outcomes: Record<string, { label: string; color: string }> = {
  MATCHED: { label: '已命中', color: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' },
  NOT_MATCHED: { label: '未命中', color: 'bg-muted text-muted-foreground' },
  SKIPPED: { label: '已跳过', color: 'bg-muted text-muted-foreground' },
  COLLECTING: { label: '采样中', color: 'bg-amber-500/10 text-amber-800 dark:text-amber-300' },
  ERROR: { label: '计算出错', color: 'bg-destructive/10 text-destructive' },
};

const branchColors: Record<string, string> = {
  ASSERT: 'text-red-700 dark:text-red-300',
  RESOLVE: 'text-teal-700 dark:text-teal-300',
};

const recordColumns = 'grid grid-cols-[7rem_minmax(9rem,1fr)_minmax(12rem,1.25fr)_4rem_1rem] items-center gap-2 px-3';

function RecordedVersion({ row, version }: { row: Execution; version?: Version }) {
  const renderNodeDetails = (node: RuleNode) => <ExecutionNodeDetails row={row} node={node} />;
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <h4 className="font-medium">执行线路图</h4>
        <span className="text-xs text-muted-foreground">经过 {row.decision.path.length} 个节点{version && ` · 版本 ${version.versionNumber}`}</span>
      </div>
      {version ? (
        <Dialog>
          <VersionCanvas version={version} trace={row.decision} renderNodeDetails={renderNodeDetails}
            extraControls={
              <DialogTrigger className="react-flow__controls-button" aria-label="放大查看执行线路图" title="放大查看执行线路图">
                <Expand aria-hidden className="fill-none" />
              </DialogTrigger>
            } />
          <DialogContent className="rule-execution-dialog grid-rows-[auto_minmax(0,1fr)] gap-3 p-3 sm:p-5">
            <DialogTitle className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pr-8">
              执行线路图
              <span className="text-xs font-normal text-muted-foreground">版本 {version.versionNumber} · {formatDateTime(row.occurredAt)}</span>
            </DialogTitle>
            <VersionCanvas version={version} trace={row.decision} renderNodeDetails={renderNodeDetails} fillSpace />
          </DialogContent>
        </Dialog>)
        : <p role="status" className="text-muted-foreground">找不到此次执行的发布版本，无法还原线路图。</p>}
    </div>
  );
}

// 版本接口按游标分页。只为展开的记录读取尚未缓存的页，命中后停止。
function HistoricalDiagram({ projectId, ruleId, cursor, row }: {
  projectId: string; ruleId: string; cursor?: string | null; row: Execution;
}) {
  const path = pagePath('rules/' + encodeURIComponent(ruleId) + '/versions', cursor);
  const { data, error, mutate } = useSWRImmutable([projectId, path],
    ([project, url]) => ruleRequest<Page<Version>>(project, url));
  const version = data?.items.find(item => item.versionId === row.versionId);
  if (version) return <RecordedVersion version={version} row={row} />;
  if (error) return <div role="alert" className="flex items-center gap-2 text-sm">
    读取历史版本失败<Button size="sm" variant="outline" onClick={() => void mutate()}>重试</Button>
  </div>;
  if (!data) return <p role="status" className="text-muted-foreground">正在读取历史版本…</p>;
  if (data.nextCursor) return <HistoricalDiagram projectId={projectId} ruleId={ruleId} cursor={data.nextCursor} row={row} />;
  return <RecordedVersion row={row} />;
}

type HistoryProps = { projectId: string; ruleId: string; versions?: Page<Version> };

export function ExecutionDetails({ row, projectId, ruleId, versions }: HistoryProps & { row: Execution }) {
  const version = versions?.items.find(item => item.versionId === row.versionId);
  return <div className="space-y-3">
      {version || (versions && !versions.nextCursor) ? <RecordedVersion version={version} row={row} />
        : <HistoricalDiagram projectId={projectId} ruleId={ruleId} cursor={versions?.nextCursor} row={row} />}
    <details className="group/ids border-t border-border/65 pt-2">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded text-xs text-muted-foreground hover:text-foreground focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <Fingerprint aria-hidden className="size-3.5" />执行与版本 ID
        <ChevronDown aria-hidden className="size-3 transition-transform group-open/ids:rotate-180" />
      </summary>
      <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-md bg-muted/45 px-2.5 py-2">
      <dt className="text-muted-foreground">执行 ID</dt>
      <dd className="flex items-center gap-1"><code className="break-all text-xs">{row.executionId}</code><CopyIdButton value={row.executionId} label="执行 ID" /></dd>
      <dt className="text-muted-foreground">版本 ID</dt>
      <dd className="flex items-center gap-1"><code className="break-all text-xs">{row.versionId}</code><CopyIdButton value={row.versionId} label="版本 ID" /></dd>
      </dl>
    </details>
  </div>;
}

export function OutcomeBadge({ row }: { row: Execution }) {
  const { condition } = row.decision;
  const outcome = outcomes[condition.type];
  return (
    <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-medium', outcome?.color ?? 'bg-muted text-muted-foreground')}>
      {outcome?.label ?? condition.type}
    </span>
  );
}

export function ExecutionHistoryList({ rows, versions, projectId, ruleId }: {
  rows: Execution[]; versions?: Page<Version>; projectId: string; ruleId: string;
}) {
  const [expanded, setExpanded] = useState<string>();
  const snapshots = new Map(versions?.items.map(version => [version.versionId, version]));
  return (
    <div className="@container overflow-x-auto rounded-lg border">
    <ol aria-label="运行记录" className="min-w-[37rem] divide-y text-sm">
      {rows.map((row, index) => {
        const [day, time] = formatDateTime(row.occurredAt).split(' ');
        const newDay = !index || day !== formatDateTime(rows[index - 1].occurredAt).split(' ')[0];
        const version = snapshots.get(row.versionId);
        const { path } = row.decision;
        const last = path[path.length - 1];
        const endpoint = last ? version?.definition.nodes.find(node => node.nodeId === last.nodeId)?.name ?? last.nodeId : '未经过节点';
        const isOpen = expanded === row.executionId;
        const transition = path.find(visit => visit.port === 'ASSERT' || visit.port === 'RESOLVE')?.port;
        return (
          <li key={row.executionId}>
            {newDay && (
              <div className={cn(recordColumns, 'border-b bg-muted/45 py-1.5 text-xs font-medium text-muted-foreground')}>
                <span className="flex items-center gap-1.5 tabular-nums"><CalendarDays aria-hidden className="size-3.5" />{day}</span>
                <span>最后节点</span><span>设备 ID</span><span>条件结果</span>
              </div>
            )}
              <button type="button" aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? undefined : row.executionId)}
                className={cn(recordColumns, 'group/run min-h-10 w-full cursor-pointer py-2 text-left transition-colors aria-expanded:bg-muted/45 hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring')}>
                <span className="shrink-0 font-medium tabular-nums">{time ?? '—'}</span>
                <span className="flex min-w-0 items-center gap-1.5">
                  {transition && <span className={cn('shrink-0 text-xs font-medium', branchColors[transition])}>{portLabels[transition]}</span>}
                  <span title={endpoint} className="truncate">{endpoint}</span>
                </span>
                <span title={row.scopeKey} className="truncate text-xs text-muted-foreground">
                    {row.scopeKey === 'rule' ? '规则级' : row.scopeKey}
                </span>
                <span className="justify-self-start whitespace-nowrap"><OutcomeBadge row={row} /></span>
                <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-aria-expanded/run:rotate-180" />
              </button>
              {isOpen && <div className="sticky left-0 w-[100cqw] space-y-2.5 px-3 py-3 @md:px-5">
                <ExecutionDetails row={row} projectId={projectId} ruleId={ruleId} versions={versions} />
              </div>}
          </li>
        );
      })}
    </ol>
    </div>
  );
}
