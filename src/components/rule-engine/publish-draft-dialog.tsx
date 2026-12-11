import { useState } from 'react';
import { Check, GitBranch, Info, LoaderCircle, Rocket, TriangleAlert, X } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import './publish-draft-dialog.css';

const labels = ['校验草稿', '创建版本', '更新版本列表'] as const;
type Progress =
  | { status: 'ready' }
  | { status: 'running'; step: number }
  | { status: 'failed'; step: number; messages: string[] }
  | { status: 'done'; version: number };

export function PublishDraftDialog({ name, disabled, validate, publish, refreshVersions }: {
  name: string;
  disabled: boolean;
  validate: () => Promise<{ issues: { path: string; message: string }[] }>;
  publish: () => Promise<{ versionNumber: number }>;
  refreshVersions: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [progress, setProgress] = useState<Progress>({ status: 'ready' });
  const running = progress.status === 'running';
  const current = progress.status === 'done' ? labels.length : progress.status === 'ready' ? -1 : progress.step;

  async function confirm() {
    if (disabled || progress.status !== 'ready') return;
    let step = 0;
    setProgress({ status: 'running', step });
    try {
      const { issues } = await validate();
      if (issues.length) {
        setProgress({ status: 'failed', step, messages: issues.map(issue => `${issue.path} · ${issue.message}`) });
        return;
      }
      step = 1;
      setProgress({ status: 'running', step });
      const version = await publish();
      step = 2;
      setProgress({ status: 'running', step });
      await refreshVersions();
      setProgress({ status: 'done', version: version.versionNumber });
    } catch (error) {
      setProgress({ status: 'failed', step, messages: [error instanceof Error ? error.message : '请求失败，请稍后重试。'] });
    }
  }

  let title = '发布规则草稿';
  if (running) title = '正在' + labels[progress.step] + '…';
  if (progress.status === 'done') title = `已发布版本 ${progress.version}`;
  if (progress.status === 'failed') {
    title = ['草稿校验失败', '创建版本失败', '已发布，版本列表更新失败'][progress.step];
  }

  return (
    <AlertDialog open={open} onOpenChange={next => {
      if (running) return;
      if (next) setProgress({ status: 'ready' });
      setOpen(next);
    }}>
      <AlertDialogTrigger disabled={disabled} render={<Button />}>
        <Rocket />发布草稿
      </AlertDialogTrigger>
      <AlertDialogContent className="rule-publish-dialog">
        <div className="rule-publish-heading">
          <div className="rule-publish-symbol" data-outcome={progress.status}>
            {progress.status === 'failed' ? <TriangleAlert /> : progress.status === 'done' ? <Check /> : <Rocket />}
          </div>
          <div className="min-w-0">
            <AlertDialogTitle aria-live="polite" className="rule-publish-title">{title}</AlertDialogTitle>
            <AlertDialogDescription className="rule-publish-name"><GitBranch aria-hidden="true" />{name}</AlertDialogDescription>
          </div>
        </div>
        <ol aria-label="发布进度" className="rule-publish-track">
          {labels.map((label, index) => {
            const complete = index < current;
            const active = index === current && running;
            const failed = index === current && progress.status === 'failed';
            const status = complete ? '已完成' : active ? '进行中' : failed ? '失败' : '待执行';
            return (
              <li key={label} aria-current={active ? 'step' : undefined}
                data-state={complete ? 'complete' : active ? 'active' : failed ? 'failed' : 'pending'}>
                <span aria-hidden="true" className="rule-publish-marker">
                  {complete ? <Check className="size-4" /> : active ? <LoaderCircle className="size-4 motion-safe:animate-spin" />
                    : failed ? <X className="size-4" /> : index + 1}
                </span>
                <span>
                  {label}<span className="sr-only">，{status}</span>
                </span>
              </li>
            );
          })}
        </ol>
        {progress.status === 'failed' && (
          <ul role="alert" className="max-h-40 list-disc space-y-1 overflow-y-auto rounded-md bg-destructive/5 py-2 pr-3 pl-7 text-sm wrap-anywhere text-destructive">
            {progress.messages.map((message, index) => <li key={index}>{message}</li>)}
          </ul>
        )}
        <p className="rule-publish-note"><Info aria-hidden="true" />在版本管理中激活后，新版本才会生效。</p>
        <div className="rule-publish-footer">
          {progress.status === 'ready' ? <>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirm()} disabled={disabled}>确认发布</AlertDialogAction>
          </> : <AlertDialogCancel disabled={running}>{running ? '发布中…' : progress.status === 'done' ? '完成' : '关闭'}</AlertDialogCancel>}
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
