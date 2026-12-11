import { devicePath, deviceRequest, type DeviceDetail } from '@/api/device/client';
import { connectivityBlockReason } from '@/api/device/connectivity';
import { OpenPlatformApiError } from '@/api/iam/client';
import { apiCode } from '@/api/response';
import { useDeviceResource } from './use-device-resource';

export function useCommandAvailability(projectId: string, deviceId: string) {
  const resource = useDeviceResource<DeviceDetail>(projectId, devicePath(deviceId));
  const error = resource.error;
  const transient = error instanceof OpenPlatformApiError && (
    error.status === 0 || error.status === 408 || error.status === 429 || error.status >= 500 ||
    error.code === apiCode.deviceDependencyTimeout || error.code === apiCode.deviceResultUnknown ||
    (error.code !== undefined && error.code >= 500 && error.code < 600)
  );
  const blocked = error && !transient
    ? '设备信息读取失败，请刷新设备后重试。'
    : connectivityBlockReason(resource.data?.connectivity);
  async function verifyOnline() {
    const latest = await resource.mutate(
      () => deviceRequest<DeviceDetail>(projectId, devicePath(deviceId)),
      { revalidate: false, throwOnError: true },
    );
    if (!latest) throw new Error('设备在线状态未确认，暂时无法发送指令。');
    const reason = connectivityBlockReason(latest.connectivity);
    if (reason) throw new Error(reason);
    if (latest.lifecycle !== 'ACTIVE') throw new Error('设备尚未激活、已停用或正在解绑，无法发送指令。');
  }
  return { blocked, verifyOnline };
}
