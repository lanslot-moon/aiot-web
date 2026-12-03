import { useIam } from '@/context/iam-context/identity';
import { apiCode } from '@/api/response';
import { copyText } from '@/lib/clipboard';
import { ExportReasons } from './export-reasons';
import { formatDateTime } from '@/lib/date-time';
import {
ArrowLeft,
Boxes,
CircleAlert,
CloudDownload,
Copy,
Eye,
FileKey2,
KeyRound,
Loader2,
PackageCheck,
PackagePlus,
Plus,
RefreshCw,
ShieldAlert,
ShieldCheck,
Upload,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { v4 as uuidv4 } from 'uuid';
import useSWR, { useSWRConfig } from 'swr';
import { RequestLoading, RequestTableState } from '@/components/shared/request-feedback';
import useSWRInfinite from 'swr/infinite';

import { ApiErrorAlert } from '@/components/open-platform/api-error-alert';
import { CopyIdButton } from '@/components/open-platform/copy-id-button';
import { ProductLifecycleBadge } from '@/components/open-platform/product-lifecycle-badge';
import { ProjectWorkspaceShell } from '@/components/open-platform/project-workspace-shell';
import StyleAwareWrapper from '@/components/shared/StyleAwareWrapper';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { OpenPlatformApiError, openPlatformDelete, openPlatformGetFetcher, openPlatformPost } from '../../../../../../context/open-platform-context/project-resources';

import { BreadcrumbTrail } from '@/layouts/full/shared/breadcrumb/BreadcrumbComp';
import { cn } from '@/lib/utils';
import type {
CredentialDistributionView,
CredentialExportTaskView,
CredentialOrderView,
CredentialPreRegistrationView,
CredentialRotationTaskView as RotationView,
CredentialSecretDeliveryView,
CredentialSummaryView,
CursorResult,
ProductDetailView,
} from '@/types/apps/open-platform';

type CredentialRotationTaskView = Omit<RotationView, 'switchDeadline'> & { claimDeadline: number };


const PRODUCT_TAB_CLASS = 'h-8 gap-1.5';





function formatNumber(value: number) {
  return new Intl.NumberFormat('zh-CN').format(value);
}

function maskId(value: string | null | undefined) {
  if (!value) return '—';
  if (value.length <= 12) return value;
  return `${value.slice(0, 7)}…${value.slice(-4)}`;
}

const credentialStatusLabel: Record<string, string> = {
  ACTIVE: '当前有效',
  RETIRING: '轮换中',
  EXPIRED: '已过期',
  REVOKED: '已吊销',
};

const accessStateLabel: Record<string, string> = {
  ENABLED: '可访问',
  FROZEN: '已冻结',
};

const exportStatusLabel: Record<string, string> = {
  PENDING: '等待执行',
  RUNNING: '执行中',
  SUCCEEDED: '导出成功',
  PARTIALLY_SUCCEEDED: '部分成功',
  FAILED: '导出失败',
  CANCELLED: '已取消',
  EXPIRED: '已过期',
};

const preRegistrationStatusLabel: Record<string, string> = {
  PENDING: '待绑定',
  BOUND: '已绑定',
  EXPIRED: '已过期',
  REMOVED: '已移除',
};

const rotationStatusLabel: Record<string, string> = {
  REQUESTED: '已请求',
  NEW_CREDENTIAL_ISSUED: '新凭证已签发',
  WAITING_DEVICE_CLAIM: '等待设备领取',
  WAITING_DEVICE_SWITCH: '等待设备切换',
  GRACE_PERIOD: '宽限期',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
  FAILED: '已失败',
};

function statusBadge(status: string, tone: 'default' | 'success' | 'warning' | 'danger' = 'default') {
  return (
    <Badge
      variant={tone === 'danger' ? 'destructive' : tone === 'success' ? 'default' : 'secondary'}
      className={cn(
        'whitespace-nowrap',
        tone === 'success' && 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
        tone === 'warning' && 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
      )}
    >
      {status}
    </Badge>
  );
}

function orderDistributionsKey(batchId: string) {
  return `/api/v1/credential-distributions/${encodeURIComponent(batchId)}/distributions`;
}

function canClaimOrder(order: CredentialOrderView) {
  return order.availableCount > 0 && (order.expiresAt == null || order.expiresAt > Date.now());
}

function getCredentialTone(status: string) {
  if (status === 'ACTIVE') return 'success' as const;
  if (status === 'RETIRING') return 'warning' as const;
  return 'danger' as const;
}

function getExportTone(status: string) {
  if (status === 'SUCCEEDED') return 'success' as const;
  if (status === 'RUNNING' || status === 'PENDING' || status === 'PARTIALLY_SUCCEEDED') return 'warning' as const;
  return 'danger' as const;
}

function getPreRegistrationTone(status: string) {
  if (status === 'PENDING') return 'warning' as const;
  if (status === 'BOUND') return 'success' as const;
  return 'default' as const;
}

function getRotationTone(status: string) {
  if (status === 'COMPLETED') return 'success' as const;
  if (['FAILED', 'CANCELLED'].includes(status)) return 'danger' as const;
  return 'warning' as const;
}

function OneTimeSecretDialog({
  delivery,
  onOpenChange,
}: {
  delivery: CredentialSecretDeliveryView | null;
  onOpenChange: (open: boolean) => void;
}) {
  const copySecret = async () => {
    if (!delivery) return;
    try {
      await copyText(delivery.secret);
      toast.success('Secret 已复制，请立即保存到安全位置。');
    } catch {
      toast.error('复制失败，请手动复制。');
    }
  };

  return (
    <Dialog open={delivery != null} disablePointerDismissal onOpenChange={(next, details) => { if (details.reason === 'escape-key') { details.cancel(); return; } onOpenChange(next); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldAlert className="size-4 text-amber-500" aria-hidden />
            一次性交付凭证明文
          </DialogTitle>
          <DialogDescription>
            出于安全原因，Secret 只在这次成功响应中显示。关闭后不能从列表或详情页再次查看。
          </DialogDescription>
        </DialogHeader>
        {delivery ? (
          <div className="space-y-4">
            <Alert className="rounded-xl border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-100">
              <CircleAlert className="size-4" aria-hidden />
              <AlertDescription>
                请在关闭窗口前完成保存；不要把明文粘贴到工单、日志或聊天工具。
              </AlertDescription>
            </Alert>
            <div className="rounded-xl border bg-muted/30 p-4">
              <p className="text-xs text-muted-foreground">{delivery.credential.kind === 'PRODUCT_SECRET' ? 'Product Secret' : 'Device Secret'}</p>
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded-lg bg-background px-3 py-2 font-mono text-sm">
                  {delivery.secret}
                </code>
                <Button type="button" variant="outline" size="icon" onClick={() => void copySecret()} aria-label="复制 Secret">
                  <Copy className="size-4" aria-hidden />
                </Button>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                凭证 ID：<code className="break-all font-mono">{delivery.credential.credentialId}</code>
              </p>
            </div>
          </div>
        ) : null}
        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>我已安全保存</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function IssueCredentialDialog({
  open,
  kind,
  productId,
  onOpenChange,
  onDelivered,
}: {
  open: boolean;
  kind: 'PRODUCT_SECRET' | 'DEVICE_SECRET';
  productId: string;
  onOpenChange: (open: boolean) => void;
  onDelivered: (delivery: CredentialSecretDeliveryView) => void;
}) {
  const [hardwareUuid, setHardwareUuid] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (kind === 'DEVICE_SECRET' && !hardwareUuid.trim()) {
      toast.error('请填写设备出厂硬件身份。');
      return;
    }
    setBusy(true);
    try {
      const delivery = await openPlatformPost<CredentialSecretDeliveryView>('/api/v1/credentials', {
        productId,
        kind,
        hardwareUuid: kind === 'DEVICE_SECRET' ? hardwareUuid.trim() || undefined : undefined,
        expiresAt: expiresAt ? new Date(expiresAt).getTime() : null,
      });
      toast.success(kind === 'PRODUCT_SECRET' ? 'Product Secret 已签发，请立即保存。' : 'Device Secret 已签发，请立即保存。');
      setHardwareUuid('');
      setExpiresAt('');
      onOpenChange(false);
      if (delivery.secret) onDelivered(delivery);
      else toast.info('凭证已存在；重复签发不会再次交付明文。');
    } catch (error) {
      toast.error(error instanceof OpenPlatformApiError ? error.message : '凭证签发失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{kind === 'PRODUCT_SECRET' ? '签发 Product Secret' : '手动签发 Device Secret'}</DialogTitle>
          <DialogDescription>
            {kind === 'PRODUCT_SECRET'
              ? 'Product Secret 用于产品级的一型一密流程。明文只会在本次成功响应中交付一次。'
              : '手动签发适合单台设备。批量交付请先创建凭证订单，再分次领取并导出。'}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void submit(event)}>
          {kind === 'DEVICE_SECRET' ? (
            <div className="space-y-2">
              <Label htmlFor="credential-hardware-uuid">Hardware Identity</Label>
              <Input required id="credential-hardware-uuid" value={hardwareUuid} onChange={(event) => setHardwareUuid(event.target.value)} placeholder="例如：GW-HW-202608-0003" />
            </div>
          ) : null}
          <div className="space-y-2">
            <Label htmlFor="credential-expires-at">失效时间（可选）</Label>
            <Input id="credential-expires-at" type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} />
            <p className="text-xs text-muted-foreground">不填写表示长期有效；凭证过期后不会自动恢复。</p>
          </div>
          <Alert className="rounded-xl border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-100">
            <ShieldAlert className="size-4" aria-hidden />
            <AlertDescription>请确认当前操作人有安全交付权限，关闭明文窗口后将无法再次查看。</AlertDescription>
          </Alert>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>取消</Button>
            <Button type="submit" disabled={busy} className="gap-1.5">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <KeyRound className="size-4" aria-hidden />}
              签发并交付明文
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type CredentialAction = 'FREEZE' | 'UNFREEZE' | 'REVOKE';

function CredentialActionDialog({
  target,
  onOpenChange,
  onCompleted,
}: {
  target: CredentialActionTarget | null;
  onOpenChange: (open: boolean) => void;
  onCompleted: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const action = target?.action;
  const actionPath = action?.toLowerCase();
  const actionLabel = action === 'REVOKE' ? '吊销' : action === 'FREEZE' ? '冻结' : '解除冻结';

  const confirm = async () => {
    if (!target || !actionPath) return;
    setBusy(true);
    try {
      await openPlatformPost(`/api/v1/credentials/${encodeURIComponent(target.credential.credentialId)}/${actionPath}`, {
        reasonCode: `MANUAL_${target.action}`,
        reason: `管理台手动${actionLabel}`,
        expectedVersion: target.credential.securityVersion,
      });
      toast.success(`凭证已${actionLabel}。`);
      onOpenChange(false);
      await onCompleted().catch(() => toast.error('凭证状态已更新，列表刷新失败。'));
    } catch (error) {
      toast.error(error instanceof OpenPlatformApiError ? error.message : `凭证${actionLabel}失败，请刷新后重试。`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog open={target != null} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>确认{actionLabel}设备凭证？</AlertDialogTitle>
          <AlertDialogDescription>
            {action === 'REVOKE'
              ? '吊销后该凭证不能恢复，设备需要通过新的签发或轮换流程重新获得凭证。'
              : action === 'FREEZE'
                ? '冻结会立即阻断该凭证的认证访问，但会保留完整审计记录。'
                : '解除冻结后该凭证会恢复认证访问，请确认设备侧已经准备好。'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>取消</AlertDialogCancel>
          <AlertDialogAction variant={action === 'REVOKE' ? 'destructive' : 'default'} disabled={busy} onClick={(event) => { event.preventDefault(); void confirm(); }}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            确认{actionLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function CreateOrderDialog({
  onOpenChange,
  productId,
  onCreated,
}: {
  onOpenChange: (open: boolean) => void;
  productId: string;
  onCreated: () => Promise<unknown>;
}) {
  const [quantity, setQuantity] = useState('100');
  const [reference, setReference] = useState('');
  const [requestId] = useState(() => uuidv4());
  const [expiresAt, setExpiresAt] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsedQuantity = Number(quantity);
    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 1 || parsedQuantity > 10000) {
      toast.error('数量需要填写 1 到 10000 之间的整数。');
      return;
    }
    const deadline = expiresAt ? new Date(expiresAt).getTime() : null;
    if (deadline != null && (!Number.isFinite(deadline) || deadline <= Date.now())) {
      toast.error('订单失效时间必须晚于当前时间。');
      return;
    }
    setBusy(true);
    try {
      await openPlatformPost('/api/v1/credential-batches', {
        productId,
        quantity: parsedQuantity,
        batchRequestId: reference.trim() || requestId,
        expiresAt: deadline,
      });
      toast.success('凭证订单已创建，可以分次领取。');
      onOpenChange(false);
      await onCreated().catch(() => toast.error('记录已创建，列表刷新失败。'));
    } catch (error) {
      toast.error(error instanceof OpenPlatformApiError ? error.message : '订单创建失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>创建凭证订单</DialogTitle>
          <DialogDescription>登记本产品所需的凭证总数。每次领取时，按本次领取数量签发设备凭证。</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void submit(event)}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="credential-batch-quantity">凭证数量</Label>
              <Input id="credential-batch-quantity" type="number" min={1} max={10000} value={quantity} onChange={(event) => setQuantity(event.target.value)} />
              <p className="text-xs text-muted-foreground">每笔订单最多 10,000 份。</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="credential-batch-expires">失效时间（可选）</Label>
              <Input id="credential-batch-expires" type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} />
              <p className="text-xs text-muted-foreground">该时间同时用于订单领取截止和本单凭证失效，留空表示长期有效。</p>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="credential-batch-reference">订单引用（可选）</Label>
            <Input id="credential-batch-reference" maxLength={128} value={reference} onChange={(event) => setReference(event.target.value)} placeholder="填写业务单号，或留空自动生成" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>取消</Button>
            <Button type="submit" disabled={busy} className="gap-1.5">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Plus className="size-4" aria-hidden />}
              创建订单
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DistributionTokenButton({ distributionId, allowed }: { distributionId: string; allowed: boolean }) {
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const reveal = async () => {
    setLoading(true);
    try {
      const value = await openPlatformPost<string>(`/api/v1/credential-distributions/${encodeURIComponent(distributionId)}/token`);
      setToken(value);
    } catch (error) {
      toast.error(error instanceof OpenPlatformApiError ? error.message : '读取领取单 token 失败。');
    } finally {
      setLoading(false);
    }
  };

  return <>
    <Button type="button" variant="outline" size="sm" className="gap-1.5"
      disabled={!allowed || loading} aria-busy={loading}
      aria-label={`查看领取单 ${distributionId} 的 token`} onClick={() => void reveal()}>
      {loading ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
      <span>{loading ? '读取中…' : '查看 token'}</span>
    </Button>
    {allowed && token !== null && <Dialog open onOpenChange={(open) => { if (!open) setToken(null); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>领取单 token</DialogTitle>
          <DialogDescription>领取单 {distributionId}</DialogDescription>
        </DialogHeader>
        <code className="select-all break-all rounded-md bg-muted p-3">{token}</code>
      </DialogContent>
    </Dialog>}
  </>;
}

function CreateDistributionDialog({ batch, onOpenChange, onReviewRecords }: {
  batch: CredentialOrderView;
  onOpenChange: (open: boolean) => void;
  onReviewRecords: (distribution?: CredentialDistributionView) => Promise<unknown>;
}) {
  const [quantity, setQuantity] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (!canClaimOrder(batch)) {
      toast.error('订单已到期或额度已领完。');
      return;
    }
    const parsedQuantity = Number(quantity);
    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 1 || parsedQuantity > batch.availableCount) {
      toast.error(`领取数量需要在 1 到 ${formatNumber(batch.availableCount)} 之间。`);
      return;
    }
    setBusy(true);
    let distribution: CredentialDistributionView | undefined;
    try {
      distribution = await openPlatformPost<CredentialDistributionView>('/api/v1/credential-distributions', {
        batchId: batch.batchId,
        quantity: parsedQuantity,
        description: description.trim() || null,
      });
      toast.success(`领取单已创建，已签发 ${formatNumber(distribution.requestedQuantity)} 份凭证。`);
    } catch (error) {
      if (error instanceof OpenPlatformApiError && error.code != null && error.status < 500
        && ![408, 500, 502, 503, 504, apiCode.credentialRequestInProgress].includes(error.code) && error.status !== 408) {
        toast.error(error.message);
        setBusy(false);
        return;
      }
      toast.warning('领取结果尚未确认，请先核对该订单的领取记录，再决定是否重新领取。');
    }
    onOpenChange(false);
    await onReviewRecords(distribution).catch(() => toast.error('领取记录刷新失败，请点击「刷新状态」重新查询。'));
  };

  return (
    <Dialog open onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>创建领取单</DialogTitle>
          <DialogDescription>提交后将签发本次领取的设备凭证，记入同一张领取单。</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void submit(event)}>
          <div className="rounded-xl border bg-muted/20 p-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">订单</span>
              <code className="font-mono text-xs">{batch.batchId}</code>
            </div>
            <div className="mt-2 flex items-center justify-between gap-3">
              <span className="text-muted-foreground">剩余可领取</span>
              <span className="font-semibold tabular-nums">{formatNumber(batch.availableCount)}</span>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="distribution-quantity">领取数量</Label>
            <Input required id="distribution-quantity" type="number" min={1} max={batch.availableCount} value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder="输入本次领取数量" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="distribution-description">领取用途（选填）</Label>
            <Input id="distribution-description" maxLength={200} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="例如：深圳工厂产线烧录" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>取消</Button>
            <Button type="submit" disabled={busy} className="gap-1.5">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <PackageCheck className="size-4" aria-hidden />}
              确认领取
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ExportDialog({
  distribution,
  onOpenChange,
  onCreated,
}: {
  distribution: CredentialDistributionView | null;
  onOpenChange: (open: boolean) => void;
  onCreated: () => Promise<unknown>;
}) {
  const [format, setFormat] = useState<'EXCEL' | 'JSON'>('EXCEL');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!distribution) return;
    setBusy(true);
    try {
      await openPlatformPost('/api/v1/credential-exports', { distributionId: distribution.distributionId, format });
      toast.success('导出任务已创建，完成后可签发下载链接。');
      onOpenChange(false);
      await onCreated().catch(() => toast.error('记录已创建，列表刷新失败。'));
    } catch (error) {
      toast.error(error instanceof OpenPlatformApiError ? error.message : '导出任务创建失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={distribution != null} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>创建凭证导出任务</DialogTitle>
          <DialogDescription>仅导出当前领取单中的设备凭证。</DialogDescription>
        </DialogHeader>
        {distribution ? (
          <form className="space-y-4" onSubmit={(event) => void submit(event)}>
            <div className="rounded-xl border bg-muted/20 p-3 text-sm">
              <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">领取数量</span><span className="font-semibold tabular-nums">{formatNumber(distribution.requestedQuantity)} 份</span></div>
            </div>
            <div className="space-y-2">
              <Label>导出格式</Label>
              <Select value={format} onValueChange={(value) => setFormat(value as 'EXCEL' | 'JSON')}>
                <SelectTrigger aria-label="导出格式" className="w-full"><SelectValue placeholder="选择格式" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="EXCEL">Excel（适合产线交付）</SelectItem>
                  <SelectItem value="JSON">JSON（适合自动化流程）</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Alert className="rounded-xl border-primary/20 bg-primary/5">
              <ShieldCheck className="size-4 text-primary" aria-hidden />
              <AlertDescription>文件生成后，在“导出记录”中下载。</AlertDescription>
            </Alert>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>取消</Button>
              <Button type="submit" disabled={busy} className="gap-1.5">
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <CloudDownload className="size-4" aria-hidden />}
                创建导出任务
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function CredentialState({ credential }: { credential: CredentialSummaryView }) {
  const { credentialStatus, accessState } = credential;
  return <div className="flex flex-wrap gap-1.5">
    {statusBadge(credentialStatusLabel[credentialStatus], getCredentialTone(credentialStatus))}
    {credential.isDeleted ? statusBadge('已删除') : (credentialStatus === 'ACTIVE' || credentialStatus === 'RETIRING')
      && statusBadge(accessState === 'ENABLED' ? '未冻结' : accessStateLabel[accessState], accessState === 'FROZEN' ? 'warning' : 'default')}
  </div>;
}

type CredentialActionTarget = { credential: CredentialSummaryView; action: CredentialAction };

function CredentialActions({ credential, onAction }: {
  credential: CredentialSummaryView;
  onAction: (target: CredentialActionTarget) => void;
}) {
  if (credential.isDeleted || credential.credentialStatus === 'REVOKED' || credential.credentialStatus === 'EXPIRED') return null;
  return <>
    <Button variant="ghost" size="sm" onClick={() => onAction({ credential, action: credential.accessState === 'ENABLED' ? 'FREEZE' : 'UNFREEZE' })}>
      {credential.accessState === 'ENABLED' ? '冻结' : '解冻'}
    </Button>
    <Button variant="ghost" size="sm" className="text-destructive" onClick={() => onAction({ credential, action: 'REVOKE' })}>吊销</Button>
  </>;
}

const productCredentialSearchLabels: Record<string, string> = {
  hardwareUuid: '设备 UUID', deviceId: '设备 ID', credentialFamilyId: '凭证族 ID',
};
const pickupCredentialSearchLabels: Record<string, string> = {
  ...productCredentialSearchLabels, credentialId: '凭证 ID', hardwareUuidPrefix: '设备 UUID 前缀',
};

const initialCredentialFilters = { field: 'hardwareUuid', value: '', status: 'ALL', access: 'ALL' };

function useDeviceCredentialList(productId?: string, distributionId?: string) {
  const [filters, setFilters] = useState(initialCredentialFilters);
  const getKey = (page: number, previous: CursorResult<CredentialSummaryView> | null) => {
    if (!productId || (page > 0 && (!previous?.hasMore || !previous.nextCursor))) return null;
    const params = new URLSearchParams({ limit: '20' });
    if (previous?.nextCursor) params.set('cursor', previous.nextCursor);
    if (filters.value) params.set(filters.field, filters.value);
    if (filters.status !== 'ALL') params.set('credentialStatus', filters.status);
    if (filters.access !== 'ALL') params.set('accessState', filters.access);
    if (distributionId) return `/api/v1/credential-distributions/${encodeURIComponent(distributionId)}/credentials?${params}`;
    params.set('productId', productId);
    params.set('kind', 'DEVICE_SECRET');
    return `/api/v1/credentials?${params}`;
  };
  const { data, error, isLoading, isValidating, size, setSize, mutate } = useSWRInfinite<CursorResult<CredentialSummaryView>>(getKey, openPlatformGetFetcher);
  return {
    filters, setFilters, error, isLoading, isValidating, mutate,
    items: data?.flatMap((page) => page.items) ?? [],
    hasMore: data?.[data.length - 1]?.hasMore ?? false,
    loadMore: () => setSize(size + 1),
  };
}

function DeviceCredentialList({ list, distributionId, canManage, onUpdated, emptyMessage }: {
  list: ReturnType<typeof useDeviceCredentialList>;
  distributionId?: string;
  canManage: boolean;
  onUpdated: () => Promise<unknown>;
  emptyMessage: string;
}) {
  const { filters, setFilters, items, error, isLoading, mutate } = list;
  const [searchText, setSearchText] = useState(filters.value);
  const [action, setAction] = useState<CredentialActionTarget | null>(null);
  const fields = distributionId ? pickupCredentialSearchLabels : productCredentialSearchLabels;
  const columnCount = distributionId ? 8 : 7;
  const filtered = !!filters.value || filters.status !== 'ALL' || filters.access !== 'ALL';

  return <div className="space-y-3">
    <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => {
      event.preventDefault();
      setFilters({ ...filters, value: searchText.trim() });
    }}>
      <Select value={filters.field} onValueChange={(field) => {
        setSearchText('');
        setFilters({ ...filters, field: field ?? 'hardwareUuid', value: '' });
      }}>
        <SelectTrigger className="w-36" aria-label="凭证查询字段"><SelectValue>{fields[filters.field]}</SelectValue></SelectTrigger>
        <SelectContent>{Object.entries(fields).map(([field, label]) => <SelectItem key={field} value={field}>{label}</SelectItem>)}</SelectContent>
      </Select>
      <Input className="w-70 max-w-full" aria-label={fields[filters.field]} value={searchText} onChange={(event) => setSearchText(event.target.value)}
        placeholder={filters.field === 'hardwareUuidPrefix' ? '输入设备 UUID 前缀' : `输入完整${fields[filters.field]}，精确查询`} />
      <Select value={filters.status} onValueChange={(status) => setFilters({ ...filters, status: status ?? 'ALL' })}>
        <SelectTrigger className="w-36" aria-label="筛选凭证状态"><SelectValue>{credentialStatusLabel[filters.status] ?? '全部凭证状态'}</SelectValue></SelectTrigger>
        <SelectContent><SelectItem value="ALL">全部凭证状态</SelectItem>{Object.entries(credentialStatusLabel).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
      </Select>
      <Select value={filters.access} onValueChange={(access) => setFilters({ ...filters, access: access ?? 'ALL' })}>
        <SelectTrigger className="w-36" aria-label="筛选访问状态"><SelectValue>{filters.access === 'ALL' ? '全部访问状态' : filters.access === 'ENABLED' ? '未冻结' : '已冻结'}</SelectValue></SelectTrigger>
        <SelectContent><SelectItem value="ALL">全部访问状态</SelectItem><SelectItem value="ENABLED">未冻结</SelectItem><SelectItem value="FROZEN">已冻结</SelectItem></SelectContent>
      </Select>
      <Button type="submit" variant="outline" className="h-8!">查询</Button>
      {(filtered || searchText) && <Button type="button" variant="ghost" className="h-8!" onClick={() => {
        setSearchText('');
        setFilters({ ...initialCredentialFilters, field: filters.field });
      }}>重置</Button>}
    </form>
    <div className="overflow-hidden rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>设备身份</TableHead>
            <TableHead>凭证版本</TableHead>
            <TableHead>状态</TableHead>
            <TableHead>凭证族</TableHead>
            <TableHead>领取单号</TableHead>
            {distributionId && <TableHead>失效时间</TableHead>}
            <TableHead>更新时间</TableHead>
            <TableHead>操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading || (error && items.length === 0) ? <RequestTableState colSpan={columnCount} error={error} loading={isLoading} onRetry={() => void mutate()} />
            : items.length === 0 ? <TableRow><TableCell colSpan={columnCount} className="h-32 text-center text-sm text-muted-foreground">{filtered ? '没有符合条件的设备凭证。' : emptyMessage}</TableCell></TableRow>
            : items.map((credential) => <TableRow key={credential.credentialId}>
              <TableCell><div className="font-medium">{credential.deviceId || '未绑定设备'}</div><div className="mt-1 font-mono text-xs text-muted-foreground">{credential.hardwareUuid || '—'}</div></TableCell>
              <TableCell><span className="font-mono text-xs">v{credential.versionNo}</span><div className="mt-1 text-xs text-muted-foreground">{credential.credentialId}</div></TableCell>
              <TableCell><CredentialState credential={credential} /></TableCell>
              <TableCell><code className="font-mono text-xs text-muted-foreground">{credential.credentialFamilyId}</code></TableCell>
              <TableCell><code className="font-mono text-xs">{credential.distributionId ?? '—'}</code></TableCell>
              {distributionId && <TableCell>{formatDateTime(credential.expiresAt, '长期有效')}</TableCell>}
              <TableCell>{formatDateTime(credential.updateTime)}</TableCell>
              <TableCell><div className="flex gap-1.5">{canManage && <CredentialActions credential={credential} onAction={setAction} />}</div></TableCell>
            </TableRow>)}
        </TableBody>
      </Table>
    </div>
    {error && items.length > 0 && <ApiErrorAlert message="加载或刷新凭证失败，已保留当前列表。" onRetry={() => void mutate()} />}
    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
      <span aria-live="polite">{isLoading ? '正在加载凭证…' : `已显示 ${formatNumber(items.length)} 项${filtered ? '（筛选结果）' : ''}`}</span>
      {list.hasMore && <Button variant="outline" size="sm" disabled={list.isValidating} onClick={() => void list.loadMore()}>加载更多</Button>}
    </div>
    <CredentialActionDialog target={canManage ? action : null} onOpenChange={(open) => { if (!open) setAction(null); }} onCompleted={() => Promise.all([mutate(), onUpdated()])} />
  </div>;
}

function DistributionDetailPanel({ distribution, canManage, onClose, onExport, onUpdated }: {
  distribution: CredentialDistributionView;
  canManage: boolean;
  onClose: () => void;
  onExport: (distribution: CredentialDistributionView) => void;
  onUpdated: () => Promise<unknown>;
}) {
  const list = useDeviceCredentialList(distribution.productId, distribution.distributionId);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headingRef.current?.focus(); }, []);
  return <section className="space-y-4" aria-labelledby="pickup-detail-heading">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Button variant="ghost" size="sm" onClick={onClose}><ArrowLeft className="mr-1 size-4" aria-hidden />返回领取单</Button>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={list.isValidating} onClick={() => void list.mutate()}><RefreshCw className="mr-1 size-4" aria-hidden />刷新凭证</Button>
        {canManage && <Button size="sm" onClick={() => onExport(distribution)}><CloudDownload className="mr-1 size-4" aria-hidden />导出凭证</Button>}
      </div>
    </div>
    <div className="space-y-2">
      <h2 id="pickup-detail-heading" ref={headingRef} tabIndex={-1} className="break-all text-lg font-semibold outline-none">领取单 {distribution.distributionId}</h2>
      {distribution.description && <p className="break-words text-sm">领取用途：{distribution.description}</p>}
      <p className="text-sm">已领取 <strong>{formatNumber(distribution.requestedQuantity)}</strong> 份 · {formatDateTime(distribution.createTime)}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 break-all text-xs text-muted-foreground">
        <span>来源订单 <code>{distribution.batchId}</code></span>
      </div>
    </div>
    <DeviceCredentialList list={list} distributionId={distribution.distributionId} canManage={canManage} onUpdated={onUpdated} emptyMessage="这张领取单没有凭证。" />
  </section>;
}

function PreRegistrationDialog({
  open,
  onOpenChange,
  productId,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productId: string;
  onCreated: () => Promise<unknown>;
}) {
  const [hardwareUuids, setHardwareUuids] = useState('');
  const [note, setNote] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const hardwareValues = Array.from(new Set(hardwareUuids.split(/\s|,|，/).map((item) => item.trim()).filter(Boolean)));
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = Array.from(new Set(hardwareUuids.split(/\s|,|，/).map((item) => item.trim()).filter(Boolean)));
    if (values.length === 0) {
      toast.error('请至少填写一个 Hardware Identity。');
      return;
    }
    if (values.length > 500) { toast.error('单次最多导入 500 个硬件身份，请分批导入。'); return; }
    if (!expiresAt || !Number.isFinite(new Date(expiresAt).getTime()) || new Date(expiresAt).getTime() <= Date.now()) {
      toast.error('资格有效期必须晚于当前时间。');
      return;
    }
    setBusy(true);
    try {
      const result = await openPlatformPost<{ inserted: number; duplicate: number; invalid: number; invalidItems: { index: number; message: string }[] }>('/api/v1/products/' + encodeURIComponent(productId) + '/pre-registrations', {
        hardwareUuids: values,
        note: note.trim() || undefined,
        expiresAt: new Date(expiresAt).getTime(),
      });
      const summary = `新增 ${result.inserted} 个，重复 ${result.duplicate} 个，无效 ${result.invalid} 个。`;
      if (result.invalid > 0) toast.warning(summary); else toast.success(summary);
      if (result.invalid > 0) {
        setImportErrors(result.invalidItems.map((item) => `${values[item.index]}：${item.message}`));
        setHardwareUuids(result.invalidItems.map((item) => values[item.index]).join('\n'));
        await onCreated();
        return;
      }
      setImportErrors([]);
      setHardwareUuids('');
      setNote('');
      setExpiresAt('');
      onOpenChange(false);
      await onCreated();
    } catch (error) {
      toast.error(error instanceof OpenPlatformApiError ? error.message : '预注册导入失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>添加预注册 UUID</DialogTitle>
          <DialogDescription>适用于一型一密预注册：先导入出厂 Hardware Identity，设备首次绑定时再领取设备凭证。</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void submit(event)}>
          {importErrors.length > 0 ? <Alert variant="destructive"><AlertDescription><p>部分资格未导入，已保留待修改的硬件身份。</p><ul className="mt-2 max-h-32 overflow-y-auto">{importErrors.map((message, index) => <li key={index}>{message}</li>)}</ul></AlertDescription></Alert> : null}
          <div className="space-y-2">
            <Label htmlFor="pre-registration-hardware">Hardware Identity</Label>
            <textarea id="pre-registration-hardware" className="flex min-h-28 w-full resize-y rounded-lg border bg-background px-3 py-2 font-mono text-sm outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30" value={hardwareUuids} onChange={(event) => setHardwareUuids(event.target.value)} placeholder={'一行一个，例如：\nGW-HW-202608-0101\nGW-HW-202608-0102'} />
            <p className="text-xs text-muted-foreground">已识别 {hardwareValues.length} 个不同的硬件身份，单次最多 500 个。</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="pre-registration-expires">资格有效期</Label>
              <Input id="pre-registration-expires" type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pre-registration-note">备注（可选）</Label>
              <Input id="pre-registration-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="例如：华东试产" />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>取消</Button>
            <Button type="submit" disabled={busy || hardwareValues.length === 0 || hardwareValues.length > 500 || !expiresAt} className="gap-1.5">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Upload className="size-4" aria-hidden />}
              导入资格
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResetProductSecretDialog({
  credential,
  onOpenChange,
  onDelivered,
}: {
  credential: CredentialSummaryView | null;
  onOpenChange: (open: boolean) => void;
  onDelivered: (delivery: CredentialSecretDeliveryView) => void;
}) {
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!credential) return;
    setBusy(true);
    try {
      const delivery = await openPlatformPost<CredentialSecretDeliveryView>(`/api/v1/credentials/${encodeURIComponent(credential.credentialId)}/reset`, {
        reasonCode: 'MANUAL_RESET',
        reason: '管理台手动重置产品密钥',
        expectedVersion: credential.securityVersion,
      });
      toast.success('产品密钥已强制重置，旧密钥已失效，请立即保存新密钥。');
      onOpenChange(false);
      if (delivery.secret) onDelivered(delivery);
      else toast.info('凭证已存在；重复签发不会再次交付明文。');
    } catch (error) {
      toast.error(error instanceof OpenPlatformApiError ? error.message : '重置失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  };
  return (
    <AlertDialog open={credential != null} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>确认强制重置产品密钥？</AlertDialogTitle>
          <AlertDialogDescription>
            适用于产品密钥泄露或存在安全风险时的紧急处置。旧产品密钥将立即失效，已烧录旧密钥但尚未入网的设备将无法完成新的注册认证，需更新密钥后重试。已取得设备密钥的设备不受本次重置影响。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>取消</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={(event) => { event.preventDefault(); void submit(); }} disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RefreshCw className="size-4" aria-hidden />}
            强制重置并获取新密钥
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function CredentialsPageSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-96 w-full" />
    </div>
  );
}

const ProductCredentialsPage = () => {
  const { projectId = '', productId = '' } = useParams<{ projectId: string; productId: string }>();
  return <ProductCredentials key={`${projectId}/${productId}`} projectId={projectId} productId={productId} />;
};

function ProductCredentials({ projectId, productId }: { projectId: string; productId: string }) {
  const { authorization, session } = useIam();
  const canViewToken = authorization.data?.permissionCodes.includes('manufacturing:token-view') === true;
  const [activeTab, setActiveTab] = useState('');
  const { mutate: mutateCache } = useSWRConfig();
  const [distributionOrderId, setDistributionOrderId] = useState('');
  const [batchDialogOpen, setBatchDialogOpen] = useState(false);
  const [claimOrderId, setClaimOrderId] = useState('');
  const [exportDistribution, setExportDistribution] = useState<CredentialDistributionView | null>(null);
  const [distributionDetail, setDistributionDetail] = useState<CredentialDistributionView | null>(null);
  const [preRegistrationDialogOpen, setPreRegistrationDialogOpen] = useState(false);
  const [resetCredential, setResetCredential] = useState<CredentialSummaryView | null>(null);
  const [issueCredentialKind, setIssueCredentialKind] = useState<'PRODUCT_SECRET' | 'DEVICE_SECRET' | null>(null);
  const [delivery, setDelivery] = useState<CredentialSecretDeliveryView | null>(null);
  const [pendingRemoval, setPendingRemoval] = useState<CredentialPreRegistrationView | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const productKey = productId ? `/api/v1/products/${encodeURIComponent(productId)}` : null;
  const { data: product, error: productError, isLoading: productLoading } = useSWR<ProductDetailView>(productKey, openPlatformGetFetcher);
  const canReadCredentials = product != null && product.lifecycleStatus !== 'DRAFT';
  const supportsProductSecret = product?.authMode === 'PRODUCT_SECRET';
  const supportsDeviceSecret = product?.authMode === 'DEVICE_SECRET';
  const preRegistrationMode = supportsProductSecret && product?.bootstrapMode === 'STRICT';
  const visibleTab = (!supportsDeviceSecret && ['batches', 'distributions', 'exports'].includes(activeTab))
    || (!supportsProductSecret && activeTab === 'credentials')
    || (!preRegistrationMode && activeTab === 'pre-registrations') || !activeTab
    ? (supportsDeviceSecret ? 'batches' : preRegistrationMode ? 'pre-registrations' : supportsProductSecret ? 'credentials' : 'rotations')
    : activeTab;
  const getOrderPageKey = (page: number, previous: CursorResult<CredentialOrderView> | null) => {
    if (!canReadCredentials || !supportsDeviceSecret || !productId) return null;
    if (page > 0 && (!previous?.hasMore || !previous.nextCursor)) return null;
    const query = new URLSearchParams({ productId, limit: '100' });
    if (previous?.nextCursor) query.set('cursor', previous.nextCursor);
    return `/api/v1/credential-batches?${query}`;
  };
  const credentialsKey = canReadCredentials && supportsProductSecret && productId ? `/api/v1/credentials?productId=${encodeURIComponent(productId)}&limit=100` : null;
  const exportsKey = canReadCredentials && productId && supportsDeviceSecret ? `/api/v1/credential-exports?productId=${encodeURIComponent(productId)}&limit=100` : null;
  const rotationsKey = canReadCredentials && productId ? `/api/v1/rotation-tasks?productId=${encodeURIComponent(productId)}&limit=100` : null;

  const { data: orderPages, isLoading: batchesLoading, isValidating: ordersValidating, error: batchesError,
    size: orderPageCount, setSize: setOrderPageCount, mutate: mutateBatches } = useSWRInfinite<CursorResult<CredentialOrderView>>(getOrderPageKey, openPlatformGetFetcher);
  const { data: credentialsData, isLoading: credentialsLoading, error: credentialsError, mutate: mutateCredentialOverview } = useSWR<CursorResult<CredentialSummaryView>>(credentialsKey, openPlatformGetFetcher);
  const deviceList = useDeviceCredentialList(canReadCredentials && supportsProductSecret && visibleTab === 'credentials' ? productId : undefined);
  const mutateDeviceCredentials = deviceList.mutate;
  const mutateCredentials = useCallback(() => Promise.all([mutateCredentialOverview(), mutateDeviceCredentials()]), [mutateCredentialOverview, mutateDeviceCredentials]);
  const { data: exportsData, isLoading: exportsLoading, error: exportsError, mutate: mutateExports } = useSWR<CursorResult<CredentialExportTaskView>>(exportsKey, openPlatformGetFetcher, { refreshInterval: (data) => data?.items.some((item) => ['PENDING', 'RUNNING'].includes(item.status)) ? 5000 : 0 });
  const getPreRegistrationPageKey = (pageIndex: number, previousPageData: CursorResult<CredentialPreRegistrationView> | null) => {
    if (!canReadCredentials || !productId || !preRegistrationMode) return null;
    if (pageIndex > 0 && (!previousPageData || !previousPageData.hasMore)) return null;
    const params = new URLSearchParams({ limit: '100' });
    if (previousPageData?.nextCursor) params.set('cursor', previousPageData.nextCursor);
    return `/api/v1/products/${encodeURIComponent(productId)}/pre-registrations?${params.toString()}`;
  };
  const { data: preRegistrationPages, isLoading: preRegistrationsLoading, error: preRegistrationsError, size: preRegistrationPageCount, setSize: setPreRegistrationPageCount, mutate: mutatePreRegistrations } = useSWRInfinite<CursorResult<CredentialPreRegistrationView>>(getPreRegistrationPageKey, openPlatformGetFetcher);
  const { data: rotationsData, isLoading: rotationsLoading, error: rotationsError, mutate: mutateRotations } = useSWR<CursorResult<CredentialRotationTaskView>>(rotationsKey, openPlatformGetFetcher);

  useEffect(() => {
    const lastPage = preRegistrationPages?.[preRegistrationPages.length - 1];
    if (preRegistrationPages && lastPage?.hasMore && preRegistrationPages.length === preRegistrationPageCount) {
      void setPreRegistrationPageCount(preRegistrationPageCount + 1);
    }
  }, [preRegistrationPageCount, preRegistrationPages, setPreRegistrationPageCount]);

  const batches = orderPages?.flatMap((page) => page.items) ?? [];
  const credentials = credentialsData?.items ?? [];
  const exports = exportsData?.items ?? [];
  const [exportClock, setExportClock] = useState(() => Date.now());
  const [exportDownloadPending, setExportDownloadPending] = useState<string | null>(null);
  useEffect(() => {
    if (!exportsData?.items.some((task) => task.retentionUntil != null && task.retentionUntil > Date.now())) return;
    // 在下一个下载截止时间触发本地刷新，不为按钮过期状态轮询接口。
    const deadlines = exportsData.items.flatMap((task) => task.retentionUntil != null && task.retentionUntil > Date.now() ? [task.retentionUntil] : []);
    if (deadlines.length === 0) return;
    const timer = window.setTimeout(() => setExportClock(Date.now()), Math.min(Math.max(1, Math.min(...deadlines) - Date.now()), 2147483647));
    return () => window.clearTimeout(timer);
  }, [exportsData, exportClock]);
  const preRegistrations = preRegistrationPages?.flatMap((page) => page.items) ?? [];
  const rotations = rotationsData?.items ?? [];
  const productSecret = credentials.find((credential) => credential.kind === 'PRODUCT_SECRET' && credential.credentialStatus === 'ACTIVE');
  const deviceCredentials = credentials.filter((credential) => credential.kind === 'DEVICE_SECRET');
  const selectedOrder = batches.find((order) => order.batchId === distributionOrderId) ?? batches[0];
  const claimOrder = batches.find((order) => order.batchId === claimOrderId);
  const distributionsKey = visibleTab === 'distributions' && selectedOrder ? orderDistributionsKey(selectedOrder.batchId) : null;
  const { data: distributionsData, isLoading: distributionsLoading, error: distributionsError, mutate: mutateDistributions } =
    useSWR<CredentialDistributionView[]>(distributionsKey, openPlatformGetFetcher);
  const sortedDistributions = [...(distributionsData ?? [])].sort((left, right) => right.createTime - left.createTime);
  const allocatedCount = batches.reduce((sum, order) => sum + order.allocatedQuantity, 0);
  const activeExports = exports.filter((item) => ['PENDING', 'RUNNING'].includes(item.status)).length;
  const canProvision = product?.lifecycleStatus === 'PUBLISHED';
  const canManageOrders = canProvision && supportsDeviceSecret;
  const canImportPreRegistrations = canProvision && preRegistrationMode && supportsProductSecret;
  const productSecretOnly = supportsProductSecret && !supportsDeviceSecret;
  const hasErrors = productError || batchesError || credentialsError || exportsError || preRegistrationsError || rotationsError || distributionsError;

  const refreshAll = async () => {
    await Promise.all([mutateBatches(), mutateCredentials(), mutateExports(), mutatePreRegistrations(), mutateRotations(), mutateDistributions()]);
  };

  const removePreRegistration = async () => {
    if (!canImportPreRegistrations || !pendingRemoval) return;
    setBusyAction(true);
    try {
      await openPlatformDelete(`/api/v1/pre-registrations/${encodeURIComponent(pendingRemoval.preRegistrationId)}`, { reasonCode: 'MANUAL_REMOVE', reason: '管理台移除预注册资格', expectedVersion: pendingRemoval.version });
      toast.success('预注册资格已移除。');
      setPendingRemoval(null);
      await mutatePreRegistrations();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '移除失败，请稍后重试。');
    } finally {
      setBusyAction(false);
    }
  };

  const downloadExport = async (task: CredentialExportTaskView, report = false) => {
    if (exportDownloadPending) return;
    if (task.retentionUntil == null || task.retentionUntil <= Date.now()) {
      toast.info('下载链接申请期限已结束，请重新创建导出任务。');
      return;
    }
    if (!canManageOrders) {
      toast.info('当前产品状态不允许签发下载链接。');
      return;
    }
    if (report ? !task.skipReportObjectKey : !['SUCCEEDED', 'PARTIALLY_SUCCEEDED'].includes(task.status)) return;
    setExportDownloadPending(`${task.exportId}:${report ? 'report' : 'credentials'}`);
    try {
      const endpoint = report ? 'skip-report/download-link' : 'download-link';
      const result = await openPlatformPost<{ downloadUrl: string; expiresAt: number }>(`/api/v1/credential-exports/${encodeURIComponent(task.exportId)}/${endpoint}`, {});
      toast.success(`下载链接已签发，将于 ${formatDateTime(result.expiresAt, '长期有效')} 失效。`);
      window.open(result.downloadUrl, '_blank', 'noopener,noreferrer');
    } catch (error) {
      toast.error(error instanceof OpenPlatformApiError ? error.message : '下载链接签发失败。');
    } finally {
      setExportDownloadPending(null);
    }
  };

  const openOrderDistributions = (batch: CredentialOrderView) => {
    setDistributionDetail(null);
    setDistributionOrderId(batch.batchId);
    setActiveTab('distributions');
  };

  const openDistributionDetail = (distribution: CredentialDistributionView) => setDistributionDetail(distribution);

  const loadMoreOrders = orderPages?.[orderPages.length - 1]?.hasMore && (
    <Button variant="outline" size="sm" disabled={ordersValidating} onClick={() => void setOrderPageCount(orderPageCount + 1)}>加载更多订单</Button>
  );

  const breadcrumbItems = [
    { to: '/projects', title: '项目' },
    { to: `/projects/${projectId}/products`, title: '产品' },
    { to: `/projects/${projectId}/products/${productId}`, title: product?.productName ?? '产品详情' },
  ];

  if (productLoading && !product) {
    return (
      <StyleAwareWrapper lyraClassName="flex flex-col gap-px bg-border p-px" defaultClassName="flex flex-col gap-4">
        <ProjectWorkspaceShell activePrimary="products" breadcrumbs={<BreadcrumbTrail title="凭证与量产" items={breadcrumbItems} />}><CredentialsPageSkeleton /></ProjectWorkspaceShell>
      </StyleAwareWrapper>
    );
  }

  if (!product) {
    return (
      <StyleAwareWrapper lyraClassName="flex flex-col gap-px bg-border p-px" defaultClassName="flex flex-col gap-4">
        <ProjectWorkspaceShell activePrimary="products" breadcrumbs={<BreadcrumbTrail title="凭证与量产" items={breadcrumbItems} />}>
          <ApiErrorAlert error={productError} message={productError?.message ?? '产品不存在。'} />
        </ProjectWorkspaceShell>
      </StyleAwareWrapper>
    );
  }

  return (
    <StyleAwareWrapper lyraClassName="flex flex-col gap-px bg-border p-px" defaultClassName="flex flex-col gap-4">
      <ProjectWorkspaceShell activePrimary="products" breadcrumbs={<BreadcrumbTrail title="凭证与量产" items={breadcrumbItems} />}>
        <div className="space-y-4">
          {hasErrors ? <ApiErrorAlert message="凭证数据加载失败，请刷新后重试。" /> : null}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <Button type="button" variant="ghost" size="sm" className="-ml-2 mb-1 gap-1 px-2 text-muted-foreground" nativeButton={false} render={<Link to={`/projects/${projectId}/products/${productId}`} />}>
                <ArrowLeft className="size-3.5" aria-hidden />
                返回产品
              </Button>
              <div className="flex flex-wrap items-center gap-2">
                <KeyRound className="size-5 shrink-0" aria-hidden />
                <h1 className="truncate text-lg font-semibold tracking-tight">{product.productName}</h1>
                <ProductLifecycleBadge status={product.lifecycleStatus} />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <span>Product ID</span><code className="font-mono">{product.productId}</code><CopyIdButton value={product.productId} label="Product ID" />
                <span className="text-border">·</span><span>{product.productModel || '未填写型号'}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {canManageOrders && <Button type="button" size="sm" variant="outline" onClick={() => setIssueCredentialKind('DEVICE_SECRET')}><Plus className="size-3.5" aria-hidden />手动签发</Button>}
              <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => void refreshAll()}>
                <RefreshCw className="size-3.5" aria-hidden /> 刷新状态
              </Button>
            </div>
          </div>

          <nav className="flex flex-wrap gap-1 rounded-lg border bg-muted/20 p-1" aria-label="产品功能">
            <Button type="button" variant="ghost" size="sm" className={PRODUCT_TAB_CLASS} nativeButton={false} render={<Link to={`/projects/${projectId}/products/${productId}`} />}><Boxes className="size-3.5" aria-hidden />产品概览</Button>
            <Button type="button" variant="ghost" size="sm" className={PRODUCT_TAB_CLASS} nativeButton={false} render={<Link to={`/projects/${projectId}/products/${productId}/model`} />}><KeyRound className="size-3.5" aria-hidden />物模型</Button>
            <Button type="button" variant="secondary" size="sm" className={`${PRODUCT_TAB_CLASS} bg-background shadow-sm`} nativeButton={false} render={<Link to={`/projects/${projectId}/products/${productId}/credentials`} />}><FileKey2 className="size-3.5" aria-hidden />凭证与量产</Button>
          </nav>

          {product.lifecycleStatus === 'DRAFT' ? (
            <section className="flex flex-col items-start gap-3 rounded-lg border border-dashed bg-muted/10 p-6" aria-labelledby="credentials-publish-title">
              <FileKey2 className="size-6 text-muted-foreground" aria-hidden />
              <h2 id="credentials-publish-title" className="text-base font-semibold">发布产品后，开始准备设备凭证</h2>
              <p className="max-w-xl text-sm leading-6 text-muted-foreground">先完成产品接入配置和物模型，再检查并发布。发布后即可按接入方式签发密钥、创建凭证订单或维护预注册名单。</p>
              <Button nativeButton={false} render={<Link to={`/projects/${projectId}/products/${productId}`} />}>返回产品，完成发布</Button>
            </section>
          ) : <>
          {!canProvision ? (
            <Alert className="rounded-xl border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-100">
              <CircleAlert className="size-4" aria-hidden />
              <AlertDescription>{product.lifecycleStatus === 'DEPRECATED' ? '产品已废弃，当前为只读档案。可查看历史凭证、订单和领取单；不再支持签发、变更、导出或下载密钥。' : '产品已停用，当前仅可查看历史数据。重新启用产品后可继续操作。'}</AlertDescription>
            </Alert>
          ) : null}
          {canProvision && productSecretOnly && product.bootstrapMode === 'OPEN' ? (
            <Alert className="rounded-xl border-primary/20 bg-primary/5">
              <ShieldCheck className="size-4 text-primary" aria-hidden />
              <AlertDescription>动态注册：无需提前登记 UUID。设备首次使用产品密钥注册后，领取设备密钥。</AlertDescription>
            </Alert>
          ) : null}
          {canProvision && productSecretOnly && product.bootstrapMode === 'STRICT' ? (
            <Alert className="rounded-xl border-primary/20 bg-primary/5">
              <ShieldCheck className="size-4 text-primary" aria-hidden />
              <AlertDescription>预注册：先添加 UUID 名单。名单内设备使用产品密钥注册后，领取设备密钥。</AlertDescription>
            </Alert>
          ) : null}


          {batchesLoading || credentialsLoading || exportsLoading || preRegistrationsLoading ? <RequestLoading label="正在加载凭证概览…" /> : batchesError || credentialsError || exportsError || preRegistrationsError ? null : <>
          {(supportsProductSecret || supportsDeviceSecret) && <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border bg-muted/10 px-3 py-2 text-xs" aria-label="凭证与量产状态">
            {supportsProductSecret && <span className="text-muted-foreground">设备凭证 <span className="ml-1 font-medium tabular-nums text-foreground">{credentialsData?.hasMore ? '≥ ' : ''}{formatNumber(deviceCredentials.length)}</span></span>}
            {supportsDeviceSecret ? <span className="text-muted-foreground">已领取 <span className="ml-1 font-medium tabular-nums text-foreground">{orderPages?.[orderPages.length - 1]?.hasMore ? '≥ ' : ''}{formatNumber(allocatedCount)}</span></span> : null}
            {supportsDeviceSecret ? <span className="text-muted-foreground">导出中 <span className="ml-1 font-medium tabular-nums text-foreground">{formatNumber(activeExports)}</span></span> : null}
          </div>}
          {supportsProductSecret ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2"><span className="text-sm font-medium">产品密钥</span>{productSecret ? statusBadge(credentialStatusLabel[productSecret.credentialStatus] ?? productSecret.credentialStatus, getCredentialTone(productSecret.credentialStatus)) : statusBadge('未签发', 'warning')}</div>
                {productSecret ? <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{productSecret.credentialId} · v{productSecret.versionNo}</p> : null}
              </div>
              <Button type="button" variant={productSecret ? 'destructive' : 'outline'} size="sm" onClick={() => productSecret ? setResetCredential(productSecret) : setIssueCredentialKind('PRODUCT_SECRET')} disabled={!canProvision}>{productSecret ? '强制重置产品密钥' : '签发产品密钥'}</Button>
            </div>
          ) : null}

          </>}
          <Tabs value={visibleTab} onValueChange={(value) => setActiveTab(value as string)} className="flex-col gap-4">
            <TabsList variant="line" className="w-full gap-1 justify-start overflow-x-auto rounded-none border-b px-0">
              {supportsDeviceSecret ? <TabsTrigger value="batches" className="shrink-0 px-3">凭证订单</TabsTrigger> : null}
              {supportsDeviceSecret ? <TabsTrigger value="distributions" className="shrink-0 px-3">领取单</TabsTrigger> : null}
              {supportsProductSecret && <TabsTrigger value="credentials" className="shrink-0 px-3">设备凭证</TabsTrigger>}
              {supportsDeviceSecret ? <TabsTrigger value="exports" className="shrink-0 px-3">导出记录</TabsTrigger> : null}
              {preRegistrationMode ? <TabsTrigger value="pre-registrations" className="shrink-0 px-3">预注册名单</TabsTrigger> : null}
              <TabsTrigger value="rotations" className="shrink-0 px-3">密钥轮换</TabsTrigger>
            </TabsList>

            <TabsContent value="batches" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-2"><div className="flex size-6 shrink-0 items-center justify-center rounded-md border border-border/60 bg-muted/40 text-muted-foreground"><PackagePlus className="size-3.5" aria-hidden /></div><h2 className="text-sm font-semibold leading-5">凭证订单</h2></div><Button type="button" size="sm" className="gap-1.5" onClick={() => setBatchDialogOpen(true)} disabled={!canManageOrders}><Plus className="size-3.5" aria-hidden />创建订单</Button></div>
              <div className="overflow-hidden rounded-xl border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>订单号</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead>订单总量</TableHead>
                      <TableHead>已领取数量</TableHead>
                      <TableHead>剩余数量</TableHead>
                      <TableHead>创建时间</TableHead>
                      <TableHead>失效时间</TableHead>
                      <TableHead>操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {batchesLoading || batchesError ? <RequestTableState colSpan={8} error={batchesError} loading={batchesLoading} onRetry={() => void mutateBatches()} /> : batches.length === 0 ? <TableRow><TableCell colSpan={8} className="h-32 text-center text-sm text-muted-foreground">{canProvision ? '还没有凭证订单，点击“创建订单”开始准备设备凭证。' : '没有历史凭证订单。'}</TableCell></TableRow> : batches.map((batch) => {
                      const expired = batch.expiresAt != null && batch.expiresAt <= Date.now();
                      const status = batch.status === 'EXHAUSTED' ? '已领完' : expired ? '已到期' : '可领取';
                      return <TableRow key={batch.batchId}>
                        <TableCell><code className="text-xs">{batch.batchId}</code></TableCell>
                        <TableCell>{statusBadge(status, canClaimOrder(batch) ? 'success' : 'default')}</TableCell>
                        <TableCell className="tabular-nums">{formatNumber(batch.targetQuantity)}</TableCell>
                        <TableCell className="tabular-nums">{formatNumber(batch.allocatedQuantity)}</TableCell>
                        <TableCell className="tabular-nums">{formatNumber(batch.availableCount)}</TableCell>
                        <TableCell>{formatDateTime(batch.createTime)}</TableCell>
                        <TableCell>{formatDateTime(batch.expiresAt, '长期有效')}</TableCell>
                        <TableCell><div className="flex flex-wrap gap-1.5">
                          <Button variant="outline" size="sm" onClick={() => setClaimOrderId(batch.batchId)} disabled={!canManageOrders || !canClaimOrder(batch)}><PackageCheck className="size-3.5" aria-hidden />创建领取单</Button>
                          <Button variant="ghost" size="sm" onClick={() => openOrderDistributions(batch)}><Eye className="size-3.5" aria-hidden />查看领取单</Button>
                        </div></TableCell>
                      </TableRow>;
                    })}
                  </TableBody>
                </Table>
              </div>
              {loadMoreOrders}
            </TabsContent>

            <TabsContent value="distributions" className="space-y-3">
              {distributionDetail ? <DistributionDetailPanel key={distributionDetail.distributionId} distribution={distributionDetail} canManage={canManageOrders} onClose={() => setDistributionDetail(null)} onExport={setExportDistribution} onUpdated={mutateCredentials} /> : <>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="distribution-source-order">来源订单</Label>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={selectedOrder?.batchId ?? ''} onValueChange={(value) => setDistributionOrderId(value ?? '')}>
                    <SelectTrigger id="distribution-source-order" aria-label="选择来源订单" className="w-full sm:w-80"><SelectValue placeholder="请选择订单" /></SelectTrigger>
                    <SelectContent>{batches.map((order) => <SelectItem key={order.batchId} value={order.batchId}>{order.batchId}</SelectItem>)}</SelectContent>
                  </Select>
                  {loadMoreOrders}
                  <Button className="ml-auto h-8!" onClick={() => selectedOrder && setClaimOrderId(selectedOrder.batchId)} disabled={!canManageOrders || !selectedOrder || !canClaimOrder(selectedOrder)}><Plus className="size-3.5" aria-hidden />创建领取单</Button>
                </div>
              </div>
              <div className="overflow-hidden rounded-xl border">
                <Table className="min-w-[66rem] table-fixed text-left [&_td]:px-3 [&_th]:px-3">
                  <colgroup>
                    <col className="w-[24%]" />
                    <col />
                    <col className="w-[14%]" />
                    <col />
                    <col className="w-70" />
                  </colgroup>
                  <TableHeader>
                    <TableRow>
                      <TableHead>领取单号</TableHead>
                      <TableHead>领取用途</TableHead>
                      <TableHead>领取数量</TableHead>
                      <TableHead>领取时间</TableHead>
                      <TableHead>操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {batchesLoading || distributionsLoading || batchesError || distributionsError ? <RequestTableState colSpan={5} error={batchesError || distributionsError} loading={batchesLoading || distributionsLoading} onRetry={() => void (batchesError ? mutateBatches() : mutateDistributions())} /> : sortedDistributions.length === 0 ? <TableRow><TableCell colSpan={5} className="h-32 text-center text-sm text-muted-foreground">{selectedOrder ? '这笔订单还没有领取记录。' : '请先创建凭证订单。'}</TableCell></TableRow> : sortedDistributions.map((distribution) => <TableRow key={distribution.distributionId} className="transition-colors hover:bg-muted/20">
                      <TableCell>{distribution.distributionId}</TableCell>
                      <TableCell className="whitespace-normal [overflow-wrap:anywhere]">{distribution.description || '—'}</TableCell>
                      <TableCell className="tabular-nums">{formatNumber(distribution.requestedQuantity)}</TableCell>
                      <TableCell className="tabular-nums">{formatDateTime(distribution.createTime)}</TableCell>
                      <TableCell>
                        <div className="flex w-max items-center gap-1.5">
                          <Button type="button" variant="ghost" size="sm" className="pl-0!" onClick={() => openDistributionDetail(distribution)}>查看凭证</Button>
                          <DistributionTokenButton key={canViewToken ? session?.sessionId : 'disabled'} distributionId={distribution.distributionId} allowed={canViewToken && !!session} />
                          {canManageOrders && <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => setExportDistribution(distribution)}><CloudDownload className="size-3.5" aria-hidden />导出</Button>}
                        </div>
                      </TableCell>
                    </TableRow>)}
                  </TableBody>
                </Table>
              </div>
              </>}
            </TabsContent>

            {supportsProductSecret && <TabsContent value="credentials">
              <DeviceCredentialList list={deviceList} canManage={canProvision} onUpdated={mutateCredentialOverview}
                emptyMessage={product.bootstrapMode === 'OPEN' ? '设备完成动态注册后会显示在这里。' : '暂无设备凭证。'} />
            </TabsContent>}

            <TabsContent value="exports" className="space-y-3">
              <h2 className="text-sm font-semibold">导出任务</h2>
              <div className="overflow-hidden rounded-xl border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>任务号</TableHead>
                      <TableHead>创建时间</TableHead>
                      <TableHead>领取单号</TableHead>
                      <TableHead>预计导出数量</TableHead>
                      <TableHead>格式</TableHead>
                      <TableHead>结果</TableHead>
                      <TableHead>操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>{exportsLoading || exportsError ? <RequestTableState colSpan={7} error={exportsError} loading={exportsLoading} onRetry={() => void mutateExports()} /> : exports.length === 0 ? <TableRow><TableCell colSpan={7} className="h-32 text-center text-muted-foreground text-sm">还没有导出记录。请先从领取单中创建导出任务。</TableCell></TableRow> : exports.map((task) => {
                    const completed = ['SUCCEEDED', 'PARTIALLY_SUCCEEDED'].includes(task.status);
                    const skippedCount = completed ? Math.max(0, task.expectedCount - task.successCount) : 0;
                    const emptyFile = completed && task.successCount === 0;
                    const expired = task.retentionUntil != null && task.retentionUntil <= Math.max(exportClock, Date.now());
                    const downloadDisabled = !canManageOrders || task.retentionUntil == null || expired || exportDownloadPending != null;
                    return <TableRow key={task.exportId} className="transition-colors hover:bg-muted/20">
                      <TableCell className="font-medium">{task.exportId}</TableCell>
                      <TableCell>{formatDateTime(task.createTime)}</TableCell>
                      <TableCell className="font-mono text-xs">{task.distributionId}</TableCell>
                      <TableCell className="tabular-nums">{formatNumber(task.expectedCount)}</TableCell>
                      <TableCell><Badge variant="outline">{task.format}</Badge></TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2 whitespace-nowrap">
                          {statusBadge(emptyFile ? '已完成 · 无凭证数据' : exportStatusLabel[task.status] ?? task.status, getExportTone(task.status))}
                          {completed && <span className="text-xs text-muted-foreground">成功 {formatNumber(task.successCount)} 项 · 跳过 {formatNumber(skippedCount)} 项</span>}
                          {(skippedCount > 0 || task.status === 'FAILED') && <ExportReasons task={task} canReadReport={canManageOrders} />}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => void downloadExport(task)} disabled={!completed || downloadDisabled}>
                            {exportDownloadPending === `${task.exportId}:credentials` ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <CloudDownload className="size-3.5" aria-hidden />}
                            {emptyFile ? '下载空凭证文件' : '下载凭证'}
                          </Button>
                          {task.skipReportObjectKey && <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => void downloadExport(task, true)} disabled={downloadDisabled}>
                            {exportDownloadPending === `${task.exportId}:report` ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <CloudDownload className="size-3.5" aria-hidden />}
                            下载未导出明细
                          </Button>}
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">{expired ? '下载链接申请已截止' : task.retentionUntil != null ? `链接申请截止 ${formatDateTime(task.retentionUntil, '长期有效')}` : completed ? '未设置链接申请期限' : ['PENDING', 'RUNNING'].includes(task.status) ? '完成后可申请下载链接' : '当前任务不可下载'}</div>
                      </TableCell>
                    </TableRow>;
                  })}</TableBody>
                </Table>
              </div>
            </TabsContent>

            <TabsContent value="pre-registrations" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">预注册名单</h2><Button type="button" size="sm" className="gap-1.5" onClick={() => setPreRegistrationDialogOpen(true)} disabled={!canImportPreRegistrations}><Upload className="size-3.5" aria-hidden />添加 UUID</Button></div>
              <div className="overflow-hidden rounded-xl border">
                <Table>
                  <TableHeader><TableRow><TableHead>UUID</TableHead><TableHead>状态</TableHead><TableHead>有效期</TableHead><TableHead>备注</TableHead><TableHead>操作</TableHead></TableRow></TableHeader>
                  <TableBody>{preRegistrationsLoading || preRegistrationsError ? <RequestTableState colSpan={5} error={preRegistrationsError} loading={preRegistrationsLoading} onRetry={() => void mutatePreRegistrations()} /> : preRegistrations.length === 0 ? <TableRow><TableCell colSpan={5} className="h-32 text-center text-sm text-muted-foreground">还没有预注册设备。添加 UUID 后，名单内设备才可首次注册。</TableCell></TableRow> : preRegistrations.map((item) => <TableRow key={item.preRegistrationId} className="transition-colors hover:bg-muted/20">
                    <TableCell><code className="font-mono text-xs">{item.hardwareUuid}</code><div className="mt-1 text-xs text-muted-foreground">代次 {item.registrationGeneration}</div></TableCell>
                    <TableCell>{statusBadge(preRegistrationStatusLabel[item.status] ?? item.status, getPreRegistrationTone(item.status))}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{formatDateTime(item.expiresAt, '长期有效')}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{item.note || '—'}</TableCell>
                    <TableCell><Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setPendingRemoval(item)} disabled={!canImportPreRegistrations || item.status !== 'PENDING'}>移除</Button></TableCell>
                  </TableRow>)}</TableBody>
                </Table>
              </div>
            </TabsContent>

            <TabsContent value="rotations" className="space-y-3">
              <div className="overflow-hidden rounded-xl border">
                <Table>
                  <TableHeader><TableRow><TableHead>设备</TableHead><TableHead>任务状态</TableHead><TableHead>当前 / 候选版本</TableHead><TableHead>领取截止</TableHead><TableHead>安全模式</TableHead></TableRow></TableHeader>
                  <TableBody>{rotationsLoading || rotationsError ? <RequestTableState colSpan={5} error={rotationsError} loading={rotationsLoading} onRetry={() => void mutateRotations()} /> : rotations.length === 0 ? <TableRow><TableCell colSpan={5} className="h-32 text-center text-sm text-muted-foreground">还没有轮换任务。</TableCell></TableRow> : rotations.map((task) => <TableRow key={task.taskId} className="transition-colors hover:bg-muted/20">
                    <TableCell><div className="font-medium">{task.hardwareUuid || '—'}</div><div className="mt-1 font-mono text-xs text-muted-foreground">{maskId(task.hardwareUuid)}</div></TableCell>
                    <TableCell>{statusBadge(rotationStatusLabel[task.status] ?? task.status, getRotationTone(task.status))}<div className="mt-1 text-xs text-muted-foreground">{task.reasonCode}</div></TableCell>
                    <TableCell className="font-mono text-xs">v{task.currentCredentialVersion} → {task.replacementCredentialVersion ? `v${task.replacementCredentialVersion}` : '待签发'}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{formatDateTime(task.claimDeadline, '长期有效')}</TableCell>
                    <TableCell><Badge variant="outline">{task.enforcementMode === 'SECURITY_ENFORCED' ? '强制轮换' : '普通轮换'}</Badge></TableCell>
                  </TableRow>)}</TableBody>
                </Table>
              </div>
            </TabsContent>
          </Tabs>
          </>}
        </div>
      </ProjectWorkspaceShell>

      {batchDialogOpen && canManageOrders && <CreateOrderDialog onOpenChange={setBatchDialogOpen} productId={productId} onCreated={async () => { setActiveTab('batches'); await mutateBatches(); }} />}
      {canManageOrders && claimOrder && <CreateDistributionDialog key={claimOrder.batchId} batch={claimOrder} onOpenChange={(open) => { if (!open) setClaimOrderId(''); }} onReviewRecords={async (distribution) => {
        setDistributionOrderId(claimOrder.batchId);
        setDistributionDetail(distribution ?? null);
        setActiveTab('distributions');
        await Promise.all([mutateBatches(), mutateCredentials(), mutateCache(orderDistributionsKey(claimOrder.batchId))]);
      }} />}
      <ExportDialog distribution={canManageOrders ? exportDistribution : null} onOpenChange={(open) => { if (!open) setExportDistribution(null); }} onCreated={async () => { setActiveTab('exports'); await mutateExports(); }} />
      <PreRegistrationDialog open={preRegistrationDialogOpen && canImportPreRegistrations} onOpenChange={setPreRegistrationDialogOpen} productId={productId} onCreated={mutatePreRegistrations} />
      <IssueCredentialDialog open={canProvision && issueCredentialKind != null} kind={issueCredentialKind ?? 'PRODUCT_SECRET'} productId={productId} onOpenChange={(open) => { if (!open) setIssueCredentialKind(null); }} onDelivered={(next) => { setDelivery(next); void mutateCredentials(); }} />
      <ResetProductSecretDialog credential={canProvision ? resetCredential : null} onOpenChange={(open) => { if (!open) setResetCredential(null); }} onDelivered={async (next) => { setDelivery(next); await mutateCredentials(); }} />
      <OneTimeSecretDialog delivery={delivery} onOpenChange={(open) => { if (!open) setDelivery(null); }} />

      <AlertDialog open={canImportPreRegistrations && pendingRemoval != null} onOpenChange={(open) => { if (!open && !busyAction) setPendingRemoval(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>移除这条预注册资格？</AlertDialogTitle><AlertDialogDescription>只有尚未绑定的资格可以移除。移除后该 Hardware Identity 不会再自动领取设备凭证。</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel disabled={busyAction}>取消</AlertDialogCancel><AlertDialogAction variant="destructive" disabled={busyAction} onClick={(event) => { event.preventDefault(); void removePreRegistration(); }}>{busyAction ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}确认移除</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </StyleAwareWrapper>
  );
}

export default ProductCredentialsPage;
