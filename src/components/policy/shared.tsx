import { apiCode } from '@/api/response';
import { useId, useRef, useState, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ErrorNotice } from '@/components/iam/error-notice';
import { OpenPlatformApiError } from '@/api/iam/client';
import { statusLabels } from '@/api/policy/client';
import { useIam } from '@/context/iam-context/identity';
import { cn } from '@/lib/utils';
export function PolicySelect({ value, options, onValueChange, disabled, label, placeholder, required, errorMessage }: {
  value: string | null;
  options: { value: string; label: string; disabled?: boolean }[];
  onValueChange: (value: string) => void;
  disabled?: boolean;
  label: string;
  placeholder?: string;
  required?: boolean;
  errorMessage?: string;
}) {
  const [touched, setTouched] = useState(false);
  const open = useRef(false);
  const messageId = useId();
  const message = errorMessage || (required && !disabled && touched && !value ? `请选择${label}。` : '');
  return <>
    <Select value={value} disabled={disabled} required={required}
      onOpenChange={(next) => {
        open.current = next;
        if (required && !next) setTouched(true);
      }}
      onValueChange={(next) => { if (next !== null) onValueChange(next); }}>
      <SelectTrigger
        className="w-full min-w-0 aria-invalid:disabled:opacity-100"
        aria-label={label}
        aria-required={required}
        aria-invalid={message ? true : undefined}
        aria-describedby={message ? messageId : undefined}
        onBlur={() => { if (required && !open.current) setTouched(true); }}
      >
        <SelectValue className="min-w-0">
          <span className="truncate">{options.find(option => option.value === value)?.label ?? value ?? placeholder}</span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent className={cn('rounded-md!', options.some(option => option.disabled) && 'min-w-64!')} alignItemWithTrigger={false}>
        {options.map(option => <SelectItem key={option.value} value={option.value} disabled={option.disabled}><span className="truncate">{option.label}</span></SelectItem>)}
      </SelectContent>
    </Select>
    {message && <p id={messageId} role="alert" className="text-sm text-destructive">{message}</p>}
  </>;
}
export function Status({ value }: { value: string }) {
  return <Badge variant="outline" className={cn('whitespace-nowrap font-normal', ['ACTIVE', 'CURRENT', 'VALID'].includes(value) && 'border-emerald-600/25 bg-emerald-600/5 text-emerald-700 dark:text-emerald-400')}>{statusLabels[value] ?? value}</Badge>;
}
export function Loading() { return <div role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />正在读取…</div>; }
export function Failure({ error, retry }: { error: unknown; retry?: () => unknown }) { return error ? <ErrorNotice error={error} retry={retry} /> : null; }
export function CatalogFailure({ projectId, source, error, retry }: {
  projectId: string; source: 'platform' | 'atop'; error: unknown; retry: () => unknown;
}) {
  const { authorization } = useIam();
  const projectAuthorization = authorization.data?.projectId === projectId ? authorization.data : undefined;
  const catalog = source === 'platform' ? '平台权限目录' : '设备 ATOP 接口目录';
  let description: string | undefined;
  if (error instanceof OpenPlatformApiError) {
    if (error.code === apiCode.forbidden || error.status === 403) {
      if (!projectAuthorization) description = `无法读取${catalog}。请确认当前项目角色有「查看授权策略」权限；若能打开策略草稿，请联系管理员检查目录接口登记。`;
      else if (projectAuthorization.permissionCodes.includes('policy:read')) description = `当前项目已有「查看授权策略」权限，但${catalog}请求仍被拒绝。请联系管理员检查目录接口是否已登记并生效。`;
      else description = `当前项目角色缺少「查看授权策略」权限，无法读取${catalog}。`;
    }
  }
  return <ErrorNotice error={error} retry={retry} title={`无法读取${catalog}`} description={description} />;
}
export function Field({ title, children, hint }: { title: string; children: ReactNode; hint?: string }) { return <label className="flex min-w-0 flex-col gap-2 self-start text-xs"><span className="min-h-5 font-medium leading-5">{title}</span>{children}{hint && <span className="text-xs font-normal leading-5 text-muted-foreground">{hint}</span>}</label>; }
export function Pager({ previous, next, busy }: { previous?: () => void; next?: () => void; busy?: boolean }) {
  return <div className="flex items-center justify-end gap-2"><Button size="sm" variant="outline" disabled={!previous || busy} onClick={previous}>上一页</Button><Button size="sm" variant="outline" disabled={!next || busy} onClick={next}>下一页</Button></div>;
}
