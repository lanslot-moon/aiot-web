import { useState } from 'react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { CalendarDays, Check, ChevronRight, Ellipsis, FlaskConical, History, List, Search, Settings2, Trash2, Zap } from 'lucide-react';
import useSWR, { type SWRResponse } from 'swr';
import { Button } from '@/components/ui/button';
import { GatewayDataTable } from '@/components/tables/data-table/DataTable';
import { RuleStatus } from './rule-status';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { VersionCanvas } from './flow-canvas';
import { initialSample } from './simulation-sample';
import { SimulationForm } from './simulation-form';
import { PublishDraftDialog } from './publish-draft-dialog';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { formatDateTime } from '@/lib/date-time';
import {
  pagePath,
  ruleRequest,
  type Decision,
  type Execution,
  type Page,
  type Rule,
  type SimulationStep,
  type Version,
} from '@/api/rule-engine/client';
import { ExecutionHistoryList } from './execution-history-list';


const panelActions = [
  ['simulate', '测试草稿', FlaskConical],
  ['versions', '版本管理', History],
  ['history', '查看运行记录', List],
] as const;
type Tab = (typeof panelActions)[number][0];
type Issue = { path: string; message: string; code: string };

const skipReasons: Record<string, string> = {
  OUTSIDE_EFFECTIVE_PERIOD: '不在生效时段',
  PROPERTY_NOT_SUBSCRIBED: '未订阅该上报属性',
};

export function RunPanel({
  projectId,
  rule,
  dirty,
  saving,
  firstPage,
  publishedVersion,
  onPublished,
  onSettings,
  onDeleted,
  onActivation,
  onTrace,
}: {
  projectId: string;
  rule: Rule;
  dirty: boolean;
  saving: boolean;
  firstPage: SWRResponse<Page<Version>>;
  publishedVersion?: Version;
  onPublished: (version: Version) => void;
  onSettings: () => void;
  onDeleted: () => void;
  onActivation: (current: Rule) => void;
  onTrace: (decision?: Decision) => void;
}) {
  const [tab, setTab] = useState<Tab | null>(null);
  const [validating, setValidating] = useState(false);
  const [issues, setIssues] = useState<Issue[]>();
  const [sample, setSample] = useState(() => initialSample(rule));
  const [steps, setSteps] = useState<SimulationStep[]>();
  const [device, setDevice] = useState('');
  const [deviceFilter, setDeviceFilter] = useState('');
  const [cursor, setCursor] = useState('');
  const [preview, setPreview] = useState<Version>();
  const [versionCursor, setVersionCursor] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const id = encodeURIComponent(rule.ruleId);
  const versionsBase = 'rules/' + id + '/versions';
  const versionsPath = pagePath(versionsBase, versionCursor);
  const otherPage = useSWR(tab === 'versions' && versionCursor ? [projectId, versionsPath] : null, () =>
    ruleRequest<Page<Version>>(projectId, versionsPath),
  );
  const versions = versionCursor ? otherPage : firstPage;
  const [deleteTarget, setDeleteTarget] = useState<Rule>();
  const canDelete = !busy && !saving && rule.status !== 'ENABLED';
  const canPublish = !!firstPage.data && !publishedVersion && !dirty && !saving && !busy;
  function isActive(version: Version) {
    return rule.status === 'ENABLED' && rule.activeVersionId === version.versionId;
  }
  function openVersion(version: Version) {
    setError('');
    setIssues(undefined);
    setPreview(version);
    setTab('versions');
  }
  function openPanel(key: Tab) {
    setError('');
    setIssues(undefined);
    setPreview(undefined);
    if (key === 'versions') setVersionCursor('');
    setTab(key);
  }
  const historyPath = pagePath('executions', cursor, {
    ruleId: rule.ruleId,
    ...(deviceFilter ? { deviceId: deviceFilter } : {}),
  });
  const history = useSWR(tab === 'history' ? [projectId, historyPath] : null, () =>
    ruleRequest<Page<Execution>>(projectId, historyPath),
  );
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setIssues(undefined);
    setError('');
    try {
      await task();
    } catch (e) {
      const message = e instanceof Error ? e.message : '操作失败';
      if (tab) setError(message);
      else toast.error(message);
    } finally {
      setBusy(false);
    }
  }
  function validateDraft() {
    return ruleRequest<{ issues: Issue[] }>(projectId, 'rules/' + id + '/validations', 'POST');
  }
  async function runWithValidatedDraft(task: () => Promise<void>) {
    await run(async () => {
      setValidating(true);
      try {
        const { issues } = await validateDraft();
        if (issues.length) {
          setIssues(issues);
          return;
        }
      } finally {
        setValidating(false);
      }
      await task();
    });
  }
  async function activate(version: string, enabled: boolean) {
    await ruleRequest(
      projectId,
      'rules/' + id + '/activation',
      'PUT',
      {
        enabled,
        versionId: version,
        expectedGeneration: rule.generation,
        inFlightPolicy: 'DRAIN',
      },
    );
    try {
      onActivation(await ruleRequest<Rule>(projectId, 'rules/' + id));
    } catch {
      throw new Error('启停操作已提交，读取最新状态失败，请刷新页面');
    }
  }
  const nodeNames = new Map(rule.definition.nodes.map(node => [node.nodeId, node.name]));

  const content = (
    <>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {tab === 'simulate' && dirty && (
        <p role="status" className="text-sm text-muted-foreground">
          请先保存草稿。
        </p>
      )}
      {validating && <p role="status">正在校验草稿…</p>}
      {issues && !dirty && (
        <div role="alert" className="space-y-1 text-sm text-destructive">
          <p>草稿校验未通过，请修正后重试。</p>
          <ul className="list-disc space-y-1 pl-5">
            {issues.map((issue, i) => <li key={i}>{issue.path} · {issue.message}</li>)}
          </ul>
        </div>
      )}
      {tab === 'simulate' && (
        <div className="space-y-3 py-2">
          {(!steps || dirty) ? (
            <SimulationForm sample={sample} onChange={setSample} busy={busy} validating={validating} dirty={dirty}
              onRun={input => {
                onTrace();
                void runWithValidatedDraft(async () => {
                  const result = await ruleRequest<{ steps: SimulationStep[] }>(
                    projectId, 'simulations', 'POST', { ...input, ruleId: rule.ruleId },
                  );
                  setSteps(result.steps);
                });
              }}
            />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 pb-1 text-sm">
              <div role="status" className="flex items-center gap-2.5">
                <span className="grid size-8 place-items-center rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"><Check aria-hidden="true" className="size-4" /></span>
                <div>
                  <h3 className="font-semibold">试算完成</h3>
                  <p className="text-muted-foreground">{steps.length} 个步骤 · {steps.reduce((total, step) => total + step.plans.length, 0)} 个预计动作</p>
                </div>
              </div>
              <Button size="sm" variant="outline" className="text-sm" onClick={() => { setSteps(undefined); onTrace(); }}>修改样本再试</Button>
            </div>
          )}
          {!dirty && steps?.length === 0 && (
            <p role="status" className="text-sm text-muted-foreground">
              没有产生执行步骤。请核对样本事件、属性标识和规则触发条件。
            </p>
          )}
          {!dirty && steps && steps.length > 0 && (
            <div className="@container overflow-hidden rounded-lg border text-sm">
                <ol aria-label="试算步骤">
                  {steps.map((step, i) => {
                    const timestamp = formatDateTime(step.time);
                    const [date, time] = timestamp.split(' ');
                    const newDay = i === 0 || date !== formatDateTime(steps[i - 1].time).split(' ')[0];
                    const nodes = step.decision.path.map(visit => nodeNames.get(visit.nodeId) ?? visit.nodeId);
                    const reason = step.decision.condition.reason;
                    const skipped = step.decision.condition.type === 'SKIPPED';
                    const label = skipped ? (reason ? `已跳过 · ${skipReasons[reason] ?? reason}` : '已跳过') : nodes[nodes.length - 1] ?? '未经过规则节点';
                    const type = step.deadline ? '到期检查' : '设备样本';
                    return (
                      <li key={i}>
                        {newDay && (
                          <div className="flex items-center justify-between border-y border-border/60 bg-muted/45 px-3 py-1.5 text-muted-foreground first:border-t-0">
                            <span className="flex items-center gap-2 font-medium tabular-nums"><CalendarDays aria-hidden="true" className="size-3.5" />{date}</span>
                            <span className="mr-5">预计动作</span>
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={!nodes.length}
                          className="group flex min-h-10 w-full items-center gap-2 px-3 text-left transition-colors enabled:hover:bg-muted/60 focus-visible:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring @lg:gap-3"
                          onClick={() => { onTrace(step.decision); setTab(null); }}
                        >
                          <span aria-hidden="true" className="relative grid w-3.5 shrink-0 self-stretch place-items-center before:absolute before:inset-y-0 before:w-px before:bg-border">
                            <span className={step.plans.length ? 'relative size-2 rounded-full bg-emerald-600 ring-2 ring-background dark:bg-emerald-400' : 'relative size-2 rounded-full border border-muted-foreground/50 bg-background'} />
                          </span>
                          <span title={timestamp} className="shrink-0 tabular-nums text-muted-foreground">{time ?? timestamp}</span>
                          <span className="sr-only @sm:not-sr-only @sm:shrink-0 @sm:text-muted-foreground">{type}</span>
                          <span className={skipped ? 'min-w-0 flex-1 py-1 text-muted-foreground' : 'min-w-0 flex-1 truncate font-medium'}
                            title={skipped ? label : nodes.join(' → ')}>{label}</span>
                          {step.plans.length > 0 ? (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 font-medium tabular-nums text-emerald-700 dark:text-emerald-300">
                              <Zap aria-hidden="true" className="size-3" />{step.plans.length}<span className="sr-only"> 个预计动作</span>
                            </span>
                          ) : <span className="px-2 text-muted-foreground/70"><span aria-hidden="true">—</span><span className="sr-only">0 个预计动作</span></span>}
                          {nodes.length > 0 ? <>
                            <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground/60 group-hover:text-foreground" />
                            <span className="sr-only">在画布查看路径</span>
                          </> : <span aria-hidden="true" className="w-3.5 shrink-0" />}
                        </button>
                      </li>
                    );
                  })}
                </ol>
            </div>
          )}
        </div>
      )}
      {tab === 'versions' && preview && (
        <section className="grid gap-4">
          <Button className="justify-self-start" variant="ghost" size="sm" onClick={() => setPreview(undefined)}>← 返回版本管理</Button>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-medium">版本 {preview.versionNumber}</h3>
            {isActive(preview) ? <RuleStatus status="ENABLED" /> : (
              <Button size="sm" disabled={busy || saving} onClick={() => void run(() => activate(preview.versionId, true))}>激活此版本</Button>
            )}
          </div>
          <VersionCanvas key={preview.versionId} version={preview} />
        </section>
      )}
      {tab === 'versions' && !preview && (
        <div className="space-y-3 py-2">
          {versions.isLoading && <p>正在加载版本…</p>}
          {versions.error && <p role="alert">{versions.error.message}</p>}
          {versions.data && <GatewayDataTable
            rows={versions.data.items}
            emptyMessage="还没有已发布版本。"
            columns={[
              { label: '名称', render: v => <span className="font-medium">{rule.name} · V{v.versionNumber}</span> },
              { label: '发布时间', render: v => formatDateTime(v.createdTime) },
              { label: '状态', render: v => <RuleStatus status={rule.activeVersionId === v.versionId ? rule.status : 'DRAFT'} /> },
              { label: '操作', render: v => (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => openVersion(v)}>查看</Button>
                  {!isActive(v) && <Button size="sm" variant="outline" disabled={busy || saving} onClick={() => void run(() => activate(v.versionId, true))}>激活</Button>}
                  <Button size="sm" variant={isActive(v) ? 'default' : 'outline'} disabled={!isActive(v) || busy || saving} onClick={() => void run(() => activate(v.versionId, false))}>停用</Button>
                </div>
              ) },
            ]}
          />}
          <Pager
            cursor={versionCursor}
            next={versions.data?.nextCursor}
            onChange={setVersionCursor}
          />
        </div>
      )}
      {tab === 'history' && (
        <div className="space-y-3 text-sm">
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const nextFilter = device.trim();
              if (nextFilter === deviceFilter && !cursor) {
                void history.mutate();
              } else {
                setDeviceFilter(nextFilter);
                setCursor('');
              }
            }}
          >
            <InputGroup className="h-9! flex-1 rounded-lg!">
              <InputGroupAddon><Search aria-hidden className="size-4" /></InputGroupAddon>
              <InputGroupInput aria-label="设备编号" placeholder="按设备编号筛选"
                value={device} onChange={(e) => setDevice(e.target.value)} />
            </InputGroup>
            <Button type="submit" variant="outline" className="shrink-0">查询记录</Button>
          </form>
          {history.isLoading && <p role="status" className="py-6 text-center text-muted-foreground">正在加载运行记录…</p>}
          {history.error && <p role="alert" className="text-destructive">{history.error.message}</p>}
          {history.data?.items.length === 0 && (
            <p role="status" className="rounded-lg border border-dashed py-8 text-center text-muted-foreground">
              {deviceFilter ? '未找到这台设备的运行记录' : '暂无运行记录'}
            </p>
          )}
          {!!history.data?.items.length && (
            <ExecutionHistoryList rows={history.data.items} versions={firstPage.data} projectId={projectId} ruleId={rule.ruleId} />
          )}
          <Pager cursor={cursor} next={history.data?.nextCursor} onChange={setCursor} />
        </div>
      )}
    </>
  );
  return (
    <div role="group" aria-label="调试与运行" className="flex flex-wrap items-center gap-2">
      <PublishDraftDialog
        name={rule.name}
        disabled={!canPublish}
        validate={validateDraft}
        publish={async () => {
          const version = await ruleRequest<Version>(projectId, versionsBase, 'POST', {
            expectedRevision: rule.draftRevision,
          });
          onPublished(version);
          return version;
        }}
        refreshVersions={() => firstPage.mutate(
          () => ruleRequest<Page<Version>>(projectId, pagePath(versionsBase)),
          { revalidate: false },
        )}
      />
      {!firstPage.data && firstPage.error && <Button variant="outline" disabled={firstPage.isValidating} onClick={() => void firstPage.mutate()}>重新读取版本</Button>}
      <Button variant="outline" disabled={busy || saving} onClick={() => openPanel('versions')}>
        <History />版本管理
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="更多操作" title="更多操作" disabled={busy || saving} />}>
          <Ellipsis />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={onSettings}><Settings2 />规则设置</DropdownMenuItem>
          {panelActions.filter(([key]) => key !== 'versions').map(([key, label, Icon]) => (
            <DropdownMenuItem key={key} disabled={key === 'simulate' && dirty} onClick={() => openPanel(key)}>
              <Icon />{label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" disabled={!canDelete} onClick={() => setDeleteTarget(rule)}>
            <Trash2 />{rule.status === 'ENABLED' ? '删除规则链（需先停用）' : '删除规则链'}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={!!deleteTarget} onOpenChange={open => { if (!open) setDeleteTarget(undefined); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除规则链「{deleteTarget?.name}」？</AlertDialogTitle>
            <AlertDialogDescription>删除后，这条规则链将从项目列表中移除。{dirty && '当前未保存的修改也将丢失。'}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={!canDelete} onClick={() => {
              if (!deleteTarget) return;
              setDeleteTarget(undefined);
              void run(async () => {
                await ruleRequest<void>(projectId, `rules/${id}?revision=${deleteTarget.revision}`, 'DELETE');
                toast.success('规则链已删除');
                onDeleted();
              });
            }}>确认删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Sheet open={tab !== null} onOpenChange={open => { if (!open) setTab(null); }}>
          <SheetContent style={{ width: tab === 'versions' && preview ? 'min(100%, 70rem)' : 'min(100%, 44rem)', maxWidth: '100%' }} className="gap-0">
            <SheetHeader className="border-b pr-12">
              <SheetTitle>{tab === 'history' ? '运行记录' : panelActions.find(([key]) => key === tab)?.[1]}</SheetTitle>
              {tab === 'history' && <SheetDescription>{rule.name}</SheetDescription>}
            </SheetHeader>
            <div className="min-h-0 overflow-y-auto p-4">
              {content}
            </div>
          </SheetContent>
        </Sheet>
    </div>
  );
}

export function Pager({
  cursor,
  next,
  onChange,
}: {
  cursor: string;
  next?: string | null;
  onChange: (cursor: string) => void;
}) {
  return cursor || next ? (
    <div className="flex gap-2">
      <Button size="sm" variant="outline" disabled={!cursor} onClick={() => onChange('')}>
        首页
      </Button>
      <Button size="sm" variant="outline" disabled={!next} onClick={() => next && onChange(next)}>
        下一页
      </Button>
    </div>
  ) : null;
}
