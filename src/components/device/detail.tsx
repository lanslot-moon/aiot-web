import { apiCode } from '@/api/response';
import { formatDateTime } from '@/lib/date-time';
import { cn } from '@/lib/utils';
import { DeviceTable as DataTable } from './layout';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ChevronDown, ChevronUp, RefreshCw, Send, History, LayoutDashboard, FolderTree, Cpu } from 'lucide-react';
import { ProductIconPreview } from '@/components/open-platform/product-icon-preview';
import { CopyIdButton } from '@/components/open-platform/copy-id-button';
import VirtualDeviceDebug from './simulation';
import { Action, ErrorNotice, Loading } from '@/components/iam/shared';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useResource } from '@/components/iam/shared-utils';
import { request, OpenPlatformApiError } from '@/api/iam/client';
import type { ProductDetailView, ThingModelDefinition } from '@/types/apps/open-platform';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { devicePath, groupPath, deviceRequest, nodeLabels, type DeviceDetail, type DeviceMembership, type HardwareProfile } from '@/api/device/client';
import { HardwareObservationDetails } from './hardware-observation';
import { CursorList, LifecycleBadge } from './shared';
import { useDeviceResource } from './use-device-resource';
import ResourceTags from './tags';
import DeviceCommands from './commands';
import { ReportRecords } from './report-records';
import DeviceUnbindActions from './unbind-actions';
import { DeviceCredentialRotation } from './credential-rotation';
import { ConnectivityBadge } from './connectivity-badge';
import { DeviceSection as Panel, DeviceTabsNav, DetailField } from './layout';

function useDeviceProduct(projectId: string, productId?: string) {
  return useResource<ProductDetailView>(
    productId ? `/api/v1/products/${encodeURIComponent(productId)}` : null,
    'product:view',
    url => request(url, 'GET', undefined, { projectId }),
    `device-product:${projectId}`,
  );
}

function DeviceProduct({ projectId, productId, product }: { projectId: string; productId: string; product: ReturnType<typeof useDeviceProduct> }) {
  const denied = product.error instanceof OpenPlatformApiError && (product.error.status === 403 || product.error.code === apiCode.forbidden);
  return <div className="min-w-0 space-y-1">
    {product.data ? (
      <Link className="break-words underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
        to={`/projects/${encodeURIComponent(projectId)}/products/${encodeURIComponent(productId)}`}>
        {product.data.productName}
      </Link>
    ) : product.error ? (
      <div className="flex flex-wrap items-center gap-2" role="status">
        <span className="text-muted-foreground">{denied ? '暂无权限查看产品信息' : '产品信息加载失败'}</span>
        {!denied && <Button type="button" variant="link" className="h-auto! p-0!" disabled={product.isValidating} onClick={() => void product.mutate()}>重新加载</Button>}
      </div>
    ) : <div role="status"><Skeleton className="h-5 w-36 max-w-full" /><span className="sr-only">正在加载所属产品</span></div>}

  </div>;
}

function Hardware({ projectId, id }: { projectId: string; id: string }) {
  const resource = useDeviceResource<HardwareProfile>(projectId, `${devicePath(id)}/hardware-profile`);
  return <div className="space-y-4"><ErrorNotice error={resource.error} presentation={resource.data ? 'toast' : 'empty'} title={resource.data ? '设备信息更新失败' : '设备信息加载失败'} retry={() => resource.mutate()} />{resource.isLoading && <Loading />}{resource.data && <div className={cn('grid gap-4', resource.data.verified && resource.data.reported && 'lg:grid-cols-2')}>
    {resource.data.verified && <HardwareObservationDetails title="可信登记资料" value={resource.data.verified} />}
    {resource.data.reported && <HardwareObservationDetails title="设备自报资料" value={resource.data.reported} />}
    {!resource.data.verified && !resource.data.reported && <p className="text-sm text-muted-foreground">尚未收到硬件资料。</p>}
  </div>}</div>;
}

function DeviceReports({ projectId, device }: { projectId: string; device: DeviceDetail }) {
  const model = useResource<ThingModelDefinition | null>(
    `/api/v1/products/${encodeURIComponent(device.productId)}/model/published`, 'product:view',
    path => request(path, 'GET', undefined, { projectId }), `command-model:${projectId}`,
  );
  return <>
    <ErrorNotice error={model.error} presentation="toast" title="物模型加载失败" retry={() => model.mutate()} />
    {model.isLoading && <Loading />}
    {model.data && <ReportRecords key={`${device.deviceId}:${model.data.modelRevision}`} projectId={projectId} device={device} model={model.data} />}
  </>;
}

export default function DeviceDetails({ projectId, id, back, openGroup, backLabel = '返回设备列表' }: { projectId: string; id: string; back: () => void; openGroup: (id: string) => void; backLabel?: string }) {
  const [tab, setTab] = useState('profile');
  const [summaryOpen, setSummaryOpen] = useState(true);
  const resource = useDeviceResource<DeviceDetail>(projectId, devicePath(id));
  const device = resource.data;
  const revalidateDevice = resource.mutate;
  useEffect(() => {
    const refreshWhenVisible = () => {
      if (!document.hidden) void revalidateDevice().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => document.removeEventListener('visibilitychange', refreshWhenVisible);
  }, [revalidateDevice]);
  useEffect(() => {
    if (device?.lifecycle !== 'DELETING') return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function checkProgress() {
      try {
        const latest = await revalidateDevice();
        if (cancelled || latest?.lifecycle !== 'DELETING') return;
      } catch (error) {
        if (cancelled) return;
        if (error instanceof OpenPlatformApiError) {
          if (error.status === 404 || error.code === apiCode.deviceNotFound) { back(); return; }
          if (error.status === 401 || error.status === 403) return;
        }
      }
      if (!cancelled) timer = setTimeout(() => void checkProgress(), 3000);
    }
    timer = setTimeout(() => void checkProgress(), 3000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [device?.lifecycle, revalidateDevice, back]);
  const product = useDeviceProduct(projectId, device?.productId);
  const refresh = () => { void resource.mutate(); };
  const debugAllowed = device?.lifecycle === 'ACTIVE' || (!!device?.virtualDevice && device.lifecycle === 'PENDING_ACTIVATION');
  const debugUnavailableReason = device?.lifecycle === 'PENDING_ACTIVATION' ? '设备尚未激活，激活后才能使用设备调试。' : device?.lifecycle === 'DISABLED' ? '设备已停用，启用且已激活后才能使用设备调试。' : '设备当前状态不支持调试。';
  return <div className="min-w-0 space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Button variant="ghost" size="sm" onClick={back}><ArrowLeft className="size-4" />{backLabel}</Button>
      <Button variant="outline" size="sm" disabled={resource.isValidating} onClick={refresh}><RefreshCw className="size-4" />刷新设备</Button>
    </div>
    <ErrorNotice error={resource.error} presentation={device ? 'inline' : 'empty'}
      title={device ? '设备详情刷新失败' : '设备信息加载失败'}
      description={device ? '设备详情刷新失败，当前显示上次读取的信息。' : undefined}
      retry={() => resource.mutate()} />
    {resource.isLoading && <Loading />}
    {device && <>
      <Collapsible open={summaryOpen} onOpenChange={setSummaryOpen} render={<header />} className="rounded-xl border bg-muted/15 p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2"><h2 className="min-w-0 break-words text-lg font-semibold tracking-tight">{device.deviceName}</h2><LifecycleBadge value={device.lifecycle} /></div>
          <CollapsibleTrigger render={<Button type="button" variant="ghost" size="sm" />} className="shrink-0" aria-label={summaryOpen ? '收起设备信息' : '展开设备信息'}>
            {summaryOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}{summaryOpen ? '收起' : '展开'}
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent>
        <div className="mt-2 flex flex-col items-start justify-between gap-2 lg:flex-row">
          <div className="flex min-w-0 w-full flex-1 items-start gap-4">
            {product.isLoading ? <Skeleton className="size-14 shrink-0 rounded-lg" /> : <ProductIconPreview key={product.data?.iconUrl ?? device.productId} iconUrl={product.data?.iconUrl} productName={product.data?.productName ?? '所属产品'} />}
            <div className="min-w-0 space-y-2">
              <div className="text-sm text-muted-foreground"><DeviceProduct projectId={projectId} productId={device.productId} product={product} /></div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"><span>{device.virtualDevice ? '虚拟设备' : '实体设备'}</span><span aria-hidden className="size-1 rounded-full bg-border" /><span>{nodeLabels[device.nodeType]}</span></div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2" aria-label="设备管理操作">
            {device.lifecycle !== 'DELETING' && <Action label="编辑资料" submitLabel="保存更改" permission="device:update" description="设备名称可以修改或重复，设备 ID 和产品归属保持不变。" initial={{ deviceName: device.deviceName ?? '', description: device.description ?? '' }} fields={[{ name: 'deviceName', label: '设备名称', required: true, maxLength: 128 }, { name: 'description', label: '说明', type: 'textarea', maxLength: 512 }]} run={async v => { await deviceRequest(projectId, `${devicePath(id)}/profile`, 'PUT', { deviceName: v.deviceName.trim(), description: v.description.trim() || null, customIconUrl: device.customIconUrl });  }} done={refresh} />}
          {device.lifecycle !== 'DELETING' && <Action label={device.lifecycle === 'DISABLED' ? '启用设备' : '停用设备'} submitLabel={device.lifecycle === 'DISABLED' ? '确认启用' : '确认停用'} permission="device:update" description={device.lifecycle === 'DISABLED' ? '启用后按已有激活事实恢复管理状态，不代表设备立即在线。' : '停用会限制设备接入，保留设备档案和首次激活记录。提交后不等待设备断线确认。'} fields={[{ name: 'reason', label: '操作说明（选填）', type: 'textarea', maxLength: 512 }]} run={async v => { try { await deviceRequest(projectId, `${devicePath(id)}/enabled`, 'PUT', { enabled: device.lifecycle === 'DISABLED', reason: v.reason.trim() || null });  } finally { refresh(); } }} />}
          {device.authRoute === 'DEVICE_SECRET' && device.lifecycle !== 'DELETING' && <DeviceCredentialRotation projectId={projectId} productId={device.productId} deviceId={id} enabled={product.data?.lifecycleStatus === 'PUBLISHED' && (device.lifecycle === 'ACTIVE' || !!device.activation)} />}
          <DeviceUnbindActions projectId={projectId} device={device} done={back} />
          </div>
        </div>
        <div className="mt-2 flex min-w-0 flex-col gap-1 border-t pt-2 text-xs text-muted-foreground sm:flex-row sm:items-center sm:gap-2"><span className="shrink-0">设备 ID</span><div className="flex min-w-0 items-center gap-1"><code className="truncate font-mono" title={id}>{id}</code><CopyIdButton value={id} label="设备 ID" /></div></div>
        </CollapsibleContent>
      </Collapsible>
      {device.lifecycle === 'DELETING' && <p role="status" className="rounded-lg border bg-muted/30 p-3 text-sm">设备正在解绑或清理数据，资料和分类已停止编辑。若处理未完成，请对同一设备重试原操作；不要将部分失败视为操作未执行。</p>}
      <Tabs value={tab} onValueChange={value => { const next = String(value); if (next === 'commands' && !debugAllowed) return; setTab(next); if (next === 'commands' || next === 'reports') setSummaryOpen(false); }} className="min-w-0 flex-col! gap-2">
        <DeviceTabsNav variant="default" label="设备详情" items={[{ value: 'profile', label: '设备概览', icon: LayoutDashboard }, { value: 'hardware', label: '硬件资料', icon: Cpu }, { value: 'groups', label: '所属分组', icon: FolderTree }, { value: 'commands', label: '设备调试', icon: Send, disabled: !debugAllowed, disabledReason: debugAllowed ? undefined : debugUnavailableReason }, { value: 'reports', label: '上报记录', icon: History }]} />
        {!debugAllowed && <p role="status" className="px-1 text-xs text-muted-foreground">{debugUnavailableReason}</p>}
        <TabsContent value="profile" className="space-y-4">
          <div className="grid overflow-hidden rounded-xl border xl:grid-cols-[minmax(0,1.7fr)_minmax(18rem,1fr)]">
            <section className="min-w-0 p-4 sm:p-5">
              <CardTitle className="mb-4 text-base">设备资料</CardTitle>
              <dl className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
                <DetailField label="设备名称" fullWidth>{device.deviceName}</DetailField>
                <DetailField label="产品 ID" fullWidth><Link className="underline-offset-4 hover:underline" to={'/projects/' + encodeURIComponent(projectId) + '/products/' + encodeURIComponent(device.productId)}>{device.productId}</Link></DetailField>
                <DetailField label="硬件标识" fullWidth>{device.hardwareUuid}</DetailField>
                <DetailField label="在线状态" fullWidth><ConnectivityBadge value={resource.error ? undefined : device.connectivity} /></DetailField>
                <DetailField label="设备说明" fullWidth>{device.description || '暂无说明'}</DetailField>
              </dl>
            </section>
            <section className="min-w-0 border-t bg-muted/15 p-4 sm:p-5 xl:border-t-0 xl:border-l">
              <CardTitle className="mb-4 text-base">接入记录</CardTitle>
              <dl className="grid gap-x-6 gap-y-6 sm:grid-cols-2 xl:grid-cols-1">
                <DetailField label="认证方式">{{ DEVICE_SECRET: '设备密钥认证', CUSTOM: '自定义认证', GATEWAY_ASSERTED: '网关代理认证' }[device.authRoute] ?? device.authRoute}</DetailField>
                <DetailField label="首次认证">{device.activation?.activatedAt ? formatDateTime(device.activation.activatedAt) : '尚无认证记录'}</DetailField>
                <DetailField label="激活记录时间">{formatDateTime(device.activation?.observedAt)}</DetailField>
                <DetailField label="创建时间">{formatDateTime(device.createTime)}</DetailField>
                <DetailField label="最近更新">{formatDateTime(device.updateTime)}</DetailField>
              </dl>
            </section>
          </div>
          {tab === 'profile' && <Panel title="设备标签"><ResourceTags projectId={projectId} path={devicePath(id)} readOnly /></Panel>}
        </TabsContent>
        <TabsContent value="groups">{tab === 'groups' && <CursorList<DeviceMembership> projectId={projectId} path={`${devicePath(id)}/groups`} emptyTitle="尚未加入分组" emptyDescription="到静态分组的成员页添加设备，这里只显示直接所属组。">{(items, reload) => <DataTable rows={items} columns={[{ label: '分组', render: m => <Button variant="link" onClick={() => openGroup(m.groupId)}>{m.name}</Button> }, { label: '加入时间', render: m => formatDateTime(m.joinedAt) }, ...device.lifecycle !== 'DELETING' ? [{ label: '操作', render: (m: DeviceMembership) => <Action label="移出分组" permission="device:update" description={`只移除与「${m.name}」的直接关系，不删除设备，也不影响其他组。`} run={async () => { await deviceRequest(projectId, `${groupPath(m.groupId)}/devices/${encodeURIComponent(id)}`, 'DELETE');  }} done={reload} /> }] : []]} />}</CursorList>}</TabsContent>
        <TabsContent value="hardware">{tab === 'hardware' && <Hardware projectId={projectId} id={id} />}</TabsContent>
        <TabsContent value="commands">{tab === 'commands' && (debugAllowed ? device.virtualDevice ? <VirtualDeviceDebug key={`${projectId}:${id}`} projectId={projectId} device={device} /> : <DeviceCommands key={id} projectId={projectId} device={device} /> : <p role="status" className="rounded-lg border bg-muted/20 p-4 text-sm">{debugUnavailableReason}</p>)}</TabsContent>
        <TabsContent value="reports">{tab === 'reports' && <DeviceReports projectId={projectId} device={device} />}</TabsContent>
      </Tabs>
    </>}
  </div>;
}
