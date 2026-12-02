import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { openPlatformPost, OpenPlatformApiError } from '@/context/open-platform-context/project-resources';
import type { CredentialExportTaskView } from '@/types/apps/open-platform';

const reasonLabels: Record<string, string> = {
  CREDENTIAL_DELETED: '凭证已删除',
  CREDENTIAL_KIND_NOT_EXPORTABLE: '该凭证类型不支持导出',
  CREDENTIAL_REVOKED: '凭证已吊销',
  CREDENTIAL_EXPIRED: '凭证已过期',
  CREDENTIAL_STATE_NOT_EXPORTABLE: '当前凭证状态不支持导出',
  CREDENTIAL_FROZEN: '凭证已冻结',
};

interface SkippedItem {
  skipReason: string;
  revocationReason?: string | null;
}

async function readReasons(task: CredentialExportTaskView, signal: AbortSignal) {
  const { downloadUrl } = await openPlatformPost<{ downloadUrl: string }>(
    `/api/v1/credential-exports/${encodeURIComponent(task.exportId)}/skip-report/download-link`, {},
  );
  const response = await fetch(downloadUrl, { signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  if (!response.ok) throw new Error('无法读取报告');

  let items: SkippedItem[];
  if (task.format === 'EXCEL') {
    const { readSheet, parseSheetData } = await import('read-excel-file/browser');
    const rows = await readSheet(await response.blob(), '未导出明细');
    const parsed = parseSheetData<SkippedItem>(rows, {
      skipReason: { column: '未导出原因码', type: String, required: true },
      revocationReason: '凭证吊销原因',
    });
    if (parsed.errors) throw new Error('明细格式无效');
    items = parsed.objects;
  } else {
    const report = await response.json();
    if (report.exportId !== task.exportId || !Array.isArray(report.items)) throw new Error('明细格式无效');
    items = report.items;
  }

  const counts = new Map<string, number>();
  for (const { skipReason, revocationReason } of items) {
    if (typeof skipReason !== 'string' || !skipReason) throw new Error('缺少未导出原因');
    const reason = reasonLabels[skipReason] ?? skipReason;
    const label = revocationReason ? `${reason}（${revocationReason}）` : reason;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  if (!counts.size) throw new Error('报告中没有原因明细');
  return Array.from(counts);
}

export function ExportReasons({ task, canReadReport }: { task: CredentialExportTaskView; canReadReport: boolean }) {
  const [reasons, setReasons] = useState<[string, number][]>([]);
  const [message, setMessage] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function onOpenChange(open: boolean) {
    request.current?.abort();
    setReasons([]);
    setMessage('');
    if (!open) return;
    if (task.status === 'FAILED') {
      setMessage(task.failureCode ? `失败原因码：${task.failureCode}` : '任务未记录具体失败原因。');
    } else if (!task.skipReportObjectKey) {
      setMessage('该任务没有未导出明细报告。');
    } else if (!canReadReport) {
      setMessage('当前产品状态不允许读取未导出明细。');
    } else if (task.retentionUntil == null || task.retentionUntil <= Date.now()) {
      setMessage('报告查看期限已结束。');
    } else {
      const controller = new AbortController();
      request.current = controller;
      try {
        const result = await readReasons(task, controller.signal);
        if (!controller.signal.aborted) setReasons(result);
      } catch (error) {
        if (!controller.signal.aborted) {
          setMessage(error instanceof OpenPlatformApiError ? error.message : '未能读取原因，可重试或下载未导出明细。');
        }
      }
    }
  }

  return (
    <Dialog onOpenChange={(open) => void onOpenChange(open)}>
      <DialogTrigger render={<Button type="button" size="sm" variant="link" className="h-auto! p-0! text-xs" />}>查看原因</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{task.status === 'FAILED' ? '导出失败原因' : '未导出原因'}</DialogTitle>
          <DialogDescription>任务号 {task.exportId}</DialogDescription>
        </DialogHeader>
        {reasons.length ? <dl className="max-h-72 space-y-2 overflow-y-auto">
          {reasons.map(([label, count]) => <div key={label} className="flex justify-between gap-4">
            <dt className="min-w-0 break-words">{label}</dt><dd className="shrink-0 tabular-nums">{count} 项</dd>
          </div>)}
        </dl> : <p role="status">{message || '正在读取原因…'}</p>}
      </DialogContent>
    </Dialog>
  );
}
