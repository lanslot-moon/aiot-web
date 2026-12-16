import { useRef, useState } from 'react';

export function useBindingRows<T extends { id: number; name: string }>(
  initial: () => T[],
  empty: (id: number) => T,
  isBlank: (row: T) => boolean,
  readOnly: boolean,
  change: (rows: T[]) => void,
) {
  const [rows, setRows] = useState(() => {
    const data = initial();
    return data.length || readOnly ? data : [empty(0)];
  });
  const nextId = useRef(rows.length);
  const [addedId, setAddedId] = useState<number>();
  const names = new Set<string>();
  const errors = new Map<number, string>();
  const indexes = new Map<number, number>();
  for (const [index, row] of rows.entries()) {
    indexes.set(row.id, index);
    if (isBlank(row)) continue;
    const name = row.name.trim();
    if (!name) errors.set(row.id, '请填写名称');
    else if (names.has(name)) errors.set(row.id, '名称重复');
    names.add(name);
  }

  function update(next: T[]) {
    setRows(next.length ? next : [empty(nextId.current++)]);
    change(next.filter(row => !isBlank(row)));
  }

  function edit(row: T, patch: Partial<T>) {
    update(rows.map(item => item === row ? { ...row, ...patch } : item));
  }

  function actions(row: T) {
    const index = indexes.get(row.id)!;
    return {
      index,
      name: row.name.trim(),
      onInsert: () => {
        const id = nextId.current++;
        const next = [...rows];
        next.splice(index + 1, 0, empty(id));
        setAddedId(id);
        setRows(next);
      },
      onRemove: rows.length > 1 || !isBlank(row)
        ? () => update(rows.filter(item => item !== row))
        : undefined,
    };
  }

  return { rows, addedId, errors, edit, actions };
}
