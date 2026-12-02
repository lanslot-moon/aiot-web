import { useState, type FormEvent } from 'react';
import { Loader2, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { request, OpenPlatformApiError } from '@/api/iam/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { usePermission } from '@/context/iam-context/identity';
import type { CredentialSummaryView, CursorResult } from '@/types/apps/open-platform';

function formatDateTimeInput(value: number) {
  const date = new Date(value);
  return new Date(value - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function CreateRotationDialog({
  credential, projectId, onClose,
}: {
  credential: CredentialSummaryView;
  projectId: string;
  onClose: () => void;
}) {
  const [deadline, setDeadline] = useState(() => formatDateTimeInput(Date.now() + 7 * 24 * 60 * 60 * 1000));
  const [forceRevokeAt, setForceRevokeAt] = useState(() => formatDateTimeInput(Date.now() + 8 * 24 * 60 * 60 * 1000));
  const [gracePeriod, setGracePeriod] = useState('86400');
  const [enforcementMode, setEnforcementMode] = useState<'NORMAL' | 'SECURITY_ENFORCED'>('NORMAL');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const claimDeadline = new Date(deadline).getTime();
    const gracePeriodSeconds = Number(gracePeriod);
    if (!Number.isFinite(claimDeadline) || claimDeadline <= Date.now()) {
      toast.error('领取截止时间必须晚于当前时间。');
      return;
    }
    if (!Number.isInteger(gracePeriodSeconds) || gracePeriodSeconds < 0) {
      toast.error('宽限期需要填写不小于 0 的整数秒数。');
      return;
    }
    if (enforcementMode === 'SECURITY_ENFORCED' && (!Number.isFinite(new Date(forceRevokeAt).getTime()) || new Date(forceRevokeAt).getTime() <= claimDeadline)) { toast.error('强制吊销时间必须晚于领取截止时间。'); return; }
    setBusy(true);
    try {
      await request('/api/v1/rotation-tasks', 'POST', {
        credentialId: credential.credentialId,
        claimDeadline,
        forceRevokeAt: enforcementMode === 'SECURITY_ENFORCED' ? new Date(forceRevokeAt).getTime() : null,
        gracePeriodSeconds,
        enforcementMode,
        reasonCode: 'MANUAL_ROTATION',
      }, { projectId });
      toast.success('轮换任务已创建，设备领取新凭证后才会进入切换阶段。');
      onClose();
    } catch (error) {
      toast.error(error instanceof OpenPlatformApiError ? error.message : '轮换任务创建失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>发起 Device Secret 轮换</DialogTitle>
          <DialogDescription>设备领取并切换到新版本后，旧凭证在宽限期结束时退役。</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void submit(event)}>
          <div className="rounded-xl border bg-muted/20 p-3 text-sm">
            <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">设备</span><span className="font-medium">{credential.deviceId}</span></div>
            <div className="mt-2 flex items-center justify-between gap-3"><span className="text-muted-foreground">当前版本</span><span className="font-mono">v{credential.versionNo}</span></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="rotation-deadline">领取截止时间</Label><Input id="rotation-deadline" type="datetime-local" value={deadline} onChange={(event) => setDeadline(event.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="rotation-grace-period">宽限期（秒）</Label><Input id="rotation-grace-period" type="number" min={0} value={gracePeriod} onChange={(event) => setGracePeriod(event.target.value)} /></div>
          </div>
          <div className="space-y-2"><Label>执行模式</Label><Select value={enforcementMode} onValueChange={(value) => setEnforcementMode(value as 'NORMAL' | 'SECURITY_ENFORCED')}><SelectTrigger aria-label="轮换执行模式" className="w-full"><SelectValue placeholder="选择执行模式" /></SelectTrigger><SelectContent><SelectItem value="NORMAL">普通轮换（保留宽限期）</SelectItem><SelectItem value="SECURITY_ENFORCED">强制轮换（到期阻断旧凭证）</SelectItem></SelectContent></Select></div>
          {enforcementMode === 'SECURITY_ENFORCED' ? <div className="space-y-2"><Label htmlFor="rotation-force-revoke">强制吊销时间</Label><Input id="rotation-force-revoke" type="datetime-local" value={forceRevokeAt} onChange={(event) => setForceRevokeAt(event.target.value)} /></div> : null}
          <DialogFooter><Button type="button" variant="outline" onClick={onClose} disabled={busy}>取消</Button><Button type="submit" disabled={busy} className="gap-1.5">{busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RotateCcw className="size-4" aria-hidden />}创建轮换任务</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeviceCredentialRotation({ projectId, productId, deviceId, enabled }: {
  projectId: string;
  productId: string;
  deviceId: string;
  enabled: boolean;
}) {
  const canRotate = usePermission('credentials:rotate');
  const [loading, setLoading] = useState(false);
  const [credential, setCredential] = useState<CredentialSummaryView | null>(null);
  if (!canRotate) return null;

  async function openRotation() {
    setLoading(true);
    try {
      const query = new URLSearchParams({ productId, deviceId, kind: 'DEVICE_SECRET', credentialStatus: 'ACTIVE', accessState: 'ENABLED', limit: '2' });
      const result = await request<CursorResult<CredentialSummaryView>>(`/api/v1/credentials?${query}`, 'GET', undefined, { projectId });
      if (result.items.length > 1 || result.hasMore) {
        toast.info('设备有多个有效版本，请先查看产品的密钥轮换任务。');
        return;
      }
      const current = result.items[0];
      if (!current || current.deviceId !== deviceId || current.productId !== productId || (current.expiresAt != null && current.expiresAt <= Date.now())) {
        toast.info('当前设备没有可轮换的有效凭证。');
        return;
      }
      setCredential(current);
    } catch (error) {
      toast.error(error instanceof OpenPlatformApiError ? error.message : '查询设备凭证失败，请重试。');
    } finally {
      setLoading(false);
    }
  }

  return <>
    <Button type="button" size="sm" variant="outline" disabled={!enabled || loading} onClick={() => void openRotation()}>
      {loading ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <RotateCcw className="size-3.5" aria-hidden />}
      轮换设备密钥
    </Button>
    {enabled && credential && <CreateRotationDialog projectId={projectId} credential={credential} onClose={() => setCredential(null)} />}
  </>;
}
