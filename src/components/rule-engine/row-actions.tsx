import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function RowActions({ label, index, name, onInsert, onRemove, atLimit = false }: {
  label: string;
  index: number;
  name?: string;
  onInsert: () => void;
  onRemove?: () => void;
  atLimit?: boolean;
}) {
  return (
    <div className="rule-row-actions flex w-16 shrink-0 py-1">
      <Button type="button" size="icon" variant="ghost" title="插入一行" disabled={atLimit}
        aria-label={index < 0 ? '添加' + label : '在' + label + '第' + (index + 1) + '行后插入一行'}
        className="size-8! text-muted-foreground hover:text-primary" onClick={onInsert}>
        <Plus />
      </Button>
      {onRemove && (
        <Button type="button" size="icon" variant="ghost" title="删除此行"
          aria-label={'移除' + label + ' ' + (name || index + 1)}
          className="size-8! text-muted-foreground hover:text-destructive" onClick={onRemove}>
          <Trash2 />
        </Button>
      )}
    </div>
  );
}
