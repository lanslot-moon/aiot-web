import { useState } from 'react';
import { ChevronDown, FlaskConical, History, Rocket } from 'lucide-react';
import useSWR, { useSWRConfig } from 'swr';
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { VersionCanvas } from './flow-canvas';
import { initialSample } from './simulation-sample';
import { SimulationForm } from './simulation-form';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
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
import { portLabels } from './graph';


type Tab = 'simulate' | 'versions' | 'history';
type Issue = { path: string; message: string; code: string };

export function RunPanel({
  projectId,
  rule,
  dirty,
  onActivation,
  onTrace,
}: {
  projectId: string;
  rule: Rule;
  dirty: boolean;
  onActivation: (generation: number, version: string, enabled: boolean) => void;
  onTrace: (decision?: Decision) => void;
}) {
  const { mutate } = useSWRConfig();
  const [releaseAction, setReleaseAction] = useState<'publish' | 'history'>('publish');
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
  const firstPath = pagePath(versionsBase, '');
  const firstPage = useSWR([projectId, firstPath], () => ruleRequest<Page<Version>>(projectId, firstPath));
  const versionsPath = pagePath(versionsBase, versionCursor);
  const otherPage = useSWR(tab === 'versions' && versionCursor ? [projectId, versionsPath] : null, () =>
    ruleRequest<Page<Version>>(projectId, versionsPath),
  );
  const versions = versionCursor ? otherPage : firstPage;
  const matchesRevision = (version: Version) => version.draftRevision === rule.draftRevision;
  const foundOnFirstPage = firstPage.data?.items.some(matchesRevision);
  const remainingCursor = !foundOnFirstPage && firstPage.data?.nextCursor;
  const remaining = useSWR(remainingCursor ? [projectId, versionsBase, remainingCursor, rule.draftRevision] : null, async () => {
    let cursor = remainingCursor;
    while (cursor) {
      const page = await ruleRequest<Page<Version>>(projectId, pagePath(versionsBase, cursor));
      if (page.items.some(matchesRevision)) return true;
      cursor = page.nextCursor;
    }
    return false;
  });
  const publishedDraft = remainingCursor ? remaining.data : foundOnFirstPage;
  const [justPublished, setJustPublished] = useState(false);
  const canPublish = !dirty && !justPublished && publishedDraft === false;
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
      setError(e instanceof Error ? e.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }
  async function runWithValidatedDraft(task: () => Promise<void>) {
    await run(async () => {
      setValidating(true);
      try {
        const { issues } = await ruleRequest<{ issues: Issue[] }>(
          projectId, 'rules/' + id + '/validations', 'POST',
        );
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
    const result = await ruleRequest<{ generation: number }>(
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
    onActivation(result.generation, version, enabled);
  }
  const nodeNames = new Map(rule.definition.nodes.map(node => [node.nodeId, node.name]));

  const selectedAction = canPublish ? releaseAction : 'history';
  const publishing = selectedAction === 'publish';
  const content = (
    <>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {tab !== 'history' && dirty && (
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
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <div role="status">
                <h3 className="font-medium">试算完成</h3>
                <p className="text-xs text-muted-foreground">{steps.length} 个步骤 · {steps.reduce((total, step) => total + step.plans.length, 0)} 个预计动作</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => { setSteps(undefined); onTrace(); }}>修改样本再试</Button>
            </div>
          )}
          {!dirty && steps?.length === 0 && (
            <p role="status" className="text-sm text-muted-foreground">
              没有产生执行步骤。请核对样本事件、属性标识和规则触发条件。
            </p>
          )}
          {!dirty &&
            steps?.map((step, i) => (
              <button
                key={i}
                className="grid w-full min-w-0 grid-cols-1 gap-2 rounded-md border px-4 py-3 text-left text-sm hover:bg-muted"
                onClick={() => {
                  onTrace(step.decision);
                  setTab(null);
                }}
              >
                <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="font-medium">{step.deadline ? '到期检查' : '设备样本'}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{formatDateTime(step.time)}</span>
                </span>
                <span className="min-w-0 wrap-anywhere leading-relaxed">
                  {step.decision.path.map(visit => nodeNames.get(visit.nodeId) ?? visit.nodeId).join(' → ') || '未经过规则节点'}
                </span>
                <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                  <span className="text-muted-foreground">{step.plans.length} 个预计动作</span>
                  <span className="text-primary">在画布查看路径 →</span>
                </span>
              </button>
            ))}
        </div>
      )}
      {tab === 'versions' && preview && (
        <section className="grid gap-4">
          <Button className="justify-self-start" variant="ghost" size="sm" onClick={() => setPreview(undefined)}>← 返回发布历史</Button>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-medium">版本 {preview.versionNumber} · 草稿修订 {preview.draftRevision}</h3>
            {rule.activeVersionId === preview.versionId && rule.status === 'ENABLED' ? <span>当前生效</span> : (
              <Button size="sm" disabled={busy || dirty} onClick={() => void run(() => activate(preview.versionId, true))}>启用此版本</Button>
            )}
          </div>
          <VersionCanvas key={preview.versionId} version={preview} />
        </section>
      )}
      {tab === 'versions' && !preview && (
        <div className="space-y-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            {rule.status === 'ENABLED' && rule.activeVersionId && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void run(() => activate(rule.activeVersionId!, false))}
              >
                停用规则
              </Button>
            )}
          </div>
          {versions.isLoading && <p>正在加载版本…</p>}
          {versions.error && <p role="alert">{versions.error.message}</p>}
          {versions.data?.items.length === 0 && (
            <p className="text-sm text-muted-foreground">还没有已发布版本。</p>
          )}
          {versions.data?.items.map((v) => (
            <div
              key={v.versionId}
              className="flex items-center justify-between gap-2 border-t py-2 text-sm"
            >
              <span className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-medium">版本 {v.versionNumber}</span>
                <span className="text-xs text-muted-foreground">草稿修订 {v.draftRevision}</span>
                <span className="text-xs text-muted-foreground">发布时间 {formatDateTime(v.createdTime)}</span>
              </span>
              <Button size="sm" variant="outline" className="ml-auto" onClick={() => setPreview(v)}>查看流程图</Button>
              {rule.activeVersionId === v.versionId && rule.status === 'ENABLED' ? (
                <span>当前生效</span>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || dirty}
                  onClick={() => void run(() => activate(v.versionId, true))}
                >
                  启用此版本
                </Button>
              )}
            </div>
          ))}
          <Pager
            cursor={versionCursor}
            next={versions.data?.nextCursor}
            onChange={setVersionCursor}
          />
        </div>
      )}
      {tab === 'history' && (
        <div className="space-y-2 py-2">
          <form
            className="flex gap-2"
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
            <Input
              className="rule-filter-field"
              aria-label="设备编号"
              placeholder="按设备编号筛选"
              value={device}
              onChange={(e) => setDevice(e.target.value)}
            />
            <Button variant="outline">查询记录</Button>
          </form>
          {history.isLoading && <p>正在加载执行记录…</p>}
          {history.error && <p role="alert">{history.error.message}</p>}
          {history.data?.items.length === 0 && (
            <p className="text-sm text-muted-foreground">当前条件下没有执行记录。</p>
          )}
          {history.data?.items.map((row) => (
            <details key={row.executionId} className="rounded border p-2 text-sm">
              <summary>
                {formatDateTime(row.occurredAt)} ·{' '}
                {row.decision.condition?.reason ?? row.decision.condition?.type}
              </summary>
              <p className="mt-2 break-all text-muted-foreground">
                执行 {row.executionId} · 版本 {row.versionId}
              </p>
              <ol className="mt-2 space-y-1">
                {row.decision.path.map((visit, i) => (
                  <li key={i}>
                    {visit.nodeId}
                    {visit.port && ' → ' + (portLabels[visit.port] ?? visit.port)}
                  </li>
                ))}
              </ol>
            </details>
          ))}
          <Pager cursor={cursor} next={history.data?.nextCursor} onChange={setCursor} />
        </div>
      )}
    </>
  );
  return (
    <div role="group" aria-label="调试与运行" className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="发布操作" className="inline-flex overflow-hidden rounded-lg">
        <Button className="rounded-none! pr-1.5 shadow-none focus-visible:ring-inset" disabled={busy}

          onClick={() => {
            setPreview(undefined);
            setVersionCursor('');
            setTab('versions');
            setError('');
            setIssues(undefined);
            if (!publishing) return;
            void runWithValidatedDraft(async () => {
              const version = await ruleRequest<Version>(projectId, 'rules/' + id + '/versions', 'POST', {
                expectedRevision: rule.draftRevision,
              });
              setJustPublished(true);
              setPreview(version);
              await mutate([projectId, pagePath('rules/' + id + '/versions', '')]);
            });
          }}>
          {publishing ? <><Rocket />发布草稿</> : <><History />发布历史</>}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button className="rounded-none! px-1.5 shadow-none focus-visible:ring-inset" aria-label="切换发布操作" disabled={busy} />}>
            <ChevronDown />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup value={selectedAction} onValueChange={value => setReleaseAction(value)}>
              <DropdownMenuRadioItem closeOnClick value="publish" disabled={!canPublish}><Rocket />发布草稿</DropdownMenuRadioItem>
              <DropdownMenuRadioItem closeOnClick value="history"><History />发布历史</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {([
        ['simulate', '测试草稿', null, FlaskConical],
        ['versions', '发布历史', null, History],
        ['history', '查看运行记录', '查看此规则实际执行的时间、版本和节点路径。', History],
      ] as const).map(([key, label, description, Icon]) => (
        <Sheet key={key} open={tab === key} onOpenChange={(open) => {
          if (open) {
            setError('');
            setIssues(undefined);
            setPreview(undefined);
            setTab(key);
          } else {
            setTab((current) => current === key ? null : current);
          }
        }}>
          {key !== 'versions' && <SheetTrigger render={<Button disabled={busy} />}>
            <Icon />{label}
          </SheetTrigger>}
          <SheetContent style={key === 'simulate' || key === 'versions' ? { width: key === 'versions' && preview ? 'min(100%, 70rem)' : 'min(100%, 44rem)', maxWidth: '100%' } : undefined} className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
            <SheetHeader className="border-b pr-12">
              <SheetTitle>{label}</SheetTitle>
              {description && <SheetDescription>{description}</SheetDescription>}
            </SheetHeader>
            <div className="min-h-0 overflow-y-auto p-4">
              {tab === key && content}
            </div>
          </SheetContent>
        </Sheet>
      ))}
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
