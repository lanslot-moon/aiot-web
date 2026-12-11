import type { Execution, RuleNode } from '@/api/rule-engine/client';
import { formatDateTime } from '@/lib/date-time';
import { cn } from '@/lib/utils';
import { isObject, nodeSummary, portLabels } from './graph';

const reasons: Record<string, string> = {
  ASSERT: '已确认异常', RESOLVE: '已确认恢复', MISSING_FIELD: '缺少判断所需的字段',
  OUT_OF_ORDER: '样本到达顺序早于已处理样本', STALE_SAMPLE: '样本已过期',
  WAITING_FOR_SAMPLES: '正在等待更多样本', INSUFFICIENT_WINDOW_SAMPLES: '窗口内的样本数不足',
  WINDOW_OPEN: '统计窗口仍在收集样本', WINDOW_CLOSED: '已按关闭窗口的统计值判定',
  MISSING_NUMERIC_SAMPLE: '缺少数值样本', INSUFFICIENT_SAMPLE_COVERAGE: '采样覆盖时间不足',
  AUTHORIZATION_DENIED: '授权检查未通过', HOP_LIMIT: '超过规则联动跳数上限',
  ACTION_QUOTA_EXCEEDED: '超过动作配额', OUTSIDE_EFFECTIVE_PERIOD: '触发时间不在生效时段内',
  PROPERTY_NOT_SUBSCRIBED: '规则未订阅此次上报的属性', CONDITION_EVALUATION_FAILED: '条件计算出错',
  RULE_CALCULATION_FAILED: '规则计算出错', INCOMPLETE_CONDITION: '条件配置不完整',
};
const executionReason = (reason: string) => reasons[reason] ?? reason;

function evaluatedExpression(node: RuleNode | undefined, port: string | null) {
  if (!node) return '';
  const condition = node.config.condition;
  if (!isObject(condition) || condition.type !== 'detection') return nodeSummary(node.config);
  const phase = port === 'RESOLVE' ? condition.recovery : port === 'ASSERT' ? condition.assertion : null;
  if (!isObject(phase) || !isObject(phase.predicate)) return '';
  const expression = nodeSummary({ kind: 'CONDITION', condition: phase.predicate });
  const terms = [expression];
  if (phase.stateType === 'DURATION' && typeof phase.durationMs === 'number') terms.push(`持续 ${phase.durationMs / 1000} 秒`);
  if ((phase.stateType === 'DURATION' || phase.stateType === 'CONSECUTIVE') && typeof phase.requiredCount === 'number') terms.push(`连续 ${phase.requiredCount} 次`);
  if (typeof phase.maxGapMs === 'number') terms.push(`采样间隔最多 ${phase.maxGapMs / 1000} 秒`);
  return terms.filter(Boolean).join('，');
}

const conditionLabels: Record<string, string> = {
  MATCHED: '成立', NOT_MATCHED: '不成立', SKIPPED: '已跳过', COLLECTING: '采样中', ERROR: '计算出错',
};

export function ExecutionNodeDetails({ node, row }: { node: RuleNode; row: Execution }) {
  if (node.config.kind === 'TRIGGER') {
    const reason = row.decision.condition.reason ?? row.suppressionReason;
    return (
      <dl aria-label="触发信息" className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1.5 rounded-md bg-muted/50 px-2.5 py-2 text-sm [&_dt]:text-muted-foreground">
        <dt>触发时间</dt><dd className="tabular-nums">{formatDateTime(row.occurredAt)}</dd>
        {row.scopeKey && (row.scopeKey === 'rule'
          ? <><dt>触发范围</dt><dd>规则级</dd></>
          : <><dt>设备 ID</dt><dd className="break-all">{row.scopeKey}</dd></>)}
        {row.decision.channel && <><dt>测点</dt><dd className="break-all">{row.decision.channel}</dd></>}
        {row.triggerId && <><dt>触发编号</dt><dd className="break-all">{row.triggerId}</dd></>}
        {reason && <><dt>判定原因</dt><dd className="break-words">{executionReason(reason)}</dd></>}
      </dl>
    );
  }
  const visits = row.decision.path.filter(visit => visit.nodeId === node.nodeId);
  const window = row.decision.window;
  return (
    <div className="space-y-2">
      {!visits.length && <p>本次执行未经过此节点。</p>}
      {visits.map((visit, index) => {
        const result = visit.condition;
        const label = portLabels[visit.port ?? ''] ?? (result && (conditionLabels[result.type] ?? result.type));
        return <div key={index} className="space-y-1.5">
          {result ? <>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">节点判定</span>
              <span className={cn('rounded px-1.5 py-0.5 text-xs font-medium bg-muted', visit.port === 'ASSERT' && 'bg-red-500/10 text-red-700 dark:text-red-300', visit.port === 'RESOLVE' && 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300')}>{label}</span>
            </div>
            <p className="text-sm leading-relaxed">{[evaluatedExpression(node, visit.port), result.reason && result.reason !== visit.port && executionReason(result.reason)].filter(Boolean).join(' · ')}</p>
          </> : <p>{node.config.kind === 'ACTION' ? '已到达动作节点，执行记录未包含下游回执。' : '本次执行已经过此节点。'}</p>}
        </div>;
      })}
      {window && visits.length > 0 && isObject(node.config.condition) && node.config.condition.type === 'window' && (
        <p className="text-xs text-muted-foreground">统计窗口 {formatDateTime(window.startTime)} 至 {formatDateTime(window.endTime)} · {window.count} 个样本 · 统计值 {window.value ?? '—'}</p>
      )}
    </div>
  );
}
